import { Server as SocketServer } from 'socket.io';
import { exec } from './ssh.service.js';

export interface MetricsData {
  serverId: string;
  cpu: number;
  memory: { used: number; total: number; percent: number };
  network: { rx: number; tx: number };
  disk: { used: string; total: string; percent: string };
  timestamp: number;
}

const subscriptions = new Map<string, Set<string>>(); // serverId -> Set of socketIds
const osCache = new Map<string, 'linux' | 'darwin' | 'unknown'>();
const netCache = new Map<string, { rx: number; tx: number; timestamp: number }>();

function computeNetworkRate(
  serverId: string,
  currentRx: number,
  currentTx: number,
): { rx: number; tx: number } {
  const now = Date.now();
  const prev = netCache.get(serverId);
  netCache.set(serverId, { rx: currentRx, tx: currentTx, timestamp: now });
  if (!prev) return { rx: 0, tx: 0 };
  const deltaSec = (now - prev.timestamp) / 1000;
  if (deltaSec <= 0) return { rx: 0, tx: 0 };
  // Counters can wrap or reset on reboot — clamp to 0 if negative
  return {
    rx: Math.max(0, Math.round((currentRx - prev.rx) / deltaSec)),
    tx: Math.max(0, Math.round((currentTx - prev.tx) / deltaSec)),
  };
}
let ioInstance: SocketServer | null = null;
let intervalHandle: NodeJS.Timeout | null = null;

export function setupMonitoring(io: SocketServer): void {
  ioInstance = io;
}

export function subscribe(socketId: string, serverIds: string[]): void {
  for (const serverId of serverIds) {
    if (!subscriptions.has(serverId)) {
      subscriptions.set(serverId, new Set());
    }
    subscriptions.get(serverId)!.add(socketId);
  }
  startPolling();
}

export function unsubscribe(socketId: string, serverIds?: string[]): void {
  if (serverIds) {
    for (const serverId of serverIds) {
      subscriptions.get(serverId)?.delete(socketId);
      if (subscriptions.get(serverId)?.size === 0) {
        subscriptions.delete(serverId);
      }
    }
  } else {
    for (const [serverId, sockets] of subscriptions.entries()) {
      sockets.delete(socketId);
      if (sockets.size === 0) subscriptions.delete(serverId);
    }
  }
}

async function detectOS(serverId: string): Promise<'linux' | 'darwin' | 'unknown'> {
  const cached = osCache.get(serverId);
  if (cached) return cached;
  try {
    const { stdout } = await exec(serverId, 'uname -s', 5000);
    const out = stdout.trim().toLowerCase();
    const result = out.includes('darwin') ? 'darwin' : out.includes('linux') ? 'linux' : 'unknown';
    osCache.set(serverId, result);
    return result;
  } catch {
    return 'unknown';
  }
}

export function clearOSCache(serverId: string): void {
  osCache.delete(serverId);
}

async function collectLinuxMetrics(serverId: string): Promise<MetricsData> {
  const [cpuResult, memResult, netResult, diskResult] = await Promise.allSettled([
    exec(serverId, "top -bn1 | grep -E '^%?Cpu' | head -1 | awk '{for(i=1;i<=NF;i++) if($i ~ /id,?$/) print 100-$(i-1)}' | head -1", 5000),
    exec(serverId, "free -m | awk 'NR==2{printf \"%s %s\", $3, $2}'", 5000),
    // Sum bytes across all real interfaces (skip lo, docker, veth)
    exec(
      serverId,
      `awk '$1 ~ /^(eth|ens|enp|wlan|wlp|wlo|eno)/ {rx+=$2; tx+=$10} END {print rx+0, tx+0}' /proc/net/dev`,
      5000,
    ),
    exec(serverId, "df -h / | awk 'NR==2{print $3, $2, $5}'", 5000),
  ]);

  let cpu = 0;
  let memory = { used: 0, total: 1, percent: 0 };
  let network = { rx: 0, tx: 0 };
  let disk = { used: '0G', total: '0G', percent: '0%' };

  if (cpuResult.status === 'fulfilled') {
    cpu = parseFloat(cpuResult.value.stdout.trim()) || 0;
  }
  if (memResult.status === 'fulfilled' && memResult.value.stdout.trim()) {
    const parts = memResult.value.stdout.trim().split(/\s+/);
    const used = parseInt(parts[0]) || 0;
    const total = parseInt(parts[1]) || 1;
    memory = { used, total, percent: Math.round((used / total) * 100) };
  }
  if (netResult.status === 'fulfilled' && netResult.value.stdout.trim()) {
    const parts = netResult.value.stdout.trim().split(/\s+/);
    const totalRx = parseInt(parts[0]) || 0;
    const totalTx = parseInt(parts[1]) || 0;
    network = computeNetworkRate(serverId, totalRx, totalTx);
  }
  if (diskResult.status === 'fulfilled' && diskResult.value.stdout.trim()) {
    const parts = diskResult.value.stdout.trim().split(/\s+/);
    disk = { used: parts[0] || '0G', total: parts[1] || '0G', percent: parts[2] || '0%' };
  }

  return { serverId, cpu, memory, network, disk, timestamp: Date.now() };
}

async function collectDarwinMetrics(serverId: string): Promise<MetricsData> {
  // macOS:
  // - CPU: `top -l 1 -n 0 | grep "CPU usage"` → "CPU usage: 5.12% user, 7.34% sys, 87.53% idle"
  // - Memory: vm_stat (pages) + sysctl hw.memsize, page size 16384 on Apple silicon, 4096 on Intel
  // - Network: netstat -ib | awk for en0
  // - Disk: df -h /
  const [cpuResult, memResult, pageSizeResult, totalMemResult, netResult, diskResult] =
    await Promise.allSettled([
      exec(
        serverId,
        `top -l 1 -n 0 | grep "CPU usage" | sed -E 's/.*, ([0-9.]+)% idle.*/\\1/' | awk '{print 100-$1}'`,
        5000,
      ),
      exec(serverId, 'vm_stat', 5000),
      exec(serverId, 'sysctl -n hw.pagesize', 5000),
      exec(serverId, 'sysctl -n hw.memsize', 5000),
      // netstat -ibn lists each en* interface multiple times (one per address family).
      // Filter on $4 starting with a MAC (xx:xx:...) to dedupe to the link line, then sum.
      exec(
        serverId,
        `netstat -ibn | awk '$1 ~ /^en[0-9]+$/ && $4 ~ /^[0-9a-f]+:[0-9a-f]+:/ {rx+=$7; tx+=$10} END {print rx+0, tx+0}'`,
        5000,
      ),
      // On macOS / is the read-only system snapshot (~12Gi).
      // The real user-data volume lives at /System/Volumes/Data.
      // Fall back to / if Data volume isn't present (older macOS).
      exec(
        serverId,
        `df -h /System/Volumes/Data 2>/dev/null | awk 'NR==2{print $3, $2, $5}' || df -h / | awk 'NR==2{print $3, $2, $5}'`,
        5000,
      ),
    ]);

  let cpu = 0;
  let memory = { used: 0, total: 1, percent: 0 };
  let network = { rx: 0, tx: 0 };
  let disk = { used: '0G', total: '0G', percent: '0%' };

  if (cpuResult.status === 'fulfilled') {
    const parsed = parseFloat(cpuResult.value.stdout.trim());
    if (!isNaN(parsed)) cpu = parsed;
  }

  // Parse vm_stat for memory
  if (
    memResult.status === 'fulfilled' &&
    pageSizeResult.status === 'fulfilled' &&
    totalMemResult.status === 'fulfilled'
  ) {
    const pageSize = parseInt(pageSizeResult.value.stdout.trim()) || 4096;
    const totalBytes = parseInt(totalMemResult.value.stdout.trim()) || 0;
    const lines = memResult.value.stdout.split('\n');
    const stat: Record<string, number> = {};
    for (const line of lines) {
      const m = line.match(/^([\w\- ]+):\s+(\d+)/);
      if (m) stat[m[1].trim()] = parseInt(m[2]);
    }
    // Used = active + wired down + occupied compressor (rough but close to Activity Monitor)
    const usedPages =
      (stat['Pages active'] || 0) +
      (stat['Pages wired down'] || 0) +
      (stat['Pages occupied by compressor'] || 0);
    const usedMB = Math.round((usedPages * pageSize) / (1024 * 1024));
    const totalMB = Math.round(totalBytes / (1024 * 1024)) || 1;
    memory = { used: usedMB, total: totalMB, percent: Math.round((usedMB / totalMB) * 100) };
  }

  if (netResult.status === 'fulfilled' && netResult.value.stdout.trim()) {
    const parts = netResult.value.stdout.trim().split(/\s+/);
    const totalRx = parseInt(parts[0]) || 0;
    const totalTx = parseInt(parts[1]) || 0;
    network = computeNetworkRate(serverId, totalRx, totalTx);
  }
  if (diskResult.status === 'fulfilled' && diskResult.value.stdout.trim()) {
    const parts = diskResult.value.stdout.trim().split(/\s+/);
    disk = { used: parts[0] || '0G', total: parts[1] || '0G', percent: parts[2] || '0%' };
  }

  return { serverId, cpu, memory, network, disk, timestamp: Date.now() };
}

export async function collectMetrics(serverId: string): Promise<MetricsData | null> {
  try {
    const os = await detectOS(serverId);
    if (os === 'darwin') return await collectDarwinMetrics(serverId);
    return await collectLinuxMetrics(serverId);
  } catch (err: any) {
    return null;
  }
}

function startPolling(): void {
  if (intervalHandle) return;

  const poll = async () => {
    if (subscriptions.size === 0) {
      if (intervalHandle) {
        clearInterval(intervalHandle);
        intervalHandle = null;
      }
      return;
    }

    for (const [serverId, sockets] of subscriptions.entries()) {
      if (sockets.size === 0) continue;
      try {
        const metrics = await collectMetrics(serverId);
        if (metrics && ioInstance) {
          ioInstance
            .of('/metrics')
            .to([...sockets])
            .emit('metrics', metrics);
        } else if (ioInstance) {
          ioInstance
            .of('/metrics')
            .to([...sockets])
            .emit('metrics-error', { serverId, error: 'Failed to collect metrics' });
        }
      } catch (err: any) {
        if (ioInstance) {
          ioInstance
            .of('/metrics')
            .to([...sockets])
            .emit('metrics-error', {
              serverId,
              error: err?.message || 'SSH connection failed',
            });
        }
      }
    }
  };

  // Fire immediately so the first data point arrives right away
  poll();
  intervalHandle = setInterval(poll, 5000);
}
