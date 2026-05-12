'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft, Terminal, Cpu, MemoryStick, HardDrive, Activity, RefreshCw, Bell, ArrowUpRight,
  AlertTriangle, Wifi, WifiOff,
} from 'lucide-react';
import { serversApi } from '../../../api/client';
import MetricsChart from '../../../components/MetricsChart';
import FirewallPanel from '../../../components/FirewallPanel';
import { useMetrics } from '../../../hooks/useMetrics';

export default function ServerDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;

  const [server, setServer] = useState<any>(null);
  const [systemInfo, setSystemInfo] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);

  const { metrics, errors, connected } = useMetrics(id ? [id] : []);
  const history = id ? metrics[id] || [] : [];
  const latest = history[history.length - 1];
  const metricError = id ? errors[id] : undefined;

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    serversApi.get(id).then((r) => setServer(r.data)).finally(() => setLoading(false));
    serversApi.systemInfo(id).then((r) => setSystemInfo(r.data)).catch(() => setSystemInfo(null));
  }, [id]);

  const test = async () => {
    if (!id) return;
    setTesting(true);
    try {
      const r = await serversApi.test(id);
      setServer((prev: any) => ({ ...prev, status: r.data.status }));
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-32 text-zinc-500 text-sm">
        <RefreshCw className="w-4 h-4 animate-spin mr-2 text-orange-500" />
        Loading
      </div>
    );
  }
  if (!server) return <div className="text-zinc-600">Server not found</div>;

  const statusBadge =
    server.status === 'online'
      ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
      : server.status === 'offline'
      ? 'bg-red-100 text-red-700 border border-red-200'
      : 'bg-stone-100 text-zinc-500 border border-zinc-200';

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-end gap-5 flex-wrap">
        <Link
          href="/servers"
          className="w-10 h-10 rounded-full bg-white hover:bg-stone-50 border border-zinc-200 text-zinc-700 hover:text-zinc-900 flex items-center justify-center transition-colors"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={1.8} />
        </Link>
        <div className="flex-1 min-w-[280px]">
          <div className="flex items-center gap-4 flex-wrap">
            <h1 className="text-5xl md:text-3xl font-semibold heading-italic text-zinc-900">
              {server.name}
            </h1>
            <span
              className={`inline-flex items-center rounded-full px-3 py-1 text-xs ${statusBadge}`}
            >
              {server.status}
            </span>
          </div>
          <p className="mt-2 text-sm text-zinc-600 font-mono tabular-nums">
            {server.username}@{server.host}:{server.port}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={test}
            disabled={testing}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-white hover:bg-stone-50 border border-zinc-200 text-zinc-700 hover:text-zinc-900 text-sm transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} strokeWidth={1.8} />
            {testing ? 'Testing…' : 'Test Connection'}
          </button>
          <Link
            href={`/servers/${server.id}/terminal`}
            target="_blank"
            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-medium transition-colors"
          >
            <Terminal className="w-3.5 h-3.5" strokeWidth={2} />
            Open SSH
          </Link>
        </div>
      </div>

      {/* Quick Stats — bento style */}
      <div className="grid grid-cols-12 gap-4">
        {(() => {
          // Prefer live metrics for totals — they always reflect reality.
          // systemInfo's totals can be stale or missing (failed initial fetch),
          // so we only use it as a fallback and for static info (model/cores/speed).
          const liveTotalMB = latest?.memory?.total ?? 0;
          const sysTotalMB = systemInfo?.memory?.totalMB ?? 0;
          // Live metric reports total=1 when memory parsing failed — treat that as "no data"
          const totalMB = liveTotalMB > 1 ? liveTotalMB : sysTotalMB;
          const usedMB = latest?.memory?.used ?? 0;
          const memPercent = latest?.memory?.percent ?? 0;
          const totalGB = totalMB / 1024;
          const usedGB = usedMB / 1024;

          const liveDiskTotal = latest?.disk?.total;
          const sysDiskTotal = systemInfo?.disk?.total;
          const isValidDiskValue = (v?: string) => !!v && v !== '0G' && v !== '0';
          const diskTotal = isValidDiskValue(liveDiskTotal) ? liveDiskTotal : sysDiskTotal;
          const diskUsed = latest?.disk?.used;
          const diskPercentStr = latest?.disk?.percent;
          const diskPercentNum = diskPercentStr ? parseFloat(diskPercentStr) : 0;

          const cpuModel = systemInfo?.cpu?.model;
          const cpuCores = systemInfo?.cpu?.cores;
          const cpuSpeed = systemInfo?.cpu?.speed;
          const cpuPercent = latest ? latest.cpu.toFixed(1) : null;

          const cards = [
            {
              key: 'cpu',
              Icon: Cpu,
              label: 'CPU',
              primary: cpuPercent !== null ? `${cpuPercent}%` : '--',
              secondary:
                cpuModel && cpuCores
                  ? `${cpuModel} · ${cpuCores} cores${cpuSpeed ? ` @ ${cpuSpeed}` : ''}`
                  : 'Detecting…',
              percent: cpuPercent !== null ? parseFloat(cpuPercent) : 0,
            },
            {
              key: 'memory',
              Icon: MemoryStick,
              label: 'Memory',
              primary:
                latest && totalMB > 0
                  ? `${usedGB.toFixed(1)} / ${totalGB.toFixed(1)} GB`
                  : latest
                    ? `${memPercent}%`
                    : '--',
              secondary:
                latest && totalMB > 0
                  ? `${memPercent}% used`
                  : latest
                    ? 'Total size unknown'
                    : 'Waiting for data',
              percent: memPercent,
            },
            {
              key: 'disk',
              Icon: HardDrive,
              label: 'Disk',
              primary:
                diskUsed && isValidDiskValue(diskTotal)
                  ? `${diskUsed} / ${diskTotal}`
                  : diskUsed
                    ? `${diskUsed} used`
                    : '--',
              secondary: diskPercentStr ? `${diskPercentStr} used` : 'Waiting for data',
              percent: diskPercentNum,
            },
            {
              key: 'system',
              Icon: Activity,
              label: 'System',
              primary: systemInfo?.hostname || (latest ? `${history.length} samples` : '--'),
              secondary: systemInfo
                ? `${systemInfo.os} · kernel ${systemInfo.kernel}`
                : 'Detecting…',
              percent: 0,
              hideBar: true,
            },
          ];

          return cards.map((card) => (
            <div
              key={card.key}
              className="relative col-span-12 sm:col-span-6 lg:col-span-3 bg-white border border-zinc-200 rounded-3xl p-6 min-h-[180px] flex flex-col"
            >
              <div className="flex gap-1.5 absolute top-5 right-5 z-10">
                <button
                  className="w-6 h-6 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
                  aria-label="Notify"
                >
                  <Bell className="w-3 h-3" strokeWidth={1.8} />
                </button>
                <button
                  className="w-6 h-6 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
                  aria-label="Open"
                >
                  <ArrowUpRight className="w-3 h-3" strokeWidth={1.8} />
                </button>
              </div>

              <div className="flex items-center gap-2 mb-4">
                <div className="w-8 h-8 rounded-xl bg-orange-100 flex items-center justify-center">
                  <card.Icon className="w-4 h-4 text-orange-500" strokeWidth={1.8} />
                </div>
                <p className="text-base text-zinc-700 font-medium">{card.label}</p>
              </div>

              <div className="text-2xl md:text-3xl font-medium text-zinc-900 tabular-nums tracking-tight leading-tight break-all">
                {card.primary}
              </div>

              <div className="text-xs text-zinc-500 mt-2 leading-relaxed flex-1 break-all">
                {card.secondary}
              </div>

              {!card.hideBar && (
                <div className="h-1.5 bg-stone-200 rounded-full overflow-hidden mt-3">
                  <div
                    className="h-full bg-orange-500 rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, Math.max(0, card.percent))}%` }}
                  />
                </div>
              )}
            </div>
          ));
        })()}
      </div>

      {/* Charts */}
      <div>
        <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
          <h2 className="text-3xl font-semibold heading-italic text-zinc-900">Real-time Metrics</h2>
          <div
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs ${
              connected
                ? 'bg-emerald-100 text-emerald-700 border border-emerald-200'
                : 'bg-red-100 text-red-700 border border-red-200'
            }`}
          >
            {connected ? (
              <>
                <Wifi className="w-3 h-3" strokeWidth={2} />
                Streaming
              </>
            ) : (
              <>
                <WifiOff className="w-3 h-3" strokeWidth={2} />
                Disconnected
              </>
            )}
          </div>
        </div>

        {metricError && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 mb-4 flex items-start gap-3 text-sm">
            <AlertTriangle className="w-4 h-4 mt-0.5 text-red-600 flex-shrink-0" strokeWidth={1.8} />
            <div className="flex-1">
              <div className="text-red-700 font-medium mb-0.5">Metric collection failed</div>
              <div className="text-xs text-red-600 leading-relaxed">{metricError}</div>
            </div>
          </div>
        )}

        {history.length === 0 ? (
          <div className="bg-white border border-zinc-200 rounded-3xl p-14 text-center text-zinc-500">
            <Activity className="w-8 h-8 mx-auto mb-4 text-orange-300" strokeWidth={1.5} />
            <p className="text-sm">
              {!connected
                ? 'Connecting to metrics stream…'
                : metricError
                  ? 'Stream connected but metric collection is failing — see error above.'
                  : 'Subscribed — first data point arrives within 5 seconds…'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <MetricsChart history={history} type="cpu" title="CPU Usage (%)" />
            <MetricsChart history={history} type="memory" title="Memory Usage (%)" />
            <MetricsChart history={history} type="network" title="Network (KB/s)" />
          </div>
        )}
      </div>

      {/* Firewall */}
      {id && (
        <div>
          <h2 className="text-3xl font-semibold heading-italic text-zinc-900 mb-5">Firewall</h2>
          <FirewallPanel serverId={id} />
        </div>
      )}

      {/* Server Info */}
      <div className="bg-white border border-zinc-200 rounded-3xl p-7">
        <h2 className="text-lg text-zinc-900 font-medium mb-5 pb-4 border-b border-zinc-200">
          Server Information
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8">
          {[
            { label: 'Name', value: server.name },
            { label: 'Host', value: server.host },
            { label: 'Port', value: server.port },
            { label: 'Username', value: server.username },
            { label: 'Auth Type', value: server.auth_type },
            {
              label: 'Created',
              value: server.created_at ? new Date(server.created_at).toLocaleString() : 'N/A',
            },
          ].map(({ label, value }) => (
            <div
              key={label}
              className="flex justify-between items-center py-3 border-b border-zinc-100 last:border-0"
            >
              <span className="text-xs text-zinc-600 uppercase tracking-wider">{label}</span>
              <span className="text-sm text-zinc-900 font-mono tabular-nums">{value}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Quick Actions */}
      <div className="bg-white border border-zinc-200 rounded-3xl p-7">
        <h2 className="text-lg text-zinc-900 font-medium mb-5 pb-4 border-b border-zinc-200">
          Quick Actions
        </h2>
        <div className="flex flex-wrap gap-3">
          <Link
            href={`/servers/${server.id}/terminal`}
            target="_blank"
            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-700 hover:text-zinc-900 text-sm transition-colors"
          >
            <Terminal className="w-3.5 h-3.5" strokeWidth={1.8} />
            SSH
          </Link>
          <Link
            href={`/docker?server=${server.id}`}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-700 hover:text-zinc-900 text-sm transition-colors"
          >
            Manage Docker
          </Link>
          <Link
            href={`/deployments?server=${server.id}`}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-700 hover:text-zinc-900 text-sm transition-colors"
          >
            Deployments
          </Link>
        </div>
      </div>
    </div>
  );
}
