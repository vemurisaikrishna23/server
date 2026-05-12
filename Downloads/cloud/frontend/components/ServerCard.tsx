'use client';

import Link from 'next/link';
import {
  Server, Cpu, MemoryStick, HardDrive, Terminal, Bell, ArrowUpRight,
} from 'lucide-react';

interface ServerCardProps {
  server: {
    id: string;
    name: string;
    host: string;
    status: string;
    tags?: string[];
  };
  metrics?: {
    cpu?: number;
    memory?: { percent: number };
    disk?: { percent: string };
  };
}

const statusLabels: Record<string, string> = {
  online: 'Online',
  offline: 'Offline',
  unknown: 'Unknown',
};

function statusBadge(status: string) {
  if (status === 'online') {
    return 'bg-emerald-100 text-emerald-700 border border-emerald-200';
  }
  if (status === 'offline') {
    return 'bg-red-100 text-red-700 border border-red-200';
  }
  return 'bg-stone-100 text-zinc-500 border border-zinc-200';
}

function MetricBar({ value }: { value: number | string | undefined }) {
  let pct = 0;
  if (typeof value === 'number') pct = Math.min(100, Math.max(0, value));
  else if (typeof value === 'string') {
    const n = parseFloat(value);
    pct = isNaN(n) ? 0 : Math.min(100, Math.max(0, n));
  }
  return (
    <div className="mt-2 h-1.5 w-full rounded-full bg-stone-200 overflow-hidden">
      <div
        className="h-full rounded-full bg-orange-500 transition-all duration-700"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export default function ServerCard({ server, metrics }: ServerCardProps) {
  return (
    <div className="relative bg-white rounded-3xl p-6 border border-zinc-200 transition-colors duration-300 hover:bg-stone-50">
      {/* Top-right action buttons */}
      <div className="flex gap-1.5 absolute top-5 right-5 z-10">
        <button className="w-6 h-6 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors" aria-label="Notify">
          <Bell className="w-3 h-3" strokeWidth={1.8} />
        </button>
        <Link
          href={`/servers/${server.id}`}
          className="w-6 h-6 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
          aria-label="Open"
        >
          <ArrowUpRight className="w-3 h-3" strokeWidth={1.8} />
        </Link>
      </div>

      <div className="flex items-start justify-between mb-5 pr-16">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-orange-100">
            <Server className="w-[18px] h-[18px] text-orange-500" strokeWidth={1.8} />
          </div>
          <div>
            <h3 className="text-base font-medium text-zinc-900">{server.name}</h3>
            <p className="text-xs text-zinc-500 font-mono mt-0.5">{server.host}</p>
          </div>
        </div>
      </div>

      <div className="mb-4">
        <span
          className={`inline-flex items-center rounded-full px-3 py-1 text-xs ${statusBadge(server.status)}`}
        >
          {statusLabels[server.status] || 'Unknown'}
        </span>
      </div>

      {metrics && (
        <div className="grid grid-cols-3 gap-4 mb-5 pt-4 border-t border-zinc-200">
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <Cpu className="w-3 h-3 text-orange-500" strokeWidth={1.8} />
              <span className="text-[10px] text-zinc-500 uppercase tracking-wider">CPU</span>
            </div>
            <span className="text-base font-medium text-zinc-900 tabular-nums">
              {metrics.cpu?.toFixed(1) ?? '--'}
              <span className="text-[10px] text-zinc-500 ml-0.5">%</span>
            </span>
            <MetricBar value={metrics.cpu} />
          </div>
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <MemoryStick className="w-3 h-3 text-orange-500" strokeWidth={1.8} />
              <span className="text-[10px] text-zinc-500 uppercase tracking-wider">RAM</span>
            </div>
            <span className="text-base font-medium text-zinc-900 tabular-nums">
              {metrics.memory?.percent ?? '--'}
              <span className="text-[10px] text-zinc-500 ml-0.5">%</span>
            </span>
            <MetricBar value={metrics.memory?.percent} />
          </div>
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <HardDrive className="w-3 h-3 text-orange-500" strokeWidth={1.8} />
              <span className="text-[10px] text-zinc-500 uppercase tracking-wider">DISK</span>
            </div>
            <span className="text-base font-medium text-zinc-900 tabular-nums">
              {metrics.disk?.percent ?? '--'}
            </span>
            <MetricBar value={metrics.disk?.percent} />
          </div>
        </div>
      )}

      {server.tags && server.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-4">
          {server.tags.map((tag) => (
            <span
              key={tag}
              className="px-2 py-0.5 rounded-full bg-stone-100 text-zinc-600 text-[10px] uppercase tracking-wider"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        <Link
          href={`/servers/${server.id}`}
          className="flex-1 text-center text-xs py-2.5 rounded-full bg-orange-500 hover:bg-orange-400 text-white font-medium transition-colors"
        >
          Details
        </Link>
        <Link
          href={`/servers/${server.id}/terminal`}
          target="_blank"
          className="flex items-center gap-1.5 text-xs py-2.5 px-4 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-700 hover:text-zinc-900 transition-colors"
        >
          <Terminal className="w-3 h-3" strokeWidth={1.8} />
          SSH
        </Link>
      </div>
    </div>
  );
}
