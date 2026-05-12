'use client';

/**
 * Shared chrome for the Docker section — used by /docker, /docker/images,
 * and /docker/compose. Keeps the visual language consistent and lets each
 * route stay focused on its own data.
 */

import { useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Container as ContainerIcon, HardDrive, Box, RefreshCw, Search, X, Plus,
  Copy, Check, Play, Power, Trash2, FileText, Link2, Layers, GitBranch, ArrowUpCircle,
  Network, Globe, Unlink,
} from 'lucide-react';
import DockerSetupPanel from '../DockerSetupPanel';

/* ───────── ServerPills ───────── */

export function ServerPills({
  servers,
  selectedId,
  onSelect,
}: {
  servers: any[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  if (servers.length === 0) {
    return (
      <div className="mb-6 bg-white border border-dashed border-zinc-200 rounded-2xl p-4 text-center text-xs text-zinc-500">
        No servers configured yet — add one on the{' '}
        <Link href="/servers" className="text-orange-600 hover:underline">Servers page</Link> first.
      </div>
    );
  }
  return (
    <div className="mb-6 flex items-center gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1 pb-1">
      {servers.map((s: any) => {
        const isActive = s.id === selectedId;
        const online = s.status === 'online';
        return (
          <button
            key={s.id}
            onClick={() => onSelect(s.id)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-2xl text-sm transition-all flex-shrink-0 border ${
              isActive
                ? 'bg-zinc-900 text-white border-zinc-900 shadow-[0_4px_16px_rgba(0,0,0,0.16)]'
                : 'bg-white text-zinc-700 hover:text-zinc-900 border-zinc-200 hover:border-zinc-300'
            }`}
          >
            <span className="relative flex w-1.5 h-1.5">
              {online && (
                <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-75" />
              )}
              <span
                className={`relative rounded-full w-1.5 h-1.5 ${
                  online ? 'bg-emerald-500' : 'bg-zinc-400'
                }`}
              />
            </span>
            <span className="font-medium">{s.name}</span>
            <span className={`text-[10px] font-mono ${isActive ? 'text-white/60' : 'text-zinc-400'}`}>
              {s.host}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ───────── DockerSubNav ───────── */

const SUB_NAV = [
  { href: '/docker',          label: 'Containers' },
  { href: '/docker/images',   label: 'Images' },
  { href: '/docker/networks', label: 'Networks' },
  { href: '/docker/compose',  label: 'Compose' },
];

export function DockerSubNav({ serverParam }: { serverParam?: string }) {
  const pathname = usePathname();
  return (
    <div className="flex items-end gap-6 pb-2">
      {SUB_NAV.map((t) => {
        const isActive = pathname === t.href;
        const href = serverParam ? `${t.href}?server=${serverParam}` : t.href;
        return (
          <Link
            key={t.href}
            href={href}
            className={`text-sm transition-colors ${
              isActive
                ? 'text-zinc-900 border-b-2 border-orange-500 pb-1 font-medium'
                : 'text-zinc-500 hover:text-zinc-900'
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}

/* ───────── DockerHero — big number + sub-nav + right slot ───────── */

export function DockerHero({
  count,
  noun,
  serverParam,
  rightSlot,
}: {
  count: number;
  noun: string;
  serverParam?: string;
  rightSlot?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-6 mb-6">
      <div className="flex flex-wrap items-end gap-8 flex-1 min-w-[260px]">
        <h1 className="text-5xl md:text-6xl font-black text-zinc-900 tracking-[-0.04em] leading-none tabular-nums">
          {count}
          <span className="text-xl md:text-2xl font-medium ml-2 align-top mt-2 inline-block tracking-normal text-zinc-700">
            {noun}
          </span>
        </h1>
        <DockerSubNav serverParam={serverParam} />
      </div>
      <div className="flex items-center gap-3">{rightSlot}</div>
    </div>
  );
}

/* ───────── EngineStatsCard — engine status + 3 inline stats ───────── */

export function EngineStatsCard({
  serverId,
  containersTotal,
  containersRunning,
  imagesCount,
  imagesSize,
}: {
  serverId: string;
  containersTotal: number;
  containersRunning: number;
  imagesCount: number;
  imagesSize: string;
}) {
  if (!serverId) return null;
  const containersStopped = containersTotal - containersRunning;
  return (
    <div className="relative bg-white border border-zinc-200 rounded-3xl overflow-hidden mb-6 shadow-[0_2px_16px_rgba(0,0,0,0.04)]">
      <div className="pointer-events-none absolute inset-0 rounded-3xl overflow-hidden">
        <div className="absolute -top-16 -right-16 w-64 h-64 rounded-full bg-orange-200/40 blur-3xl" />
      </div>
      <div className="relative px-6 pt-5 pb-4">
        <DockerSetupPanel serverId={serverId} bare />
      </div>
      <div className="relative border-t border-zinc-100" />
      <div className="relative grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-zinc-100">
        <InlineStat
          accent="orange"
          icon={<ContainerIcon className="w-4 h-4" strokeWidth={2} />}
          kicker="Containers"
          value={containersTotal}
          sub={`${containersRunning} running · ${containersStopped} stopped`}
          pct={containersTotal > 0 ? (containersRunning / containersTotal) * 100 : undefined}
        />
        <InlineStat
          accent="blue"
          icon={<HardDrive className="w-4 h-4" strokeWidth={2} />}
          kicker="Images"
          value={imagesCount}
          sub={imagesSize ? `${imagesSize} on disk` : '—'}
        />
        <InlineStat
          accent="violet"
          icon={<Box className="w-4 h-4" strokeWidth={2} />}
          kicker="Containers up"
          value={containersRunning}
          sub={
            containersTotal > 0
              ? `${Math.round((containersRunning / containersTotal) * 100)}% live`
              : 'no data'
          }
          pct={containersTotal > 0 ? (containersRunning / containersTotal) * 100 : undefined}
        />
      </div>
    </div>
  );
}

export function InlineStat({
  accent,
  icon,
  kicker,
  value,
  sub,
  pct,
}: {
  accent: 'orange' | 'blue' | 'violet' | 'emerald' | 'amber';
  icon: React.ReactNode;
  kicker: string;
  value: React.ReactNode;
  sub: string;
  pct?: number;
}) {
  const tints = {
    orange:  { iconBg: 'from-orange-400 to-orange-600 shadow-[0_4px_12px_rgba(255,140,66,0.3)]',  bar: 'bg-orange-500',  kicker: 'text-orange-600' },
    blue:    { iconBg: 'from-blue-400 to-blue-600 shadow-[0_4px_12px_rgba(59,130,246,0.3)]',      bar: 'bg-blue-500',    kicker: 'text-blue-600' },
    violet:  { iconBg: 'from-violet-400 to-violet-600 shadow-[0_4px_12px_rgba(139,92,246,0.3)]',  bar: 'bg-violet-500',  kicker: 'text-violet-600' },
    emerald: { iconBg: 'from-emerald-400 to-emerald-600 shadow-[0_4px_12px_rgba(16,185,129,0.3)]', bar: 'bg-emerald-500', kicker: 'text-emerald-600' },
    amber:   { iconBg: 'from-amber-400 to-amber-600 shadow-[0_4px_12px_rgba(245,158,11,0.3)]',    bar: 'bg-amber-500',   kicker: 'text-amber-600' },
  }[accent];
  return (
    <div className="px-6 py-4">
      <div className="flex items-center gap-2 mb-2">
        <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${tints.iconBg} flex items-center justify-center text-white`}>
          {icon}
        </div>
        <p className={`text-[10px] uppercase tracking-[0.18em] font-semibold ${tints.kicker}`}>
          {kicker}
        </p>
      </div>
      <p className="text-3xl font-black text-zinc-900 tabular-nums tracking-[-0.04em] leading-none">
        {value}
      </p>
      <p className="text-[11px] text-zinc-500 mt-1.5">{sub}</p>
      {pct !== undefined && (
        <div className="mt-2 h-1 rounded-full bg-stone-100 overflow-hidden">
          <div
            className={`h-full ${tints.bar} rounded-full transition-all duration-500`}
            style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
          />
        </div>
      )}
    </div>
  );
}

/* ───────── Helpers shared across cards ───────── */

export function CopyChip({ value, title = 'Copy' }: { value: string; title?: string }) {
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
    } catch {}
  };
  return (
    <button
      type="button"
      onClick={doCopy}
      title={copied ? 'Copied!' : title}
      aria-label={copied ? 'Copied' : title}
      className={`inline-flex items-center justify-center w-4 h-4 rounded-md flex-shrink-0 transition-colors ${
        copied
          ? 'text-emerald-600 bg-emerald-50'
          : 'text-zinc-400 hover:text-zinc-900 hover:bg-stone-100'
      }`}
    >
      {copied ? <Check className="w-2.5 h-2.5" strokeWidth={2.5} /> : <Copy className="w-2.5 h-2.5" strokeWidth={1.8} />}
    </button>
  );
}

export function EmptyState({
  title,
  hint,
  icon,
}: {
  title: string;
  hint: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-dashed border-zinc-200 rounded-3xl p-10 text-center">
      <div className="w-12 h-12 mx-auto rounded-2xl bg-stone-100 flex items-center justify-center mb-3 text-zinc-400">
        {icon ?? <ContainerIcon className="w-5 h-5" strokeWidth={1.8} />}
      </div>
      <p className="text-sm text-zinc-700 font-medium">{title}</p>
      <p className="text-xs text-zinc-500 mt-1">{hint}</p>
    </div>
  );
}

export function ActionCell({
  icon,
  label,
  onClick,
  disabled,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`px-2 py-2.5 flex items-center justify-center gap-1.5 text-[11px] transition-colors ${
        disabled
          ? 'opacity-30 cursor-not-allowed text-zinc-500'
          : danger
            ? 'text-zinc-600 hover:bg-red-50 hover:text-red-600'
            : 'text-zinc-600 hover:bg-stone-50 hover:text-zinc-900'
      }`}
    >
      <span className="flex-shrink-0">{icon}</span>
      <span>{label}</span>
    </button>
  );
}

export function KV({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline gap-1.5 min-w-0">
      <span className="text-zinc-400 uppercase tracking-wider text-[9px] w-14 flex-shrink-0">
        {label}
      </span>
      <span
        className={`text-zinc-900 font-medium truncate ${mono ? 'font-mono' : ''}`}
        title={value}
      >
        {value}
      </span>
    </div>
  );
}

/* ───────── ContainerHeroCard ───────── */

export function ContainerHeroCard({
  container,
  linkable,
  onStart,
  onStop,
  onRemove,
  onLogs,
  onLink,
}: {
  container: any;
  linkable: boolean;
  onStart: () => void;
  onStop: () => void;
  onRemove: () => void;
  onLogs: () => void;
  onLink: () => void;
}) {
  const running = container.state === 'running';
  const image = String(container.image || '');
  const portList = String(container.ports || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 4);

  return (
    <div
      className={`relative bg-white rounded-2xl border transition-all overflow-visible ${
        running
          ? 'border-zinc-200 shadow-[0_2px_8px_rgba(0,0,0,0.04)] hover:shadow-[0_8px_20px_rgba(0,0,0,0.06)]'
          : 'border-zinc-200 bg-stone-50/30 shadow-[0_2px_8px_rgba(0,0,0,0.04)]'
      }`}
    >
      <div className="pointer-events-none absolute inset-0 rounded-2xl overflow-hidden">
        <div
          className={`absolute top-0 right-0 w-32 h-32 rounded-full blur-3xl opacity-40 ${
            running ? 'bg-emerald-200' : 'bg-zinc-200'
          }`}
          style={{ transform: 'translate(40%, -50%)' }}
        />
      </div>
      <div className="relative px-4 pt-4 pb-3 flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
            running ? 'bg-zinc-900 text-white' : 'bg-stone-100 text-zinc-500'
          }`}>
            <ContainerIcon className="w-4 h-4" strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <p className="text-base font-semibold text-zinc-900 truncate leading-tight">
              {container.name}
            </p>
            <p className="text-[10px] text-zinc-500 font-mono truncate leading-tight mt-0.5 flex items-center gap-1">
              <span className="truncate">{image}</span>
              <CopyChip value={image} />
            </p>
          </div>
        </div>
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] uppercase tracking-wider flex-shrink-0 ${
          running
            ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
            : 'bg-stone-50 text-zinc-500 border border-zinc-200'
        }`}>
          <span className="relative flex w-1.5 h-1.5">
            {running && <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-75" />}
            <span className={`relative rounded-full w-1.5 h-1.5 ${running ? 'bg-emerald-500' : 'bg-zinc-400'}`} />
          </span>
          {container.state}
        </span>
      </div>
      <div className="relative px-4 pb-3">
        <p className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1">Status</p>
        <p className={`text-2xl font-black tabular-nums leading-none tracking-tight truncate ${
          running ? 'text-zinc-900' : 'text-zinc-500'
        }`} title={container.status}>
          {container.status || (running ? 'Up' : 'Exited')}
        </p>
      </div>
      <div className="relative px-4 pb-3 flex flex-wrap gap-1">
        {portList.length > 0 ? (
          portList.map((p, i) => (
            <span key={i} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-100 border border-zinc-200 text-[10px] text-zinc-700 font-mono">
              {p}
            </span>
          ))
        ) : (
          <span className="text-[10px] text-zinc-400">no published ports</span>
        )}
      </div>
      <div className="relative px-4 pb-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
        <KV label="ID" value={String(container.id).slice(0, 12)} mono />
        <KV label="Created" value={container.created || '—'} />
      </div>
      <div className="relative border-t border-zinc-100 grid grid-cols-4 divide-x divide-zinc-100">
        <ActionCell icon={<FileText className="w-3.5 h-3.5" strokeWidth={1.8} />} label="Logs" onClick={onLogs} />
        {running ? (
          <ActionCell icon={<Power className="w-3.5 h-3.5" strokeWidth={1.8} />} label="Stop" onClick={onStop} />
        ) : (
          <ActionCell icon={<Play className="w-3.5 h-3.5" strokeWidth={1.8} />} label="Start" onClick={onStart} />
        )}
        <ActionCell icon={<Link2 className="w-3.5 h-3.5" strokeWidth={1.8} />} label="Link" onClick={onLink} disabled={!linkable} />
        <ActionCell icon={<Trash2 className="w-3.5 h-3.5" strokeWidth={1.8} />} label="Del" onClick={onRemove} danger />
      </div>
    </div>
  );
}

/* ───────── ImageHeroCard — new for the Images page ───────── */

export function ImageHeroCard({
  image,
  updateStatus,
  onPull,
  onCheck,
  onRemove,
}: {
  image: any;
  updateStatus?: { state: UpdateStatusState; message?: string };
  onPull: () => void;
  onCheck: () => void;
  onRemove: () => void;
}) {
  const repo = image.repository === '<none>' ? null : image.repository;
  const tag = image.tag === '<none>' ? null : image.tag;
  const fullRef = repo && tag ? `${repo}:${tag}` : image.id;
  const isPullable = !!repo && !!tag;
  const status = updateStatus;
  return (
    <div className="relative bg-white rounded-2xl border border-zinc-200 shadow-[0_2px_8px_rgba(0,0,0,0.04)] hover:shadow-[0_8px_20px_rgba(0,0,0,0.06)] transition-all overflow-visible">
      <div className="pointer-events-none absolute inset-0 rounded-2xl overflow-hidden">
        <div className="absolute top-0 right-0 w-32 h-32 rounded-full bg-blue-200/40 blur-3xl"
             style={{ transform: 'translate(40%, -50%)' }} />
      </div>
      <div className="relative px-4 pt-4 pb-3 flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center text-white shadow-[0_4px_12px_rgba(59,130,246,0.3)] flex-shrink-0">
            <Layers className="w-4 h-4" strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <p className="text-base font-semibold text-zinc-900 truncate leading-tight">
              {repo ?? <span className="italic text-zinc-400">untagged</span>}
            </p>
            <p className="text-[10px] text-zinc-500 font-mono truncate leading-tight mt-0.5 flex items-center gap-1">
              <span className="truncate">{tag || image.id.slice(7, 19)}</span>
              <CopyChip value={fullRef} title="Copy ref" />
            </p>
          </div>
        </div>
        {status && (
          <UpdateStatusChip status={status} />
        )}
      </div>
      <div className="relative px-4 pb-3">
        <p className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1">Size</p>
        <p className="text-2xl font-black text-zinc-900 tabular-nums leading-none tracking-tight">
          {image.size || '—'}
        </p>
      </div>
      <div className="relative px-4 pb-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
        <KV label="ID" value={String(image.id).replace(/^sha256:/, '').slice(0, 12)} mono />
        <KV label="Created" value={image.created || '—'} />
      </div>
      <div className="relative border-t border-zinc-100 grid grid-cols-3 divide-x divide-zinc-100">
        <ActionCell
          icon={
            status?.state === 'checking' ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" strokeWidth={1.8} />
            ) : (
              <GitBranch className="w-3.5 h-3.5" strokeWidth={1.8} />
            )
          }
          label="Check"
          onClick={onCheck}
          disabled={!isPullable}
        />
        {status?.state === 'update-available' ? (
          // Emphasised when an update is available: orange fill, animated arrow.
          <button
            onClick={onPull}
            disabled={!isPullable}
            className="px-2 py-2.5 flex items-center justify-center gap-1.5 text-[11px] font-semibold bg-orange-500 hover:bg-orange-400 text-white transition-colors"
          >
            <ArrowUpCircle className="w-3.5 h-3.5 animate-bounce" strokeWidth={2} />
            Update
          </button>
        ) : (
          <ActionCell
            icon={<RefreshCw className="w-3.5 h-3.5" strokeWidth={1.8} />}
            label="Update"
            onClick={onPull}
            disabled={!isPullable}
          />
        )}
        <ActionCell
          icon={<Trash2 className="w-3.5 h-3.5" strokeWidth={1.8} />}
          label="Del"
          onClick={onRemove}
          danger
        />
      </div>
    </div>
  );
}

export type UpdateStatusState =
  | 'checking'
  | 'up-to-date'
  | 'update-available'
  | 'updated'
  | 'local-only'
  | 'error';

function UpdateStatusChip({
  status,
}: {
  status: { state: UpdateStatusState; message?: string };
}) {
  if (status.state === 'checking') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-50 text-zinc-500 border border-zinc-200 text-[10px] uppercase tracking-wider">
        <RefreshCw className="w-2.5 h-2.5 animate-spin" strokeWidth={2} />
        checking
      </span>
    );
  }
  if (status.state === 'up-to-date') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100 text-[10px] uppercase tracking-wider">
        <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
        up to date
      </span>
    );
  }
  if (status.state === 'update-available') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200 text-[10px] uppercase tracking-wider animate-pulse">
        ↑ update available
      </span>
    );
  }
  if (status.state === 'updated') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100 text-[10px] uppercase tracking-wider">
        <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
        updated
      </span>
    );
  }
  if (status.state === 'local-only') {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-600 border border-zinc-200 text-[10px] uppercase tracking-wider"
        title="No remote registry to compare against"
      >
        local
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-100 text-[10px] uppercase tracking-wider"
      title={status.message}
    >
      error
    </span>
  );
}

/* ───────── Collapsible search pill (icon → input on click) ───────── */

export function CollapsibleSearch({
  value,
  onChange,
  placeholder = 'Search…',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(!!value);
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div
      className={`relative bg-white rounded-full border border-zinc-200 shadow-sm transition-[width,box-shadow,border-color] duration-200 ease-out overflow-hidden ${
        open
          ? 'w-64 focus-within:border-orange-500 focus-within:ring-1 focus-within:ring-orange-200'
          : 'w-10 hover:border-zinc-300'
      }`}
    >
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setTimeout(() => inputRef.current?.focus(), 0);
        }}
        tabIndex={open ? -1 : 0}
        aria-label="Open search"
        className="absolute left-0 top-0 w-10 h-10 flex items-center justify-center text-zinc-500 hover:text-zinc-900 transition-colors"
      >
        <Search className="w-4 h-4" strokeWidth={2} />
      </button>
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => { if (!value) setOpen(false); }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            onChange('');
            setOpen(false);
            inputRef.current?.blur();
          }
        }}
        placeholder={placeholder}
        tabIndex={open ? 0 : -1}
        className={`bg-transparent pl-10 pr-9 py-2 h-10 text-sm text-zinc-900 placeholder:text-zinc-400 outline-none w-full transition-opacity duration-150 ${
          open ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      />
      {open && value && (
        <button
          type="button"
          onClick={() => { onChange(''); inputRef.current?.focus(); }}
          aria-label="Clear"
          className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full hover:bg-stone-100 text-zinc-400 hover:text-zinc-900 flex items-center justify-center"
        >
          <X className="w-3 h-3" strokeWidth={2} />
        </button>
      )}
    </div>
  );
}

/* ───────── NetworkHeroCard ───────── */

export interface NetworkRow {
  id: string;
  name: string;
  driver: string;
  scope: string;
  containers?: string[];
}

const SYSTEM_NETWORKS = new Set(['bridge', 'host', 'none']);

export function NetworkHeroCard({
  network,
  onInspect,
  onConnect,
  onDisconnect,
  onRemove,
}: {
  network: NetworkRow;
  onInspect?: () => void;
  onConnect: () => void;
  onDisconnect: (container: string) => void;
  onRemove: () => void;
}) {
  const isSystem = SYSTEM_NETWORKS.has(network.name);
  const isBridge = network.driver === 'bridge';
  const driverTint = isBridge
    ? 'from-emerald-400 to-emerald-600 shadow-[0_4px_12px_rgba(16,185,129,0.3)]'
    : network.driver === 'overlay'
      ? 'from-violet-400 to-violet-600 shadow-[0_4px_12px_rgba(139,92,246,0.3)]'
      : network.driver === 'host'
        ? 'from-amber-400 to-amber-600 shadow-[0_4px_12px_rgba(245,158,11,0.3)]'
        : 'from-zinc-400 to-zinc-600 shadow-[0_4px_12px_rgba(0,0,0,0.15)]';
  const blobTint = isBridge
    ? 'bg-emerald-200/40'
    : network.driver === 'overlay'
      ? 'bg-violet-200/40'
      : network.driver === 'host'
        ? 'bg-amber-200/40'
        : 'bg-zinc-200/40';
  return (
    <div className="relative bg-white rounded-2xl border border-zinc-200 shadow-[0_2px_8px_rgba(0,0,0,0.04)] hover:shadow-[0_8px_20px_rgba(0,0,0,0.06)] transition-all overflow-visible">
      <div className="pointer-events-none absolute inset-0 rounded-2xl overflow-hidden">
        <div
          className={`absolute top-0 right-0 w-32 h-32 rounded-full blur-3xl opacity-70 ${blobTint}`}
          style={{ transform: 'translate(40%, -50%)' }}
        />
      </div>

      <div className="relative px-4 pt-4 pb-3 flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${driverTint} flex items-center justify-center text-white flex-shrink-0`}>
            <Network className="w-4 h-4" strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <p className="text-base font-semibold text-zinc-900 truncate leading-tight">
              {network.name}
            </p>
            <p className="text-[10px] text-zinc-500 font-mono truncate leading-tight mt-0.5 flex items-center gap-1">
              <span className="truncate">{network.id.slice(0, 12)}</span>
              <CopyChip value={network.id} title="Copy ID" />
            </p>
          </div>
        </div>
        {isSystem && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-100 text-zinc-500 border border-zinc-200 text-[10px] uppercase tracking-wider flex-shrink-0">
            system
          </span>
        )}
      </div>

      <div className="relative px-4 pb-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
        <KV label="Driver" value={network.driver || '—'} />
        <KV label="Scope" value={network.scope || '—'} />
      </div>

      {/* Connected containers */}
      <div className="relative px-4 pb-3">
        <p className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1.5 flex items-center justify-between">
          <span>Connected</span>
          <span className="font-mono text-zinc-400 normal-case">
            {network.containers?.length ?? 0}
          </span>
        </p>
        {network.containers && network.containers.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {network.containers.slice(0, 8).map((c) => (
              <span
                key={c}
                className="group inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-100 border border-zinc-200 text-[10px] text-zinc-700 font-mono"
              >
                {c}
                <button
                  type="button"
                  onClick={() => onDisconnect(c)}
                  aria-label={`Disconnect ${c}`}
                  title="Disconnect"
                  className="opacity-0 group-hover:opacity-100 hover:text-red-600 transition-opacity"
                >
                  <Unlink className="w-2.5 h-2.5" strokeWidth={2} />
                </button>
              </span>
            ))}
            {network.containers.length > 8 && (
              <span className="text-[10px] text-zinc-400">+{network.containers.length - 8} more</span>
            )}
          </div>
        ) : (
          <p className="text-[10px] text-zinc-400">No containers attached</p>
        )}
      </div>

      <div className="relative border-t border-zinc-100 grid grid-cols-2 divide-x divide-zinc-100">
        <ActionCell
          icon={<Link2 className="w-3.5 h-3.5" strokeWidth={1.8} />}
          label="Connect"
          onClick={onConnect}
        />
        <ActionCell
          icon={<Trash2 className="w-3.5 h-3.5" strokeWidth={1.8} />}
          label="Remove"
          onClick={onRemove}
          danger
          disabled={isSystem}
        />
      </div>
    </div>
  );
}

/* ───────── Tiny utility — parse an image's size string into MB ───────── */

export function parseImageSizeMB(sizeStr?: string): number {
  if (!sizeStr) return 0;
  const m = String(sizeStr).match(/([\d.]+)\s*([KMGT]?)B?/i);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  const unit = (m[2] || '').toUpperCase();
  const mult =
    unit === 'K' ? 1 / 1024 :
    unit === 'M' ? 1 :
    unit === 'G' ? 1024 :
    unit === 'T' ? 1024 * 1024 :
    1 / (1024 * 1024);
  return n * mult;
}

export function formatTotalSize(totalMB: number): string {
  return totalMB > 1024 ? `${(totalMB / 1024).toFixed(1)} GB` : `${totalMB.toFixed(0)} MB`;
}

export { Plus, RefreshCw };
