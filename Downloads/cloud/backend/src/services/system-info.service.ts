import { exec } from './ssh.service.js';

export interface SystemInfo {
  os: 'linux' | 'darwin' | 'unknown';
  distro?: string;          // e.g., "Ubuntu 24.04", "Debian 12", "macOS 14.5"
  hostname: string;
  kernel: string;
  ip?: string;
  uptime?: string;
  cpu: {
    model: string;
    cores: number;            // logical (virtual) cores
    coresPhysical?: number;   // physical cores (without hyperthreading)
    speed?: string;
  };
  memory: {
    totalMB: number;
  };
  disk: {
    total: string;
    mount: string;
  };
}

const cache = new Map<string, SystemInfo>();
const SEP = '__CP_SEP__';

export function clearSystemInfoCache(serverId: string): void {
  cache.delete(serverId);
}

function isValid(info: SystemInfo): boolean {
  // Treat as valid only if we got the core static info
  return (
    info.cpu.cores > 0 &&
    info.cpu.model.length > 0 &&
    info.memory.totalMB > 0 &&
    info.disk.total.length > 0 &&
    info.disk.total !== '0G'
  );
}

export async function getSystemInfo(serverId: string): Promise<SystemInfo> {
  const cached = cache.get(serverId);
  if (cached && isValid(cached)) return cached;

  const { stdout: unameOut } = await exec(serverId, 'uname -s', 8000);
  const lower = unameOut.trim().toLowerCase();
  const os: SystemInfo['os'] = lower.includes('darwin')
    ? 'darwin'
    : lower.includes('linux')
      ? 'linux'
      : 'unknown';

  const info = os === 'darwin' ? await getDarwinInfo(serverId) : await getLinuxInfo(serverId);
  if (isValid(info)) cache.set(serverId, info);
  return info;
}

async function runCommands(serverId: string, commands: string[]): Promise<string[]> {
  // Run all commands in a single SSH channel by joining them with separator echoes.
  // This avoids the MaxSessions limit on hardened sshd configs and makes the result
  // ordering deterministic vs Promise.allSettled.
  const script = commands.join(`; echo '${SEP}'; `);
  const { stdout } = await exec(serverId, script, 15000);
  return stdout.split(SEP).map((p) => p.trim());
}

async function getLinuxInfo(serverId: string): Promise<SystemInfo> {
  const parts = await runCommands(serverId, [
    'hostname',
    'uname -r',
    `grep -m1 'model name' /proc/cpuinfo | cut -d: -f2 | sed 's/^ *//'`,
    'nproc',
    `grep -m1 'cpu MHz' /proc/cpuinfo | cut -d: -f2 | sed 's/^ *//'`,
    `free -m | awk 'NR==2{print $2}'`,
    `df -h / | awk 'NR==2{print $2}'`,
    `uptime -p 2>/dev/null || uptime`,
    // Physical cores: count unique (physical id, core id) pairs in /proc/cpuinfo
    `awk -F: '/^physical id/ {p=$2} /^core id/ {print p "|" $2}' /proc/cpuinfo | sort -u | wc -l`,
    // Primary IP (default route interface)
    `hostname -I 2>/dev/null | awk '{print $1}'`,
    // Distro name + version from /etc/os-release
    // Output: "<NAME>|<VERSION_ID>|<PRETTY_NAME>"
    `sh -c '. /etc/os-release 2>/dev/null && echo "\${NAME:-Linux}|\${VERSION_ID:-}|\${PRETTY_NAME:-}" || echo "Linux||"'`,
  ]);
  const [hostname, kernel, cpuModel, cpuCoresStr, cpuMHzStr, memTotalStr, diskTotal, uptimeStr, physicalCoresStr, ipStr, osReleaseRaw] = parts;

  const mhz = parseFloat(cpuMHzStr) || 0;
  const model = cpuModel || 'Unknown CPU';
  let speed: string | undefined;
  if (mhz > 0) speed = `${(mhz / 1000).toFixed(2)} GHz`;
  else {
    const m = model.match(/@\s*([\d.]+)\s*GHz/i);
    if (m) speed = `${m[1]} GHz`;
  }

  const coresVirtual = parseInt(cpuCoresStr) || 1;
  const coresPhysical = parseInt(physicalCoresStr) || coresVirtual;

  // Parse "NAME|VERSION_ID|PRETTY_NAME" — prefer pretty if set, else NAME + VERSION_ID
  let distro: string | undefined;
  if (osReleaseRaw) {
    const [name, version, pretty] = osReleaseRaw.split('|');
    if (pretty && pretty.length > 0 && pretty !== 'Linux') {
      // Trim version tail like "(Jammy Jellyfish)" for compactness
      distro = pretty.replace(/\s*\([^)]*\)\s*$/, '').trim();
    } else if (name && name !== 'Linux') {
      distro = version ? `${name} ${version}` : name;
    }
  }

  return {
    os: 'linux',
    distro,
    hostname: hostname || '',
    kernel: kernel || '',
    ip: ipStr || undefined,
    uptime: cleanUptime(uptimeStr),
    cpu: {
      model,
      cores: coresVirtual,
      coresPhysical,
      speed,
    },
    memory: { totalMB: parseInt(memTotalStr) || 0 },
    disk: { total: diskTotal || '0G', mount: '/' },
  };
}

function cleanUptime(raw: string): string {
  if (!raw) return '';
  // `uptime -p` already returns "up X weeks, Y days, …" — strip the leading "up "
  const m = raw.match(/^up\s+(.+)/i);
  return m ? m[1] : raw.split(',')[0].trim();
}

async function getDarwinInfo(serverId: string): Promise<SystemInfo> {
  const parts = await runCommands(serverId, [
    'hostname',
    'uname -r',
    'sysctl -n machdep.cpu.brand_string',
    'sysctl -n hw.ncpu',
    'sysctl -n hw.cpufrequency 2>/dev/null || echo 0',
    'sysctl -n hw.memsize',
    `df -h /System/Volumes/Data 2>/dev/null | awk 'NR==2{print $2}' || df -h / | awk 'NR==2{print $2}'`,
    `uptime | awk -F'up ' '{print $2}' | awk -F', ' '{print $1, $2}'`,
    'sysctl -n hw.physicalcpu',
    `ipconfig getifaddr en0 2>/dev/null || echo ''`,
    // Distro: macOS product name + version via sw_vers
    `sw_vers -productName 2>/dev/null && sw_vers -productVersion 2>/dev/null`,
  ]);
  const [hostname, kernel, cpuModel, cpuCoresStr, cpuFreqStr, memBytesStr, diskTotal, uptimeStr, physicalCpuStr, ipStr, swVersRaw] = parts;

  const totalBytes = parseInt(memBytesStr) || 0;
  const totalMB = Math.round(totalBytes / 1024 / 1024);

  const freqHz = parseInt(cpuFreqStr) || 0;
  const model = cpuModel || 'Unknown CPU';
  let speed: string | undefined;
  if (freqHz > 0) {
    speed = `${(freqHz / 1e9).toFixed(2)} GHz`;
  } else {
    const m = model.match(/@\s*([\d.]+)\s*GHz/i);
    if (m) speed = `${m[1]} GHz`;
  }

  // sw_vers prints two lines: name then version
  let distro: string | undefined;
  if (swVersRaw) {
    const lines = swVersRaw.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length >= 2) distro = `${lines[0]} ${lines[1]}`;
    else if (lines.length === 1) distro = lines[0];
  }

  return {
    os: 'darwin',
    distro,
    hostname: hostname || '',
    kernel: kernel || '',
    ip: ipStr || undefined,
    uptime: uptimeStr ? uptimeStr.trim() : undefined,
    cpu: {
      model,
      cores: parseInt(cpuCoresStr) || 1,
      coresPhysical: parseInt(physicalCpuStr) || parseInt(cpuCoresStr) || 1,
      speed,
    },
    memory: { totalMB },
    disk: { total: diskTotal || '0G', mount: '/System/Volumes/Data' },
  };
}
