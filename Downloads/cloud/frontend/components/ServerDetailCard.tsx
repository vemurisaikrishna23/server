'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  Server, Terminal, Pencil, Trash2, RefreshCw, ChevronDown, ChevronUp,
  Copy, Check,
} from 'lucide-react';

interface SystemInfo {
  hostname?: string;
  kernel?: string;
  distro?: string;
  ip?: string;
  uptime?: string;
  os?: string;
  cpu?: { model?: string; cores?: number; coresPhysical?: number; speed?: string };
  memory?: { totalMB?: number };
  disk?: { total?: string };
}

interface LiveMetric {
  cpu?: number;
  memory?: { used?: number; total?: number; percent?: number };
  disk?: { used?: string; total?: string; percent?: string | number };
  load1?: number;
}

/**
 * Renders the exact same hero card DOM the Servers page uses, so the Overview
 * detail card and the Servers card stay visually identical. All action buttons
 * are links here (Overview is a read-only context) so they navigate to the
 * full Servers page rather than mutating state in place.
 */
export default function ServerDetailCard({
  server,
  systemInfo,
  metric,
}: {
  server: any;
  systemInfo: SystemInfo | null;
  metric: LiveMetric | null;
}) {
  // Default to collapsed on the Overview — the hero card is meant to be a
  // quick glance, and the System grid is a click away when needed.
  const [systemCollapsed, setSystemCollapsed] = useState(true);
  if (!server) return null;

  const online = server.status === 'online';
  const cpu = metric?.cpu ?? null;
  const memPct = metric?.memory?.percent ?? null;
  const diskPctRaw = metric?.disk?.percent;
  const diskPct =
    typeof diskPctRaw === 'number'
      ? diskPctRaw
      : typeof diskPctRaw === 'string'
        ? parseInt(diskPctRaw.replace('%', ''), 10) || 0
        : 0;

  const cpuPct = cpu ?? 0;
  const critical = cpuPct > 90;
  // Same active/idle/critical tone scheme the Servers card uses. Overview card
  // is always "active" since it's the focused row, so we render orange.
  const metricTone: 'orange' | 'red' = critical ? 'red' : 'orange';

  const totalGB = systemInfo?.memory?.totalMB
    ? (systemInfo.memory.totalMB / 1024).toFixed(0)
    : null;
  const cores = systemInfo?.cpu?.coresPhysical ?? systemInfo?.cpu?.cores ?? null;
  const usedMemGB = metric?.memory?.used ? (metric.memory.used / 1024).toFixed(1) : null;
  const stateLabel =
    server.tags && server.tags.length > 0 ? server.tags[0] : online ? 'Running' : 'Stopped';

  return (
    <div
      // Same list-style card the Servers page uses for unfocused rows — no
      // orange focus ring on the Overview, just the neutral border + soft
      // shadow. The hero card is identical in every other respect.
      className="relative bg-white rounded-2xl border border-zinc-200 shadow-[0_2px_8px_rgba(0,0,0,0.04)] w-full max-w-md transition-all"
    >
      {/* Decorative gradient corner — clipped to a separate layer so tooltips
          inside InfoPair can escape the card boundary. */}
      <div className="pointer-events-none absolute inset-0 rounded-2xl overflow-hidden">
        <div
          className={`absolute top-0 right-0 w-32 h-32 rounded-full blur-3xl opacity-40 ${
            online ? 'bg-emerald-200' : 'bg-zinc-200'
          }`}
          style={{ transform: 'translate(40%, -50%)' }}
        />
      </div>

      {/* ── Header — icon + name/host + status ── */}
      <div className="relative px-4 pt-4 pb-3 flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
              online ? 'bg-zinc-900 text-white' : 'bg-stone-100 text-zinc-500'
            }`}
          >
            <Server className="w-4 h-4" strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <p className="text-base font-semibold text-zinc-900 truncate leading-tight">
              {server.name}
            </p>
            <p className="text-[10px] text-zinc-500 font-mono truncate leading-tight mt-0.5 flex items-center gap-1">
              <span className="truncate">{server.host}</span>
              <CopyButton value={server.host} title="Copy IP" />
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] uppercase tracking-wider flex-shrink-0 ${
            online
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
              : 'bg-stone-50 text-zinc-500 border border-zinc-200'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${online ? 'bg-emerald-500' : 'bg-zinc-400'}`}
          />
          {online ? 'Online' : 'Offline'}
        </span>
      </div>

      {/* ── Hero CPU stat ── */}
      <div className="relative px-4 pb-3">
        <p className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1">CPU load</p>
        <div className="flex items-baseline gap-2">
          <span
            className={`text-4xl font-black tabular-nums leading-none tracking-tight ${
              metricTone === 'red' ? 'text-red-600' : 'text-orange-600'
            }`}
          >
            {online && cpu !== null ? cpuPct.toFixed(0) : '—'}
          </span>
          <span className="text-base font-semibold text-zinc-500">%</span>
          <span className="ml-auto text-[10px] text-zinc-400 uppercase tracking-wider">
            {online && cpu !== null
              ? metricTone === 'red'
                ? 'critical'
                : cpuPct < 5
                  ? 'idle'
                  : 'active'
              : 'no data'}
          </span>
        </div>
        <div className="mt-2 h-1.5 bg-zinc-100 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              metricTone === 'red' ? 'bg-red-500' : 'bg-orange-500'
            }`}
            style={{ width: `${Math.min(100, cpuPct)}%` }}
          />
        </div>
      </div>

      {/* ── Memory + Disk side-by-side ── */}
      <div className="relative px-4 pb-3 grid grid-cols-2 gap-3">
        <MetricRow
          label="Memory"
          value={
            usedMemGB && totalGB
              ? `${usedMemGB}/${totalGB} GB`
              : metric
                ? `${(memPct ?? 0).toFixed(0)}%`
                : '—'
          }
          pct={memPct ?? 0}
        />
        <MetricRow
          label="Disk"
          value={metric?.disk?.percent ? String(metric.disk.percent) : '—'}
          pct={diskPct}
        />
      </div>

      {/* ── System parameters — collapsible 2-col grid ── */}
      <div className="relative px-4 pb-3">
        <button
          type="button"
          onClick={() => setSystemCollapsed((v) => !v)}
          aria-expanded={!systemCollapsed}
          className="w-full mb-2 flex items-center justify-between text-[10px] text-zinc-500 uppercase tracking-wider hover:text-zinc-900 transition-colors group"
        >
          <span>System</span>
          <span className="flex items-center gap-1 text-[9px] text-zinc-400 group-hover:text-zinc-700 normal-case tracking-normal">
            {systemCollapsed ? 'Show' : 'Hide'}
            {systemCollapsed ? (
              <ChevronDown className="w-3 h-3" strokeWidth={2} />
            ) : (
              <ChevronUp className="w-3 h-3" strokeWidth={2} />
            )}
          </span>
        </button>
        {!systemCollapsed && (
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
            <InfoPair label="OS" value={systemInfo?.os ? capitalizeOs(systemInfo.os) : '—'} />
            <InfoPair
              label="Distro"
              value={
                systemInfo?.distro
                  ? systemInfo.distro
                  : systemInfo?.kernel
                    ? shortKernel(systemInfo.kernel)
                    : '—'
              }
            />
            <InfoPair
              label="CPU"
              value={systemInfo?.cpu?.model ? shortCpuModel(systemInfo.cpu.model) : '—'}
            />
            <InfoPair label="Speed" value={systemInfo?.cpu?.speed || '—'} />
            <InfoPair
              label="Cores"
              value={
                cores
                  ? `${cores}${systemInfo?.cpu?.cores && systemInfo.cpu.cores !== cores ? ` · ${systemInfo.cpu.cores}T` : ''}`
                  : '—'
              }
            />
            <InfoPair label="RAM" value={totalGB ? `${totalGB} GB` : '—'} />
            <InfoPair
              label="Disk"
              value={systemInfo?.disk?.total ? normalizeDiskShort(systemInfo.disk.total) : '—'}
            />
            <InfoPair label="Uptime" value={systemInfo?.uptime ? shortUptime(systemInfo.uptime) : '—'} />
            <InfoPair label="State" value={stateLabel} capitalize />
            <InfoPair label="Auth" value={server.auth_type === 'key' ? 'SSH Key' : 'Password'} />
          </div>
        )}
      </div>

      {/* ── Action row ── */}
      <div className="relative border-t border-zinc-100 grid grid-cols-4 divide-x divide-zinc-100">
        <ActionCell
          icon={<RefreshCw className="w-3.5 h-3.5" strokeWidth={1.8} />}
          label="Test"
          href={`/servers?focus=${server.id}`}
        />
        <ActionCell
          icon={<Terminal className="w-3.5 h-3.5" strokeWidth={1.8} />}
          label="SSH"
          href={`/servers/${server.id}/terminal`}
        />
        <ActionCell
          icon={<Pencil className="w-3.5 h-3.5" strokeWidth={1.8} />}
          label="Edit"
          href={`/servers?focus=${server.id}`}
        />
        <ActionCell
          icon={<Trash2 className="w-3.5 h-3.5" strokeWidth={1.8} />}
          label="Del"
          href={`/servers?focus=${server.id}`}
          danger
        />
      </div>
    </div>
  );
}

/* ─── Pieces (mirror the Servers page hero card) ─── */

function InfoPair({
  label,
  value,
  capitalize: cap,
}: {
  label: string;
  value: string;
  capitalize?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-baseline gap-1.5 min-w-0">
      <span className="text-zinc-400 uppercase tracking-wider text-[9px] w-12 flex-shrink-0">
        {label}
      </span>
      <span
        className="relative group min-w-0 flex-1"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <span
          className={`text-zinc-900 font-medium truncate block ${cap ? 'capitalize' : ''}`}
        >
          {value}
        </span>
        <span
          className={`pointer-events-none absolute z-50 left-0 bottom-full mb-1 px-2 py-1 rounded-md bg-zinc-900 text-white text-[10px] whitespace-nowrap shadow-lg transition-opacity duration-150 ${
            open ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          <span className="text-zinc-400 uppercase tracking-wider mr-1.5">{label}</span>
          <span className={cap ? 'capitalize' : ''}>{value}</span>
        </span>
      </span>
    </div>
  );
}

function MetricRow({ label, value, pct }: { label: string; value: string; pct: number }) {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-1">
        <p className="text-[10px] text-zinc-500 uppercase tracking-wider">{label}</p>
        <p className="text-xs font-semibold text-zinc-900 tabular-nums">{value}</p>
      </div>
      <div className="mt-1 h-1 bg-zinc-100 rounded-full overflow-hidden">
        <div
          className="h-full bg-orange-500 rounded-full transition-all duration-500"
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

function ActionCell({
  icon,
  label,
  href,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  href: string;
  danger?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`px-2 py-2.5 flex items-center justify-center gap-1.5 text-[11px] transition-colors ${
        danger
          ? 'text-zinc-600 hover:bg-red-50 hover:text-red-600'
          : 'text-zinc-600 hover:bg-stone-50 hover:text-zinc-900'
      }`}
    >
      <span className="flex-shrink-0">{icon}</span>
      <span>{label}</span>
    </Link>
  );
}

function CopyButton({ value, title }: { value: string; title?: string }) {
  const [copied, setCopied] = useState(false);
  const doCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (!value) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // clipboard denied — swallow
    }
  };
  return (
    <button
      type="button"
      onClick={doCopy}
      title={copied ? 'Copied!' : title || 'Copy'}
      aria-label={copied ? 'Copied' : title || 'Copy'}
      className={`inline-flex items-center justify-center w-4 h-4 rounded-md flex-shrink-0 transition-colors ${
        copied ? 'text-emerald-600 bg-emerald-50' : 'text-zinc-400 hover:text-zinc-900 hover:bg-stone-100'
      }`}
    >
      {copied ? (
        <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
      ) : (
        <Copy className="w-2.5 h-2.5" strokeWidth={1.8} />
      )}
    </button>
  );
}

/* ─── Formatters ─── */

function shortKernel(k: string): string {
  const m = k.match(/^([\d.]+)/);
  return m ? m[1] : k;
}

function shortCpuModel(model: string): string {
  // "Intel(R) Xeon(R) CPU E5-2680 v3 @ 2.50GHz" → "Intel Xeon E5-2680 v3"
  return model
    .replace(/\(R\)|\(TM\)|CPU|Processor/gi, '')
    .replace(/@\s*[\d.]+\s*GHz/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeDiskShort(t: string): string {
  return t.replace(/Gi$/, ' GB').replace(/G$/, ' GB').replace(/Ti$/, ' TB').replace(/T$/, ' TB');
}

// "1 week, 4 days, 20 hours, 40 minutes" → "1w 4d"
function shortUptime(raw: string): string {
  const w = raw.match(/(\d+)\s*week/);
  const d = raw.match(/(\d+)\s*day/);
  const h = raw.match(/(\d+)\s*hour/);
  const min = raw.match(/(\d+)\s*minute/);
  const parts: string[] = [];
  if (w) parts.push(`${w[1]}w`);
  if (d) parts.push(`${d[1]}d`);
  if (!parts.length && h) parts.push(`${h[1]}h`);
  if (!parts.length && min) parts.push(`${min[1]}m`);
  return parts.length ? parts.join(' ') : raw;
}

function capitalizeOs(s: string): string {
  if (s === 'darwin') return 'macOS';
  return s.charAt(0).toUpperCase() + s.slice(1);
}
