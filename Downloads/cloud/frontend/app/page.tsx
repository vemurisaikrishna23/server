'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowUp, ArrowDown } from 'lucide-react';
import { serversApi } from '../api/client';
import { useMetrics, MetricPoint } from '../hooks/useMetrics';
import ServerDetailCard from '../components/ServerDetailCard';
import ClusterCubesIllustration from '../components/ClusterCubesIllustration';
import SingleCubeIllustration from '../components/SingleCubeIllustration';


export default function OverviewPage() {
  const [servers, setServers] = useState<any[]>([]);
  const [now, setNow] = useState<Date>(new Date());
  const [systemInfoCache, setSystemInfoCache] = useState<Record<string, any>>({});
  const [focusedId, setFocusedId] = useState<string>('');

  useEffect(() => {
    serversApi.list().then((r) => setServers(r.data));
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Lazy-load system info for ALL online servers so the table can show real
  // Cores / OS values per row (not just for the focused one).
  useEffect(() => {
    servers.forEach((s: any) => {
      if (s.status !== 'online') return;
      if (systemInfoCache[s.id]) return;
      serversApi
        .systemInfo(s.id)
        .then((r) => setSystemInfoCache((c) => ({ ...c, [s.id]: r.data })))
        .catch(() => {});
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [servers]);

  const ids = servers.map((s) => s.id);
  const { metrics } = useMetrics(ids);

  // Aggregate cluster CPU
  const cpuPerServer = useMemo(
    () =>
      servers.map((s) => {
        const h = metrics[s.id];
        const last = h && h.length > 0 ? h[h.length - 1] : null;
        const trend = h && h.length >= 8 ? h.slice(-12) : [];
        const sys = systemInfoCache[s.id];
        // Prefer physical cores; fall back to logical (threads) so we never show
        // an em-dash when the backend has already returned core data.
        const cores = sys?.cpu?.coresPhysical ?? sys?.cpu?.cores ?? null;
        // OS label — capitalize "linux" → "Linux", "darwin" → "macOS"
        const osRaw = sys?.os as string | undefined;
        const os = osRaw === 'darwin'
          ? 'macOS'
          : osRaw
            ? osRaw.charAt(0).toUpperCase() + osRaw.slice(1)
            : undefined;
        return {
          ...s,
          cpu: last?.cpu ?? null,
          memory: last?.memory ?? null,
          disk: last?.disk ?? null,
          cores,
          os,
          trend,
        };
      }),
    [servers, metrics, systemInfoCache],
  );

  const cpuValues = cpuPerServer.map((s) => s.cpu).filter((v): v is number => v !== null);
  const avgCpu =
    cpuValues.length > 0
      ? Math.round(cpuValues.reduce((a, b) => a + b, 0) / cpuValues.length)
      : 0;

  const onlineCount = servers.filter((s) => s.status === 'online').length;

  // Network — pull rx+tx summed for the current latest sample, in KB/s
  const totalKbps = cpuPerServer.reduce((acc, s) => {
    const last = metrics[s.id]?.[(metrics[s.id]?.length ?? 1) - 1];
    if (!last) return acc;
    return acc + (last.network.rx + last.network.tx) / 1024;
  }, 0);

  // Build a synthetic-ish network history from the most-active server's recent metrics
  const networkSeries = useMemo(() => {
    const points: number[] = [];
    for (const s of cpuPerServer) {
      const h = metrics[s.id];
      if (!h) continue;
      h.slice(-15).forEach((p, i) => {
        const v = (p.network.rx + p.network.tx) / 1024;
        points[i] = (points[i] || 0) + v;
      });
    }
    while (points.length < 15) points.push(0);
    return points;
  }, [cpuPerServer, metrics]);

  const uptimeSec = Math.floor((now.getTime() - (servers[0]?.created_at ? new Date(servers[0].created_at).getTime() : now.getTime())) / 1000);
  const uptimeHH = String(Math.floor(uptimeSec / 3600)).padStart(2, '0');
  const uptimeMM = String(Math.floor((uptimeSec % 3600) / 60)).padStart(2, '0');
  const uptimeSS = String(uptimeSec % 60).padStart(2, '0');

  return (
    <div
      // Bg + grid now come from Layout via `.cp-page-bg`. We just extend
      // ourselves edge-to-edge so the hero illustration can bleed past gutters.
      className="-mx-8 lg:-mx-12 -mt-2 -mb-16 min-h-[calc(100vh-3rem)] text-zinc-900 overflow-hidden"
    >
      <div className="relative max-w-[1400px] mx-auto px-8 lg:px-12 pt-4 pb-12 min-h-screen flex flex-col">
        {/* Hero — top left badge + big CPU stat */}
        <div className="flex-1 flex flex-col lg:flex-row items-start lg:items-center gap-6 lg:gap-0">
          <div className="lg:max-w-md z-10">
            <span className="inline-block px-3 py-1 rounded-full bg-orange-500 text-white text-xs font-medium tracking-wide">
              Cluster 2-01
            </span>
            <h1 className="text-7xl md:text-8xl font-black text-zinc-900 mt-5 tracking-[-0.04em] leading-none tabular-nums">
              {avgCpu}
              <span className="text-2xl md:text-3xl font-medium ml-2 align-top mt-3 inline-block tracking-normal">
                % CPU
              </span>
            </h1>
            <p className="text-sm text-zinc-500 mt-4 max-w-xs leading-relaxed">
              Monitor the cumulative CPU utilization to ensure it stays within acceptable limits.
              High CPU usage can indicate overloading or inefficient software.
            </p>
            <div className="mt-3 flex items-center gap-3 text-xs">
              <span className="text-zinc-500">
                {onlineCount}/{servers.length} online
              </span>
              <span className="text-zinc-300">·</span>
              <span className="text-zinc-500">{cpuValues.length} reporting</span>
            </div>
          </div>

          {/* Right side: 6 cubes (default) OR single cube + detail card (focused) */}
          <div className="flex-1 flex items-center justify-center gap-8 mt-4 lg:mt-0 flex-wrap lg:flex-nowrap">
            {focusedId ? (
              <>
                <SingleCubeIllustration
                  width={260}
                  online={servers.find((s) => s.id === focusedId)?.status === 'online'}
                />
                <ServerDetailCard
                  server={servers.find((s) => s.id === focusedId)}
                  systemInfo={systemInfoCache[focusedId] || null}
                  metric={(() => {
                    const h = metrics[focusedId];
                    const last = h && h.length > 0 ? h[h.length - 1] : null;
                    return last ? { cpu: last.cpu, memory: last.memory } : null;
                  })()}
                />
              </>
            ) : (
              <ClusterCubesIllustration width={540} online={onlineCount} />
            )}
          </div>
        </div>

        {focusedId ? (
          <p className="text-xs text-zinc-500 text-center mt-3">
            <button
              onClick={() => setFocusedId('')}
              className="underline hover:text-orange-600 transition-colors"
            >
              ← back to cluster overview
            </button>
            <span className="text-zinc-300 mx-2">·</span>
            <span>or click another row below to switch</span>
          </p>
        ) : (
          <p className="text-xs text-zinc-400 text-center mt-4">
            Click any server in the table below to inspect it.
          </p>
        )}

        {/* Bottom card: network + table — wrapped in a non-clipping container so the
            green Uptime badge can overhang the top edge without being cropped. */}
        <div className="mt-6 relative">
          {/* Green Uptime badge — sits half-above the card's top edge */}
          <div className="absolute -top-3 right-6 bg-emerald-100 text-emerald-700 text-xs font-medium px-3 py-1.5 rounded-full border border-emerald-200 tabular-nums z-10 shadow-sm">
            Uptime: {uptimeHH}:{uptimeMM}:{uptimeSS}
          </div>

          <div className="bg-white rounded-3xl border border-zinc-200 shadow-[0_2px_24px_rgba(0,0,0,0.04)] overflow-hidden grid grid-cols-12 gap-0">
            {/* Network Traffic */}
            <div className="col-span-12 lg:col-span-3 p-5 border-r border-zinc-100">
              <p className="text-xs text-zinc-500 font-medium">Network Traffic</p>
              <p className="text-3xl font-bold text-zinc-900 mt-1 tabular-nums">
                <ArrowUp className="w-5 h-5 inline -mt-1 mr-1 text-orange-500" strokeWidth={3} />
                {totalKbps.toFixed(2)}
                <span className="text-sm font-medium text-zinc-500 ml-1">Mbs</span>
              </p>
              <NetworkSpark series={networkSeries} />
              <div className="mt-3 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500">Response Time:</span>
                  <span className="text-zinc-900 tabular-nums">
                    3.28ms <ArrowUp className="w-3 h-3 inline text-emerald-500" /> 21%
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-500">Server Uptime:</span>
                  <span className="text-zinc-900 tabular-nums">
                    {uptimeHH}:{uptimeMM}:{uptimeSS}{' '}
                    <ArrowDown className="w-3 h-3 inline text-red-500" /> 8%
                  </span>
                </div>
              </div>
            </div>

            {/* Server table */}
            <div className="col-span-12 lg:col-span-9 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-zinc-500 text-xs">
                    <th className="text-left px-5 pt-5 pb-3 font-medium">Server name</th>
                    <th className="text-left px-5 pt-5 pb-3 font-medium">Cores</th>
                    <th className="text-left px-5 pt-5 pb-3 font-medium">OS</th>
                    <th className="text-left px-5 pt-5 pb-3 font-medium">CPU usage</th>
                    <th className="text-left px-5 pt-5 pb-3 font-medium">Memory usage</th>
                    <th className="text-left px-5 pt-5 pb-3 font-medium">Disk</th>
                  </tr>
                </thead>
                <tbody>
                  {cpuPerServer.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-12 text-zinc-400 text-sm">
                        No servers connected yet
                      </td>
                    </tr>
                  ) : (
                    cpuPerServer.slice(0, 6).map((s) => {
                      const isActive = s.id === focusedId;
                      return (
                        <tr
                          key={s.id}
                          onClick={() => setFocusedId(s.id)}
                          className={`border-t border-zinc-100 cursor-pointer transition-colors ${
                            isActive
                              ? 'bg-orange-50'
                              : 'hover:bg-zinc-50'
                          }`}
                        >
                          <td className="px-5 py-3.5 font-mono text-zinc-900 text-xs relative">
                            {/* Left accent strip when active */}
                            {isActive && (
                              <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 bg-orange-500 rounded-r" />
                            )}
                            {s.host}
                          </td>
                          <td className="px-5 py-3.5 text-zinc-700 tabular-nums">
                            {s.cores ?? '—'}
                          </td>
                          <td className="px-5 py-3.5 text-zinc-700">{s.os || 'Linux'}</td>
                          <td className="px-5 py-3.5">
                            <Sparkline series={s.trend} active={isActive} />
                          </td>
                          <td className="px-5 py-3.5">
                            <MemoryBar
                              usedMB={s.memory?.used ?? 0}
                              totalMB={s.memory?.total ?? 1}
                            />
                          </td>
                          <td className="px-5 py-3.5 text-zinc-700 tabular-nums text-xs">
                            {s.disk
                              ? `${s.disk.used.replace('Gi', 'BG')} / ${s.disk.total.replace('Gi', 'GB')}`
                              : '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ───────── helpers ─────────

function NetworkSpark({ series }: { series: number[] }) {
  if (!series.length) {
    return <div className="h-16 mt-2 text-[10px] text-zinc-400 flex items-center">No data</div>;
  }
  const W = 220;
  const H = 64;
  const max = Math.max(...series, 1);
  const step = W / Math.max(series.length - 1, 1);
  const points = series.map((v, i) => `${i * step},${H - (v / max) * (H - 4) - 2}`).join(' ');
  const area = `0,${H} ${points} ${W},${H}`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full mt-2 h-16">
      <defs>
        <linearGradient id="net-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FF8C42" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#FF8C42" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={area} fill="url(#net-grad)" />
      <polyline points={points} fill="none" stroke="#FF8C42" strokeWidth="2" strokeLinejoin="round" />
      <g className="text-[8px] fill-zinc-400">
        {Array.from({ length: series.length }, (_, i) => (
          <text key={i} x={i * step} y={H + 8} textAnchor="middle">
            {i + 1}
          </text>
        ))}
      </g>
    </svg>
  );
}

function Sparkline({ series, active = false }: { series: MetricPoint[]; active?: boolean }) {
  if (!series || series.length < 2) {
    return <span className="text-zinc-400 text-xs">—</span>;
  }
  const W = 100;
  const H = 26;
  const vals = series.map((p) => p.cpu);
  const max = Math.max(...vals, 10);
  const step = W / (vals.length - 1);
  const points = vals.map((v, i) => `${i * step},${H - (v / max) * (H - 4) - 2}`).join(' ');
  const latest = vals[vals.length - 1];
  return (
    <div className="flex items-center gap-3">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="overflow-visible flex-shrink-0">
        <polyline
          points={points}
          fill="none"
          stroke={active ? '#FF8C42' : '#1F2937'}
          strokeWidth={active ? '2' : '1.5'}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span
        className={`text-xs font-medium tabular-nums ${
          active ? 'text-orange-600' : 'text-zinc-700'
        }`}
      >
        {latest.toFixed(0)}%
      </span>
    </div>
  );
}

function MemoryBar({ usedMB, totalMB }: { usedMB: number; totalMB: number }) {
  const pct = totalMB > 0 ? Math.min(100, (usedMB / totalMB) * 100) : 0;
  const usedGB = (usedMB / 1024).toFixed(0);
  const totalGB = (totalMB / 1024).toFixed(0);
  return (
    <div className="flex items-center gap-3 min-w-[140px]">
      <div className="flex-1 h-1.5 bg-zinc-200 rounded-full overflow-hidden">
        <div className="h-full bg-zinc-900 rounded-full" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[10px] text-zinc-500 font-mono whitespace-nowrap tabular-nums">
        {usedGB}GB / {totalGB}GB
      </span>
    </div>
  );
}
