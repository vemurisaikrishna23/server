'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell, ArrowUpRight, ChevronDown, Filter, Calendar,
  Search, Server as ServerIcon, TrendingUp, Rocket, GitBranch,
  RefreshCw, AlertTriangle, Container as ContainerIcon, Code2, Globe,
  BarChart3, Settings as SettingsIcon, Activity, Sparkles, Zap, Shield,
  CheckCircle2, Check,
} from 'lucide-react';
import {
  PieChart, Pie, Cell,
  AreaChart, Area, ResponsiveContainer,
  BarChart, Bar, XAxis, Cell as BarCell,
  Tooltip,
} from 'recharts';
import { serversApi, deploymentsApi, cicdApi, dashboardApi, domainsApi } from '../../api/client';
import { useMetrics } from '../../hooks/useMetrics';

/* ---------- Reusable card chrome ---------- */

// Purely decorative — the whole card is the click target via its parent <Link>.
// Using <div>s (not <button>/<a>) avoids nested interactive content, which is
// invalid HTML and triggers Next.js hydration errors when the parent is a Link.
function CardActions({ inverted = false }: { inverted?: boolean; href?: string }) {
  const cls = inverted
    ? 'w-6 h-6 rounded-full bg-white/30 text-white flex items-center justify-center'
    : 'w-6 h-6 rounded-full bg-stone-100 text-zinc-600 flex items-center justify-center';
  return (
    <div className="flex gap-1.5 absolute top-5 right-5 z-10 pointer-events-none">
      <div className={cls} aria-hidden="true">
        <Bell className="w-3 h-3" strokeWidth={1.8} />
      </div>
      <div className={cls} aria-hidden="true">
        <ArrowUpRight className="w-3 h-3" strokeWidth={1.8} />
      </div>
    </div>
  );
}

/* ---------- HeroStrip — full-width command-center summary ----------
   Big at-a-glance numbers + status pills. Matches the Overview page's
   "huge number" energy and the Servers page's gradient corner aesthetic. */

function HeroStrip({
  serversOnline,
  serversTotal,
  containersRunning,
  containersTotal,
  activeDeployments,
  totalPipelines,
  totalDomains,
  avgCpu,
}: {
  serversOnline: number;
  serversTotal: number;
  containersRunning: number;
  containersTotal: number;
  activeDeployments: number;
  totalPipelines: number;
  totalDomains: number;
  avgCpu: number;
}) {
  const uptimePct = serversTotal > 0 ? Math.round((serversOnline / serversTotal) * 100) : 0;
  const stats = [
    { label: 'Servers online', value: `${serversOnline}/${serversTotal}`, href: '/servers', icon: <ServerIcon className="w-3.5 h-3.5" /> },
    { label: 'Containers up', value: `${containersRunning}/${containersTotal}`, href: '/docker', icon: <ContainerIcon className="w-3.5 h-3.5" /> },
    { label: 'Deployments', value: String(activeDeployments), href: '/deployments', icon: <Rocket className="w-3.5 h-3.5" /> },
    { label: 'Pipelines', value: String(totalPipelines), href: '/cicd', icon: <GitBranch className="w-3.5 h-3.5" /> },
    { label: 'Domains', value: String(totalDomains), href: '/domains', icon: <Globe className="w-3.5 h-3.5" /> },
  ];
  return (
    <div className="relative col-span-12 bg-gradient-to-br from-zinc-900 via-zinc-900 to-[#1A1A1A] rounded-3xl p-6 md:p-8 overflow-hidden">
      {/* Decorative orange blobs */}
      <div className="pointer-events-none absolute -top-20 -right-20 w-72 h-72 rounded-full bg-orange-500/30 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 left-10 w-56 h-56 rounded-full bg-orange-700/20 blur-3xl" />

      <div className="relative flex flex-col lg:flex-row items-start lg:items-end justify-between gap-6">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-500/20 border border-orange-400/30 text-orange-200 text-[10px] uppercase tracking-[0.18em] mb-3">
            <Sparkles className="w-3 h-3" strokeWidth={2} />
            Command center
          </span>
          <h2 className="text-5xl md:text-6xl font-black text-white tracking-[-0.04em] leading-[0.95] tabular-nums">
            {uptimePct}
            <span className="text-3xl md:text-4xl text-white/60 font-medium ml-1 align-top">%</span>
          </h2>
          <p className="mt-2 text-sm text-white/70 max-w-md">
            Fleet uptime · {serversOnline} of {serversTotal} servers online · avg CPU {avgCpu}%
          </p>
        </div>

        {/* Live pulse pills */}
        <div className="flex flex-wrap gap-2">
          {stats.map((s) => (
            <Link
              key={s.label}
              href={s.href}
              className="group relative flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-orange-400/40 backdrop-blur-sm transition-colors"
            >
              <span className="w-7 h-7 rounded-lg bg-orange-500/20 text-orange-300 flex items-center justify-center flex-shrink-0">
                {s.icon}
              </span>
              <div className="min-w-0">
                <p className="text-[9px] uppercase tracking-wider text-white/50 leading-none">
                  {s.label}
                </p>
                <p className="text-sm font-semibold text-white tabular-nums leading-tight mt-0.5">
                  {s.value}
                </p>
              </div>
              <ArrowUpRight className="w-3 h-3 text-white/40 group-hover:text-orange-300 transition-colors" strokeWidth={2} />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- SectionCard — reusable grandeur card for a nav section ----------
   Layout: gradient corner blob + icon tile + label + giant number + sublabel
   + footer chip row. Drops into a 12-col grid (col-span configurable). */

/* ─── Tiny inline sparkline used in several grandeur cards ─── */
function Sparkline({
  data,
  color = '#FF8C42',
  height = 40,
}: {
  data: number[];
  color?: string;
  height?: number;
}) {
  if (data.length < 2) {
    return <div className="w-full" style={{ height }} />;
  }
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const range = max - min || 1;
  const W = 200;
  const H = height;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * W;
    const y = H - ((v - min) / range) * H;
    return `${x},${y}`;
  });
  const polyline = pts.join(' ');
  const areaPath = `M0,${H} L${polyline.split(' ').join(' L')} L${W},${H} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" preserveAspectRatio="none" style={{ height }}>
      <defs>
        <linearGradient id={`spark-${color}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.35} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#spark-${color})`} />
      <polyline points={polyline} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ─── Grandeur card 1: SERVERS hero ─── */
function GServersCard({
  online,
  total,
  avgCpu,
  cpuSeries,
}: {
  online: number;
  total: number;
  avgCpu: number;
  cpuSeries: number[];
}) {
  const offline = total - online;
  const pct = total > 0 ? Math.round((online / total) * 100) : 0;
  return (
    <Link
      href="/servers"
      className="relative col-span-12 lg:col-span-6 bg-white border border-zinc-200 rounded-3xl p-6 min-h-[300px] block hover:border-zinc-300 hover:shadow-[0_12px_32px_rgba(0,0,0,0.06)] transition-all overflow-hidden group"
    >
      {/* Decorative blobs */}
      <div className="pointer-events-none absolute inset-0 rounded-3xl overflow-hidden">
        <div className="absolute -top-16 -right-16 w-72 h-72 rounded-full bg-orange-200/60 blur-3xl" />
        <div className="absolute -bottom-20 -left-10 w-56 h-56 rounded-full bg-amber-100/60 blur-3xl" />
      </div>

      <div className="relative flex items-start justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-orange-400 to-orange-600 flex items-center justify-center text-white shadow-[0_8px_24px_rgba(255,140,66,0.35)] flex-shrink-0">
            <ServerIcon className="w-5 h-5" strokeWidth={2} />
          </div>
          <div>
            <p className="text-[10px] text-orange-600 uppercase tracking-[0.18em] font-semibold">Fleet</p>
            <p className="text-lg font-semibold text-zinc-900 leading-tight">Servers</p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] uppercase tracking-wider border ${
            offline > 0
              ? 'bg-amber-50 text-amber-700 border-amber-100'
              : online > 0
                ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                : 'bg-stone-100 text-zinc-500 border-zinc-200'
          }`}
        >
          <span className="relative flex w-1.5 h-1.5">
            <span className={`absolute inset-0 rounded-full animate-ping opacity-75 ${
              offline > 0 ? 'bg-amber-400' : online > 0 ? 'bg-emerald-400' : 'bg-zinc-400'
            }`} />
            <span className={`relative rounded-full w-1.5 h-1.5 ${
              offline > 0 ? 'bg-amber-500' : online > 0 ? 'bg-emerald-500' : 'bg-zinc-400'
            }`} />
          </span>
          {offline > 0 ? `${offline} down` : online > 0 ? 'All up' : 'Idle'}
        </span>
      </div>

      {/* Hero number */}
      <div className="relative mt-6 flex items-end gap-3">
        <p className="text-7xl md:text-8xl font-black text-zinc-900 tabular-nums tracking-[-0.04em] leading-none">
          {total}
        </p>
        <div className="pb-2">
          <p className="text-xs text-zinc-500 uppercase tracking-wider">Total servers</p>
          <p className="text-sm font-semibold text-zinc-900 tabular-nums">
            <span className="text-emerald-600">{online} online</span>
            <span className="text-zinc-300 mx-1.5">/</span>
            <span className="text-zinc-500">{offline} offline</span>
          </p>
        </div>
      </div>

      {/* Online ratio split bar */}
      <div className="relative mt-5 flex items-center gap-3">
        <div className="flex-1 h-2 rounded-full bg-stone-100 overflow-hidden flex">
          <div className="h-full bg-gradient-to-r from-emerald-400 to-emerald-500" style={{ width: `${pct}%` }} />
          <div className="h-full bg-zinc-200" style={{ width: `${100 - pct}%` }} />
        </div>
        <span className="text-xs font-bold tabular-nums text-zinc-900">{pct}%</span>
      </div>

      {/* CPU sparkline + footer chips */}
      <div className="relative mt-5 grid grid-cols-[1fr_auto] gap-4 items-end">
        <div>
          <p className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1">CPU trend across fleet</p>
          <Sparkline data={cpuSeries.length > 1 ? cpuSeries : [avgCpu, avgCpu]} color="#FF8C42" height={36} />
        </div>
        <div className="flex flex-col items-end">
          <p className="text-3xl font-bold text-zinc-900 tabular-nums leading-none">{avgCpu}%</p>
          <p className="text-[10px] text-zinc-500 uppercase tracking-wider mt-1">avg cpu</p>
        </div>
      </div>

      <div className="relative mt-5 flex items-center justify-between pt-4 border-t border-zinc-100 text-xs text-zinc-500 group-hover:text-orange-600 transition-colors">
        <span className="font-medium">Manage fleet</span>
        <ArrowUpRight className="w-4 h-4" strokeWidth={2} />
      </div>
    </Link>
  );
}

/* ─── Grandeur card 2: DEPLOYMENTS hero (orange filled, dramatic) ─── */
function GDeploymentsCard({
  active,
  total,
  today,
}: {
  active: number;
  total: number;
  today: number;
}) {
  return (
    <Link
      href="/deployments"
      className="relative col-span-12 lg:col-span-6 bg-gradient-to-br from-orange-500 via-orange-500 to-orange-700 rounded-3xl p-6 min-h-[300px] block hover:from-orange-400 hover:to-orange-600 transition-all overflow-hidden group shadow-[0_8px_32px_rgba(255,140,66,0.25)]"
    >
      {/* Halftone pattern overlay */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage: 'radial-gradient(circle, rgba(255,255,255,0.6) 1px, transparent 1.5px)',
          backgroundSize: '14px 14px',
        }}
      />
      <div className="pointer-events-none absolute -bottom-10 -right-10 w-64 h-64 rounded-full bg-orange-300/40 blur-3xl" />
      <div className="pointer-events-none absolute -top-16 -left-16 w-56 h-56 rounded-full bg-amber-200/30 blur-3xl" />

      <div className="relative flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur-sm border border-white/20 flex items-center justify-center text-white flex-shrink-0">
            <Rocket className="w-5 h-5" strokeWidth={2} />
          </div>
          <div>
            <p className="text-[10px] text-white/70 uppercase tracking-[0.18em] font-semibold">Live</p>
            <p className="text-lg font-semibold text-white leading-tight">Deployments</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] uppercase tracking-wider bg-white/15 backdrop-blur-sm border border-white/20 text-white">
          <Zap className="w-2.5 h-2.5" strokeWidth={2.5} />
          {active > 0 ? 'active' : 'idle'}
        </span>
      </div>

      <div className="relative mt-6 flex items-end gap-3">
        <p className="text-7xl md:text-8xl font-black text-white tabular-nums tracking-[-0.04em] leading-none">
          {active}
        </p>
        <div className="pb-2">
          <p className="text-xs text-white/70 uppercase tracking-wider">Running</p>
          <p className="text-sm font-semibold text-white tabular-nums">{total} total</p>
        </div>
      </div>

      {/* Bubble cluster — kept from original but bigger */}
      <div className="relative mt-6 flex items-center gap-2">
        <div className="px-3 py-1.5 rounded-full bg-white/15 backdrop-blur-sm border border-white/20 text-white text-xs font-semibold tabular-nums">
          {today} <span className="text-white/70 font-normal">today</span>
        </div>
        <div className="px-3 py-1.5 rounded-full bg-white/15 backdrop-blur-sm border border-white/20 text-white text-xs font-semibold tabular-nums">
          {total - active} <span className="text-white/70 font-normal">stopped</span>
        </div>
        <div className="px-3 py-1.5 rounded-full bg-zinc-900 text-white text-xs font-semibold tabular-nums">
          {total > 0 ? Math.round((active / total) * 100) : 0}%
          <span className="text-white/70 font-normal ml-1">up</span>
        </div>
      </div>

      <div className="relative mt-6 flex items-center justify-between pt-4 border-t border-white/15 text-xs text-white">
        <span className="font-medium">Launch deployments</span>
        <ArrowUpRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" strokeWidth={2} />
      </div>
    </Link>
  );
}

/* ─── Grandeur card 3: CONTAINERS hero (donut + list teaser) ─── */
function GContainersCard({
  running,
  stopped,
  byServer,
}: {
  running: number;
  stopped: number;
  byServer: { name: string; running: number; stopped: number }[];
}) {
  const total = running + stopped;
  const runPct = total > 0 ? (running / total) * 100 : 0;
  return (
    <Link
      href="/docker"
      className="relative col-span-12 lg:col-span-6 bg-white border border-zinc-200 rounded-3xl p-6 min-h-[300px] block hover:border-zinc-300 hover:shadow-[0_12px_32px_rgba(0,0,0,0.06)] transition-all overflow-hidden group"
    >
      <div className="pointer-events-none absolute inset-0 rounded-3xl overflow-hidden">
        <div className="absolute -top-16 -right-16 w-72 h-72 rounded-full bg-blue-200/60 blur-3xl" />
      </div>

      <div className="relative flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center text-white shadow-[0_8px_24px_rgba(59,130,246,0.35)] flex-shrink-0">
            <ContainerIcon className="w-5 h-5" strokeWidth={2} />
          </div>
          <div>
            <p className="text-[10px] text-blue-600 uppercase tracking-[0.18em] font-semibold">Docker</p>
            <p className="text-lg font-semibold text-zinc-900 leading-tight">Containers</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] uppercase tracking-wider bg-blue-50 text-blue-700 border border-blue-100">
          {Math.round(runPct)}% up
        </span>
      </div>

      <div className="relative mt-5 grid grid-cols-[auto_1fr] gap-5 items-center">
        {/* Donut */}
        <div className="relative w-[140px] h-[140px] flex-shrink-0">
          <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
            <circle cx="18" cy="18" r="15.9155" fill="none" stroke="#F1F5F9" strokeWidth="3.5" />
            <circle
              cx="18"
              cy="18"
              r="15.9155"
              fill="none"
              stroke="url(#donut-grad)"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={`${runPct}, 100`}
            />
            <defs>
              <linearGradient id="donut-grad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#3B82F6" />
                <stop offset="100%" stopColor="#60A5FA" />
              </linearGradient>
            </defs>
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <p className="text-3xl font-black text-zinc-900 tabular-nums leading-none">{total}</p>
            <p className="text-[9px] text-zinc-500 uppercase tracking-wider mt-1">total</p>
          </div>
        </div>

        {/* Legend + per-server teaser */}
        <div className="min-w-0">
          <div className="flex items-center gap-4 mb-3">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-blue-500" />
              <span className="text-xs font-semibold text-zinc-900 tabular-nums">{running}</span>
              <span className="text-[10px] text-zinc-500 uppercase tracking-wider">running</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-zinc-300" />
              <span className="text-xs font-semibold text-zinc-900 tabular-nums">{stopped}</span>
              <span className="text-[10px] text-zinc-500 uppercase tracking-wider">stopped</span>
            </div>
          </div>
          <div className="space-y-1.5 max-h-[88px] overflow-hidden">
            {byServer.slice(0, 3).map((s) => {
              const subTotal = s.running + s.stopped;
              const subPct = subTotal > 0 ? (s.running / subTotal) * 100 : 0;
              return (
                <div key={s.name} className="flex items-center gap-2 text-[11px]">
                  <span className="text-zinc-600 truncate flex-1 min-w-0">{s.name}</span>
                  <div className="w-16 h-1 rounded-full bg-stone-100 overflow-hidden flex-shrink-0">
                    <div className="h-full bg-blue-500" style={{ width: `${subPct}%` }} />
                  </div>
                  <span className="text-zinc-700 tabular-nums w-10 text-right flex-shrink-0">
                    {s.running}/{subTotal}
                  </span>
                </div>
              );
            })}
            {byServer.length === 0 && (
              <p className="text-[11px] text-zinc-400">No host has containers yet</p>
            )}
          </div>
        </div>
      </div>

      <div className="relative mt-5 flex items-center justify-between pt-4 border-t border-zinc-100 text-xs text-zinc-500 group-hover:text-blue-600 transition-colors">
        <span className="font-medium">Open Docker</span>
        <ArrowUpRight className="w-4 h-4" strokeWidth={2} />
      </div>
    </Link>
  );
}

/* ─── Grandeur card 4: PIPELINES (area chart hero) ─── */
function GPipelineCard({
  totalPipelines,
  pipelineRuns,
}: {
  totalPipelines: number;
  pipelineRuns: { day: string; total: number; success: number; failed: number; running: number }[];
}) {
  const runsLast7 = pipelineRuns.reduce((a, r) => a + r.total, 0);
  const successCount = pipelineRuns.reduce((a, r) => a + r.success, 0);
  const failedCount = pipelineRuns.reduce((a, r) => a + r.failed, 0);
  const data = pipelineRuns.map((r) => ({ day: r.day.slice(5), v: r.total }));
  const successRate = runsLast7 > 0 ? Math.round((successCount / runsLast7) * 100) : 0;
  return (
    <Link
      href="/cicd"
      className="relative col-span-12 lg:col-span-6 bg-white border border-zinc-200 rounded-3xl p-6 min-h-[300px] block hover:border-zinc-300 hover:shadow-[0_12px_32px_rgba(0,0,0,0.06)] transition-all overflow-hidden group"
    >
      <div className="pointer-events-none absolute inset-0 rounded-3xl overflow-hidden">
        <div className="absolute -top-16 -right-16 w-72 h-72 rounded-full bg-amber-200/60 blur-3xl" />
      </div>

      <div className="relative flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-white shadow-[0_8px_24px_rgba(245,158,11,0.35)] flex-shrink-0">
            <GitBranch className="w-5 h-5" strokeWidth={2} />
          </div>
          <div>
            <p className="text-[10px] text-amber-600 uppercase tracking-[0.18em] font-semibold">Pipelines</p>
            <p className="text-lg font-semibold text-zinc-900 leading-tight">CI / CD</p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] uppercase tracking-wider border ${
            runsLast7 === 0
              ? 'bg-stone-100 text-zinc-500 border-zinc-200'
              : successRate >= 80
                ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
                : 'bg-amber-50 text-amber-700 border-amber-100'
          }`}
        >
          {runsLast7 === 0 ? 'idle' : `${successRate}% success`}
        </span>
      </div>

      <div className="relative mt-5 grid grid-cols-[auto_1fr] gap-6 items-center">
        <div>
          <p className="text-7xl font-black text-zinc-900 tabular-nums tracking-[-0.04em] leading-none">
            {totalPipelines}
          </p>
          <p className="text-xs text-zinc-500 uppercase tracking-wider mt-1">pipelines</p>
          <div className="mt-3 flex flex-col gap-1 text-[11px] tabular-nums">
            <div className="flex items-center gap-1.5 text-emerald-700">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              {successCount} success
            </div>
            <div className="flex items-center gap-1.5 text-red-600">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
              {failedCount} failed
            </div>
            <div className="flex items-center gap-1.5 text-zinc-500">
              <span className="w-1.5 h-1.5 rounded-full bg-zinc-300" />
              {runsLast7} total · 7d
            </div>
          </div>
        </div>

        <div className="relative h-32">
          <div className="absolute -top-1 right-2 z-10 px-2.5 py-0.5 bg-amber-500 text-white text-[10px] font-semibold rounded-full tabular-nums shadow-[0_4px_12px_rgba(245,158,11,0.35)]">
            {runsLast7} runs
          </div>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 16, right: 0, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="pipeline-grand" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F59E0B" stopOpacity={0.45} />
                  <stop offset="100%" stopColor="#F59E0B" stopOpacity={0} />
                </linearGradient>
              </defs>
              <Tooltip
                contentStyle={{ background: '#FFFFFF', border: '1px solid #F59E0B', borderRadius: 8, fontSize: 11 }}
                labelStyle={{ color: '#71717A' }}
                cursor={{ stroke: '#F59E0B', strokeOpacity: 0.3 }}
              />
              <Area type="monotone" dataKey="v" stroke="#F59E0B" strokeWidth={2.5} fill="url(#pipeline-grand)" dot={false} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="relative mt-5 flex items-center justify-between pt-4 border-t border-zinc-100 text-xs text-zinc-500 group-hover:text-amber-600 transition-colors">
        <span className="font-medium">Open CI/CD</span>
        <ArrowUpRight className="w-4 h-4" strokeWidth={2} />
      </div>
    </Link>
  );
}

/* ─── Smaller cards (still rich) for secondary nav sections ─── */
function GSmallCard({
  href,
  icon,
  label,
  kicker,
  value,
  sublabel,
  accent,
  decoration,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  kicker: string;
  value: React.ReactNode;
  sublabel: string;
  accent: 'violet' | 'emerald' | 'rose' | 'zinc';
  decoration?: React.ReactNode;
}) {
  const tint = {
    violet: { icon: 'from-violet-400 to-violet-600 shadow-[0_6px_16px_rgba(139,92,246,0.3)]', blob: 'bg-violet-200/60', hover: 'group-hover:text-violet-600', kicker: 'text-violet-600' },
    emerald: { icon: 'from-emerald-400 to-emerald-600 shadow-[0_6px_16px_rgba(16,185,129,0.3)]', blob: 'bg-emerald-200/60', hover: 'group-hover:text-emerald-600', kicker: 'text-emerald-600' },
    rose: { icon: 'from-rose-400 to-rose-600 shadow-[0_6px_16px_rgba(244,63,94,0.3)]', blob: 'bg-rose-200/60', hover: 'group-hover:text-rose-600', kicker: 'text-rose-600' },
    zinc: { icon: 'from-zinc-700 to-zinc-900 shadow-[0_6px_16px_rgba(0,0,0,0.2)]', blob: 'bg-zinc-200/60', hover: 'group-hover:text-zinc-900', kicker: 'text-zinc-600' },
  }[accent];
  return (
    <Link
      href={href}
      className="relative col-span-12 sm:col-span-6 lg:col-span-3 bg-white border border-zinc-200 rounded-3xl p-5 min-h-[220px] block hover:border-zinc-300 hover:shadow-[0_8px_24px_rgba(0,0,0,0.06)] transition-all overflow-hidden group"
    >
      <div className="pointer-events-none absolute inset-0 rounded-3xl overflow-hidden">
        <div className={`absolute -top-12 -right-12 w-44 h-44 rounded-full ${tint.blob} blur-3xl`} />
      </div>

      <div className="relative flex items-center justify-between">
        <div className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${tint.icon} flex items-center justify-center text-white`}>
          {icon}
        </div>
        {decoration}
      </div>

      <p className={`relative text-[10px] uppercase tracking-[0.18em] font-semibold mt-4 ${tint.kicker}`}>
        {kicker}
      </p>
      <p className="relative text-lg font-semibold text-zinc-900 leading-tight">{label}</p>
      <p className="relative text-5xl font-black text-zinc-900 tabular-nums tracking-[-0.04em] leading-none mt-3">
        {value}
      </p>
      <p className="relative text-xs text-zinc-500 mt-2 truncate">{sublabel}</p>

      <div className={`relative mt-4 flex items-center justify-between pt-3 border-t border-zinc-100 text-[11px] text-zinc-500 ${tint.hover} transition-colors`}>
        <span className="font-medium">Open</span>
        <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={2} />
      </div>
    </Link>
  );
}

/* ---------- Card 1: Total Servers ---------- */

function TotalServersCard({ onlineCount, totalCount }: { onlineCount: number; totalCount: number }) {
  const days = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const pct = totalCount > 0 ? Math.round((onlineCount / totalCount) * 100) : 0;
  const filled = Math.min(95, Math.max(5, pct || 5));
  return (
    <Link
      href="/servers"
      className="relative col-span-12 md:col-span-6 lg:col-span-3 bg-white border border-zinc-200 rounded-3xl p-6 min-h-[220px] block hover:bg-stone-50 transition-colors"
    >
      <CardActions href="/servers" />
      <p className="text-base text-zinc-700 font-medium">Total Servers</p>
      <div className="mt-6 text-5xl font-medium text-zinc-900 tabular-nums tracking-tight">
        {totalCount}
      </div>
      <p className="mt-1 text-xs text-zinc-500 tabular-nums">
        {onlineCount} online · {totalCount - onlineCount} offline
      </p>

      <div className="mt-6 relative h-2 rounded-full bg-stone-200">
        <div className="absolute top-0 left-0 h-2 rounded-full bg-orange-500" style={{ width: `${filled}%` }} />
        <div className="absolute top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-white ring-2 ring-orange-500" style={{ left: `calc(${filled}% - 8px)` }} />
        <div
          className="absolute top-1/2 -translate-y-1/2 h-px"
          style={{
            left: `calc(${filled}% + 12px)`,
            right: 0,
            backgroundImage:
              'repeating-linear-gradient(to right, #FF8C42 0, #FF8C42 4px, transparent 4px, transparent 8px)',
          }}
        />
      </div>
      <div className="mt-3 flex justify-between text-xs text-zinc-500">
        {days.map((d) => <span key={d}>{d}</span>)}
      </div>
    </Link>
  );
}

/* ---------- Card 2: Active Deployments ---------- */

function ActiveDeploymentsCard({ active, total }: { active: number; total: number }) {
  return (
    <Link
      href="/deployments"
      className="relative col-span-12 md:col-span-6 lg:col-span-3 bg-orange-500 rounded-3xl p-6 min-h-[220px] overflow-hidden block hover:bg-orange-400 transition-colors"
    >
      <CardActions inverted href="/deployments" />
      <p className="text-base text-white font-medium">Active Deployments</p>
      <div className="mt-6 text-6xl font-medium text-white tabular-nums tracking-tight">
        {active}
      </div>
      <p className="mt-1 text-sm text-white/80">
        {total} total · {active} running
      </p>

      <div className="pointer-events-none absolute bottom-3 right-3 w-40 h-20">
        <div className="absolute right-2 bottom-2 w-24 h-12 rounded-full bg-orange-700 pattern-stripes" style={{ transform: 'rotate(-8deg)' }} />
        <div className="absolute right-12 bottom-1 w-16 h-9 rounded-full bg-orange-600 pattern-dots flex items-center justify-center" style={{ transform: 'rotate(6deg)' }}>
          <span className="text-[10px] font-semibold text-white tabular-nums">
            {total > 0 ? Math.round((active / total) * 100) : 0}%
          </span>
        </div>
        <div className="absolute right-0 bottom-7 w-12 h-7 rounded-full bg-zinc-900 flex items-center justify-center" style={{ transform: 'rotate(-4deg)' }}>
          <span className="text-[10px] font-semibold text-white tabular-nums">{active}</span>
        </div>
      </div>
    </Link>
  );
}

/* ---------- Card 3: Container Status ---------- */

function ContainerStatusCard({
  running,
  stopped,
  loading,
  errorServers,
}: {
  running: number;
  stopped: number;
  loading: boolean;
  errorServers: number;
}) {
  const hasData = running + stopped > 0;
  const data = hasData
    ? [
        { name: 'Running', value: running, color: '#FF8C42' },
        { name: 'Stopped', value: stopped, color: '#10B981' },
      ]
    : [
        { name: 'Running', value: 1, color: '#E4E4E7' },
        { name: 'Stopped', value: 1, color: '#F4F4F5' },
      ];
  const runPct = hasData ? Math.round((running / (running + stopped)) * 100) : 0;
  const stopPct = hasData ? 100 - runPct : 0;
  return (
    <Link
      href="/docker"
      className="relative col-span-12 md:col-span-6 lg:col-span-3 bg-white border border-zinc-200 rounded-3xl p-6 min-h-[220px] block hover:bg-stone-50 transition-colors"
    >
      <CardActions href="/docker" />
      <p className="text-base text-zinc-700 font-medium">Container Status</p>

      <div className="relative mt-2 h-[120px] flex items-center justify-center">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={data} dataKey="value" cx="50%" cy="50%" innerRadius={36} outerRadius={56} paddingAngle={2} startAngle={90} endAngle={450} stroke="none" isAnimationActive={false}>
              {data.map((d) => <Cell key={d.name} fill={d.color} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-zinc-700 tabular-nums">{runPct}</span>
        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-zinc-700 tabular-nums">{stopPct}</span>
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <span className="text-2xl font-medium text-zinc-900 tabular-nums">{running + stopped}</span>
        </div>
      </div>

      <div className="mt-2 flex items-center gap-4 text-sm text-zinc-700">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-orange-500" />
          <span className="tabular-nums">{running} running</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span className="tabular-nums">{stopped} stopped</span>
        </div>
      </div>

      {loading && (
        <p className="mt-1 text-[10px] text-zinc-500 flex items-center gap-1">
          <RefreshCw className="w-2.5 h-2.5 animate-spin" /> querying servers
        </p>
      )}
      {errorServers > 0 && !loading && (
        <p className="mt-1 text-[10px] text-amber-600 flex items-center gap-1">
          <AlertTriangle className="w-2.5 h-2.5" /> {errorServers} server(s) unreachable
        </p>
      )}
    </Link>
  );
}

/* ---------- Card 4: Pipeline Activity ---------- */

function PipelineActivityCard({
  pipelineRuns,
  totalPipelines,
}: {
  pipelineRuns: { day: string; total: number; success: number; failed: number; running: number }[];
  totalPipelines: number;
}) {
  const runsLast7 = pipelineRuns.reduce((acc, r) => acc + r.total, 0);
  const data = pipelineRuns.map((r) => ({
    day: r.day.slice(5), // "MM-DD"
    v: r.total,
  }));
  const successCount = pipelineRuns.reduce((acc, r) => acc + r.success, 0);
  const failedCount = pipelineRuns.reduce((acc, r) => acc + r.failed, 0);

  return (
    <Link
      href="/cicd"
      className="relative col-span-12 md:col-span-6 lg:col-span-3 bg-white border border-zinc-200 rounded-3xl p-6 min-h-[220px] block hover:bg-stone-50 transition-colors"
    >
      <CardActions href="/cicd" />
      <p className="text-base text-zinc-700 font-medium">Pipelines</p>

      <div className="mt-1 flex items-center gap-1 text-xs text-zinc-500">
        <span>Last 7 days</span>
        <ChevronDown className="w-3 h-3" strokeWidth={1.8} />
      </div>

      <div className="mt-3 flex items-end gap-3">
        <div className="flex-1">
          <p className="text-3xl font-medium text-zinc-900 tabular-nums">{totalPipelines}</p>
          <p className="text-xs text-zinc-500">{totalPipelines === 1 ? 'pipeline' : 'pipelines'}</p>
          <div className="mt-3 space-y-1 text-[10px] tabular-nums">
            <div className="flex items-center gap-1.5 text-emerald-600">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              {successCount} success
            </div>
            <div className="flex items-center gap-1.5 text-red-600">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
              {failedCount} failed
            </div>
          </div>
        </div>
        <div className="flex-1 relative h-24">
          <div className="absolute -top-1 right-2 z-10 px-2 py-0.5 bg-orange-500 text-white text-[10px] font-semibold rounded-full tabular-nums">
            {runsLast7} runs
          </div>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 12, right: 0, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="pipelineFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FF8C42" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="#FF8C42" stopOpacity={0} />
                </linearGradient>
              </defs>
              <Tooltip
                contentStyle={{ background: '#FFFFFF', border: '1px solid #FF8C42', borderRadius: 8, fontSize: 11 }}
                labelStyle={{ color: '#71717A' }}
                cursor={{ stroke: '#FF8C42', strokeOpacity: 0.3 }}
              />
              <Area type="monotone" dataKey="v" stroke="#FF8C42" strokeWidth={2} fill="url(#pipelineFill)" dot={false} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </Link>
  );
}

/* ---------- Card 5: Resource Trends Overview ---------- */

function ResourceTrendsCard({
  perServerCpu,
}: {
  perServerCpu: { name: string; cpu: number }[];
}) {
  const haveData = perServerCpu.length > 0;
  const data = haveData
    ? perServerCpu.slice(0, 7)
    : [
        { name: 'A', cpu: 22 },
        { name: 'B', cpu: 35 },
        { name: 'C', cpu: 18 },
        { name: 'D', cpu: 71 },
        { name: 'E', cpu: 42 },
        { name: 'F', cpu: 28 },
        { name: 'G', cpu: 47 },
      ];
  const maxIdx = data.reduce((mi, d, i, arr) => (d.cpu > arr[mi].cpu ? i : mi), 0);
  const peak = data[maxIdx];
  const avgCpu = haveData ? Math.round(data.reduce((a, d) => a + d.cpu, 0) / data.length) : 0;
  const status =
    avgCpu < 50 ? { label: 'healthy', color: 'text-emerald-600' } :
    avgCpu < 80 ? { label: 'busy', color: 'text-amber-600' } :
    { label: 'critical', color: 'text-red-600' };

  return (
    <div className="relative col-span-12 lg:col-span-8 bg-white border border-zinc-200 rounded-3xl p-6 min-h-[360px]">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-base text-zinc-700 font-medium">Resource Trends Overview</p>
          <p className="mt-1 text-xs text-zinc-500">CPU % across {data.length} server(s)</p>
        </div>
        <div className="flex gap-1.5">
          <button className="w-7 h-7 rounded-full bg-zinc-900 text-white flex items-center justify-center" aria-label="Filter">
            <Filter className="w-3.5 h-3.5" strokeWidth={1.8} />
          </button>
          <button className="w-7 h-7 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-700 flex items-center justify-center" aria-label="Calendar">
            <Calendar className="w-3.5 h-3.5" strokeWidth={1.8} />
          </button>
          <button className="w-7 h-7 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-700 flex items-center justify-center" aria-label="Open">
            <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.8} />
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-12 gap-6">
        <div className="col-span-12 md:col-span-8 relative">
          {haveData && (
            <div
              className="absolute z-10 -top-1"
              style={{ left: `calc(${(maxIdx + 0.5) * (100 / data.length)}% - 30px)` }}
            >
              <div className="px-3 py-1 rounded-full bg-orange-500 text-white text-xs font-semibold tabular-nums whitespace-nowrap">
                {peak.cpu.toFixed(0)}%
              </div>
              <div className="mx-auto mt-0.5 w-px h-3 bg-orange-500" />
            </div>
          )}

          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 24, right: 0, bottom: 0, left: 0 }}>
                <defs>
                  <pattern id="hatch" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
                    <rect width="6" height="6" fill="#E4E4E7" />
                    <line x1="0" y1="0" x2="0" y2="6" stroke="#D4D4D8" strokeWidth="3" />
                  </pattern>
                  <pattern id="halftone" patternUnits="userSpaceOnUse" width="6" height="6">
                    <rect width="6" height="6" fill="#FF8C42" />
                    <circle cx="3" cy="3" r="1" fill="rgba(0,0,0,0.25)" />
                  </pattern>
                </defs>
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#71717A', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  interval={0}
                />
                <Tooltip
                  contentStyle={{ background: '#FFFFFF', border: '1px solid #E4E4E7', borderRadius: 8, fontSize: 11, color: '#18181B' }}
                  labelStyle={{ color: '#71717A' }}
                  formatter={(v: any) => [`${v}%`, 'CPU']}
                  cursor={{ fill: 'rgba(255,140,66,0.08)' }}
                />
                <Bar dataKey="cpu" radius={[20, 20, 20, 20]}>
                  {data.map((_, i) => (
                    <BarCell key={i} fill={i === maxIdx ? 'url(#halftone)' : 'url(#hatch)'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="col-span-12 md:col-span-4 flex flex-col justify-center gap-1 border-l border-zinc-200 pl-6">
          <div className="text-5xl font-medium text-zinc-900 tabular-nums tracking-tight">
            {avgCpu}%
          </div>
          <div className={`flex items-center gap-1 text-sm ${status.color}`}>
            <TrendingUp className="w-3.5 h-3.5" strokeWidth={2} />
            <span>{status.label}</span>
          </div>
          <p className="mt-1 text-xs text-zinc-500">Average CPU usage</p>
          <div className="mt-4 text-2xl font-medium text-zinc-700 tabular-nums">{peak?.cpu.toFixed(0) ?? 0}%</div>
          <p className="text-xs text-zinc-500">Peak ({peak?.name ?? '—'})</p>
        </div>
      </div>
    </div>
  );
}

/* ---------- Card 6: Top Servers ---------- */

function TopServersCard({
  servers,
  perServer,
}: {
  servers: any[];
  perServer: Record<string, { cpu?: number; memory?: number }>;
}) {
  const onlineWithMetrics = servers
    .filter((s) => s.status === 'online' && perServer[s.id]?.cpu !== undefined)
    .sort((a, b) => (perServer[b.id]?.cpu ?? 0) - (perServer[a.id]?.cpu ?? 0))
    .slice(0, 2);

  const top = onlineWithMetrics.length > 0 ? onlineWithMetrics : servers.slice(0, 2);

  return (
    <div className="col-span-12 lg:col-span-4 flex flex-col gap-4 min-h-[360px]">
      <Link href="/servers" className="relative bg-white hover:bg-stone-50 border border-zinc-200 rounded-3xl p-6 transition-colors block">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-base text-zinc-700 font-medium">Active Servers</p>
            <p className="mt-1 text-xs text-zinc-500 tabular-nums">
              {servers.filter((s) => s.status === 'online').length} of {servers.length} online
            </p>
          </div>
          <div className="w-7 h-7 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-700 flex items-center justify-center">
            <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.8} />
          </div>
        </div>
      </Link>

      <div className="relative bg-white border border-zinc-200 rounded-3xl p-6 flex-1">
        <p className="text-base text-zinc-700 font-medium">Server Performance</p>
        <p className="text-xs text-zinc-500 mt-1">Highest CPU usage</p>
        {top.length === 0 ? (
          <p className="mt-6 text-xs text-zinc-500">No servers yet</p>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-3">
            {top.map((s) => {
              const cpu = perServer[s.id]?.cpu;
              const mem = perServer[s.id]?.memory;
              const healthy = s.status === 'online' && (cpu ?? 0) < 80;
              return (
                <Link
                  href={`/servers/${s.id}`}
                  key={s.id}
                  className="bg-stone-50 hover:bg-stone-100 rounded-2xl p-4 transition-colors block border border-zinc-200"
                >
                  <div className="w-9 h-9 rounded-xl bg-orange-100 flex items-center justify-center mb-3">
                    <ServerIcon className="w-4 h-4 text-orange-500" strokeWidth={1.8} />
                  </div>
                  <p className="text-sm text-zinc-900 font-medium truncate">{s.name}</p>
                  <p className="mt-1 text-xs text-zinc-600 tabular-nums">
                    {cpu !== undefined ? `${cpu.toFixed(0)}% CPU` : '— CPU'}
                  </p>
                  {mem !== undefined && (
                    <p className="text-xs text-zinc-500 tabular-nums">{mem}% RAM</p>
                  )}
                  <div className={`mt-2 flex items-center gap-1 text-[10px] ${healthy ? 'text-emerald-600' : 'text-amber-600'}`}>
                    <TrendingUp className="w-3 h-3" strokeWidth={2} />
                    <span>{s.status === 'online' ? (healthy ? 'healthy' : 'busy') : 'offline'}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Recent activity feed ---------- */

function RecentActivity({ items }: { items: any[] }) {
  if (items.length === 0) {
    return (
      <div className="bg-white border border-zinc-200 rounded-3xl p-6 min-h-[120px] flex items-center justify-center text-sm text-zinc-500">
        No recent activity yet — deploy something to see it here
      </div>
    );
  }
  const statusColor = (status: string) => {
    if (status === 'success') return 'text-emerald-700 bg-emerald-100 border-emerald-200';
    if (status === 'failed') return 'text-red-700 bg-red-100 border-red-200';
    if (status === 'running' || status === 'deploying') return 'text-orange-700 bg-orange-100 border-orange-200';
    return 'text-zinc-600 bg-stone-100 border-zinc-200';
  };
  return (
    <div className="bg-white border border-zinc-200 rounded-3xl p-6">
      <div className="flex items-center justify-between mb-4">
        <p className="text-base text-zinc-700 font-medium">Recent Activity</p>
        <span className="text-xs text-zinc-500">{items.length} events</span>
      </div>
      <div className="space-y-2">
        {items.map((it, i) => (
          <div key={i} className="flex items-center gap-3 py-2 border-b border-zinc-100 last:border-0">
            <div className="w-8 h-8 rounded-xl bg-orange-100 flex items-center justify-center flex-shrink-0">
              {it.type === 'deployment' ? (
                <Rocket className="w-3.5 h-3.5 text-orange-500" strokeWidth={1.8} />
              ) : (
                <GitBranch className="w-3.5 h-3.5 text-orange-500" strokeWidth={1.8} />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm text-zinc-900 truncate">{it.name}</p>
              <p className="text-xs text-zinc-500">
                {it.type === 'deployment' ? 'Deployment' : 'Pipeline run'} · {new Date(it.ts).toLocaleString()}
              </p>
            </div>
            <span className={`px-2.5 py-0.5 rounded-full text-[10px] uppercase tracking-wider border ${statusColor(it.status)}`}>
              {it.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Bottom search row ---------- */

function BottomSearchRow({
  query,
  onQueryChange,
  onSubmit,
}: {
  query: string;
  onQueryChange: (v: string) => void;
  onSubmit: () => void;
}) {
  return (
    <form
      onSubmit={(e) => { e.preventDefault(); onSubmit(); }}
      className="mt-4 flex flex-wrap items-center gap-3"
    >
      <div className="flex-1 min-w-[260px] relative">
        <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" strokeWidth={1.8} />
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search servers, deployments, pipelines… (Enter to search)"
          className="w-full bg-white rounded-full pl-12 pr-5 py-3 border border-zinc-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-200 text-zinc-900 placeholder:text-zinc-400 outline-none"
        />
      </div>
      {[
        { label: 'Region', href: '/servers' },
        { label: 'Status', href: '/servers' },
        { label: 'Tags', href: '/servers' },
        { label: 'Provider', href: '/servers' },
      ].map((item) => (
        <Link
          key={item.label}
          href={item.href}
          className="bg-white hover:bg-stone-50 text-zinc-700 hover:text-zinc-900 border border-zinc-200 rounded-full px-4 py-2 text-sm flex items-center gap-1.5 transition-colors"
        >
          <span>{item.label}</span>
          <ChevronDown className="w-3 h-3" strokeWidth={1.8} />
        </Link>
      ))}
    </form>
  );
}

/* ---------- Main Dashboard ---------- */

const SUB_TABS = ['All', 'production', 'staging', 'development'];

export default function DashboardPage() {
  const router = useRouter();
  const [servers, setServers] = useState<any[]>([]);
  const [deployments, setDeployments] = useState<any[]>([]);
  const [pipelines, setPipelines] = useState<any[]>([]);
  const [pipelineRuns, setPipelineRuns] = useState<any[]>([]);
  const [domains, setDomains] = useState<any[]>([]);
  const [containerSummary, setContainerSummary] = useState<{ total: number; running: number; stopped: number; byServer: any[] } | null>(null);
  const [containersLoading, setContainersLoading] = useState(true);
  const [activity, setActivity] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  // Auto-refresh interval in seconds. `null` = off.
  const [intervalSec, setIntervalSec] = useState<number | null>(30);
  const [showIntervalMenu, setShowIntervalMenu] = useState(false);
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  // Status filter for the dashboard view ('all' | 'online' | 'offline')
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | 'offline'>('all');

  // Filter servers by selected tag (sub-tab)
  const filteredServers = useMemo(() => {
    let out = servers;
    if (activeTab !== 'All') {
      out = out.filter((s: any) =>
        Array.isArray(s.tags) && s.tags.map((t: string) => t.toLowerCase()).includes(activeTab),
      );
    }
    if (statusFilter !== 'all') {
      out = out.filter((s: any) => s.status === statusFilter);
    }
    return out;
  }, [servers, activeTab, statusFilter]);

  const serverIds = filteredServers.map((s: any) => s.id);
  const { metrics } = useMetrics(serverIds);

  const loadAll = async () => {
    setRefreshing(true);
    try {
      const [s, d, p, runs, activity, doms] = await Promise.all([
        serversApi.list(),
        deploymentsApi.list(),
        cicdApi.list(),
        dashboardApi.pipelineRuns(7),
        dashboardApi.activity(8),
        domainsApi.list().catch(() => ({ data: [] })),
      ]);
      setServers(s.data);
      setDeployments(d.data);
      setPipelines(p.data);
      setPipelineRuns(runs.data);
      setActivity(activity.data);
      setDomains(doms.data || []);
      setLastUpdated(new Date());
    } finally {
      setRefreshing(false);
    }
  };

  const loadContainers = async () => {
    setContainersLoading(true);
    try {
      const r = await dashboardApi.containers();
      setContainerSummary(r.data);
    } catch {
      setContainerSummary({ total: 0, running: 0, stopped: 0, byServer: [] });
    } finally {
      setContainersLoading(false);
    }
  };

  // Initial load (once on mount)
  useEffect(() => {
    loadAll();
    loadContainers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-refresh — re-runs whenever the user changes the interval. `null` skips.
  useEffect(() => {
    if (intervalSec === null) return;
    const id = setInterval(() => {
      loadAll();
      loadContainers();
    }, intervalSec * 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intervalSec]);

  // Aggregate counters from filtered set
  const onlineCount = filteredServers.filter((s: any) => s.status === 'online').length;
  const totalCount = filteredServers.length;

  const activeDeployments = deployments.filter((d: any) => d.status === 'running' || d.status === 'deploying').length;

  // Container summary — if filter is "All" use the full sum, otherwise sum just filtered servers' rows
  const filteredContainerCounts = useMemo(() => {
    if (!containerSummary) return { running: 0, stopped: 0, errorServers: 0 };
    const ids = new Set(filteredServers.map((s: any) => s.id));
    const rows = containerSummary.byServer.filter((b: any) => ids.has(b.id));
    return {
      running: rows.reduce((a: number, r: any) => a + r.running, 0),
      stopped: rows.reduce((a: number, r: any) => a + r.stopped, 0),
      errorServers: rows.filter((r: any) => r.error).length,
    };
  }, [containerSummary, filteredServers]);

  // Per-server CPU snapshot for trends + top servers
  const perServer = useMemo(() => {
    const out: Record<string, { cpu?: number; memory?: number }> = {};
    for (const s of filteredServers) {
      const h = metrics[s.id];
      const last = h && h.length > 0 ? h[h.length - 1] : null;
      out[s.id] = { cpu: last?.cpu, memory: last?.memory?.percent };
    }
    return out;
  }, [filteredServers, metrics]);

  const perServerCpu = useMemo(
    () =>
      filteredServers
        .filter((s: any) => perServer[s.id]?.cpu !== undefined)
        .map((s: any) => ({ name: s.name.slice(0, 6), cpu: perServer[s.id].cpu! })),
    [filteredServers, perServer],
  );

  const handleSearch = () => {
    if (!searchQuery.trim()) return;
    router.push(`/servers?q=${encodeURIComponent(searchQuery.trim())}`);
  };

  return (
    <div>
      {/* Page header */}
      <div className="flex flex-wrap items-end justify-between gap-6 mb-8">
        <div className="flex flex-wrap items-end gap-8">
          <h1 className="text-3xl font-semibold heading-italic text-zinc-900">Dashboard</h1>
          <div className="flex items-end gap-6 pb-2">
            {SUB_TABS.map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`text-sm transition-colors capitalize ${
                  activeTab === tab
                    ? 'text-zinc-900 border-b-2 border-orange-500 pb-1'
                    : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {lastUpdated && (
            <span className="text-[11px] text-zinc-500 mr-1 tabular-nums">
              Updated {lastUpdated.toLocaleTimeString()}
            </span>
          )}
          <button
            onClick={() => { loadAll(); loadContainers(); }}
            className="bg-white hover:bg-stone-50 rounded-full px-4 py-2 text-sm flex items-center gap-2 border border-zinc-200 text-zinc-700 hover:text-zinc-900 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} strokeWidth={1.8} />
            Refresh
          </button>
          {/* Auto-refresh interval picker */}
          <div className="relative">
            <button
              onClick={() => setShowIntervalMenu((v) => !v)}
              className={`bg-white rounded-full pl-4 pr-2 py-2 text-sm flex items-center gap-2 border transition-colors ${
                intervalSec === null
                  ? 'border-zinc-200 text-zinc-500'
                  : 'border-zinc-200 text-zinc-700 hover:text-zinc-900'
              }`}
            >
              <span className={`relative flex w-1.5 h-1.5 ${intervalSec === null ? 'opacity-50' : ''}`}>
                {intervalSec !== null && (
                  <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-75" />
                )}
                <span
                  className={`relative rounded-full w-1.5 h-1.5 ${
                    intervalSec === null ? 'bg-zinc-300' : 'bg-emerald-500'
                  }`}
                />
              </span>
              <span>{intervalSec === null ? 'Auto off' : labelForInterval(intervalSec)}</span>
              <span
                role="button"
                aria-label="Disable auto-refresh"
                title="Disable auto-refresh"
                onClick={(e) => {
                  e.stopPropagation();
                  setIntervalSec(intervalSec === null ? 30 : null);
                }}
                className="w-5 h-5 rounded-full hover:bg-stone-100 text-zinc-400 hover:text-zinc-900 flex items-center justify-center transition-colors"
              >
                ×
              </span>
            </button>
            {showIntervalMenu && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setShowIntervalMenu(false)}
                />
                <div className="absolute right-0 mt-2 w-44 z-20 bg-white rounded-2xl border border-zinc-200 shadow-[0_12px_32px_rgba(0,0,0,0.08)] p-1.5">
                  <p className="px-3 pt-1.5 pb-1 text-[10px] text-zinc-400 uppercase tracking-wider">
                    Auto-refresh
                  </p>
                  {[
                    { v: 15, label: 'Every 15 seconds' },
                    { v: 30, label: 'Every 30 seconds' },
                    { v: 60, label: 'Every minute' },
                    { v: 300, label: 'Every 5 minutes' },
                    { v: null, label: 'Off' },
                  ].map((opt) => {
                    const active = intervalSec === opt.v;
                    return (
                      <button
                        key={String(opt.v)}
                        onClick={() => {
                          setIntervalSec(opt.v as number | null);
                          setShowIntervalMenu(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-xs transition-colors ${
                          active
                            ? 'bg-orange-50 text-orange-700'
                            : 'hover:bg-stone-50 text-zinc-700'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {active && <Check className="w-3 h-3" strokeWidth={2.5} />}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Status filter — black round button with a popover */}
          <div className="relative">
            <button
              onClick={() => setShowFilterMenu((v) => !v)}
              aria-label="Filter"
              className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                statusFilter !== 'all'
                  ? 'bg-orange-500 text-white'
                  : 'bg-zinc-900 hover:bg-zinc-800 text-white'
              }`}
            >
              <Filter className="w-4 h-4" strokeWidth={1.8} />
              {statusFilter !== 'all' && (
                <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-white border-2 border-orange-500" />
              )}
            </button>
            {showFilterMenu && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setShowFilterMenu(false)}
                />
                <div className="absolute right-0 mt-2 w-52 z-20 bg-white rounded-2xl border border-zinc-200 shadow-[0_12px_32px_rgba(0,0,0,0.08)] p-1.5">
                  <p className="px-3 pt-1.5 pb-1 text-[10px] text-zinc-400 uppercase tracking-wider">
                    Show servers
                  </p>
                  {[
                    { v: 'all' as const, label: 'All servers', dot: 'bg-zinc-300' },
                    { v: 'online' as const, label: 'Online only', dot: 'bg-emerald-500' },
                    { v: 'offline' as const, label: 'Offline only', dot: 'bg-red-500' },
                  ].map((opt) => {
                    const active = statusFilter === opt.v;
                    return (
                      <button
                        key={opt.v}
                        onClick={() => {
                          setStatusFilter(opt.v);
                          setShowFilterMenu(false);
                        }}
                        className={`w-full flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs transition-colors ${
                          active
                            ? 'bg-orange-50 text-orange-700'
                            : 'hover:bg-stone-50 text-zinc-700'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${opt.dot}`} />
                        <span className="flex-1 text-left">{opt.label}</span>
                        {active && <Check className="w-3 h-3" strokeWidth={2.5} />}
                      </button>
                    );
                  })}
                  {statusFilter !== 'all' && (
                    <button
                      onClick={() => {
                        setStatusFilter('all');
                        setShowFilterMenu(false);
                      }}
                      className="w-full mt-1 px-3 py-1.5 rounded-lg text-[11px] text-zinc-500 hover:text-zinc-900 hover:bg-stone-50 text-left"
                    >
                      Clear filter
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {(() => {
        // Derived metrics consumed by the redesigned hero + section cards.
        const containersTotal = filteredContainerCounts.running + filteredContainerCounts.stopped;
        const avgCpuFleet = perServerCpu.length
          ? Math.round(perServerCpu.reduce((a, p) => a + p.cpu, 0) / perServerCpu.length)
          : 0;
        const sslOk = domains.filter((d: any) => d.ssl_enabled || d.ssl === true || d.ssl_status === 'active').length;
        const pipelineRunsLast7 = pipelineRuns.reduce((a, r: any) => a + (r.total || 0), 0);
        const pipelineSuccess = pipelineRuns.reduce((a, r: any) => a + (r.success || 0), 0);
        const successRate = pipelineRunsLast7 > 0 ? Math.round((pipelineSuccess / pipelineRunsLast7) * 100) : 0;
        const deployedToday = deployments.filter((d: any) => {
          const ts = d.deployed_at || d.created_at || d.updated_at;
          if (!ts) return false;
          const dt = new Date(ts);
          return dt.toDateString() === new Date().toDateString();
        }).length;
        const offlineCount = totalCount - onlineCount;

        return (
          <>
            {/* Hero strip — command center */}
            <div className="grid grid-cols-12 gap-4 mb-4">
              <HeroStrip
                serversOnline={onlineCount}
                serversTotal={totalCount}
                containersRunning={filteredContainerCounts.running}
                containersTotal={containersTotal}
                activeDeployments={activeDeployments}
                totalPipelines={pipelines.length}
                totalDomains={domains.length}
                avgCpu={avgCpuFleet}
              />
            </div>

            {/* Top tier — four grandeur hero cards, each fully bespoke */}
            <div className="grid grid-cols-12 gap-4">
              <GServersCard
                online={onlineCount}
                total={totalCount}
                avgCpu={avgCpuFleet}
                cpuSeries={perServerCpu.map((p: any) => p.cpu)}
              />
              <GDeploymentsCard
                active={activeDeployments}
                total={deployments.length}
                today={deployedToday}
              />
              <GContainersCard
                running={filteredContainerCounts.running}
                stopped={filteredContainerCounts.stopped}
                byServer={
                  containerSummary?.byServer?.map((b: any) => ({
                    name: b.name || b.id?.slice(0, 6) || 'host',
                    running: b.running || 0,
                    stopped: b.stopped || 0,
                  })) || []
                }
              />
              <GPipelineCard totalPipelines={pipelines.length} pipelineRuns={pipelineRuns} />
            </div>

            {/* Secondary tier — the remaining nav surfaces, still rich */}
            <div className="grid grid-cols-12 gap-4 mt-4">
              <GSmallCard
                href="/servers"
                icon={<Code2 className="w-5 h-5" strokeWidth={2} />}
                kicker="In-browser IDE"
                label="Code workspaces"
                value={onlineCount}
                sublabel={`VS Code · Monaco · ${onlineCount} host${onlineCount === 1 ? '' : 's'} ready`}
                accent="violet"
                decoration={
                  <span className="text-[9px] tabular-nums font-mono text-violet-500 bg-violet-50 border border-violet-100 rounded px-1.5 py-0.5">
                    {'</>'}
                  </span>
                }
              />
              <GSmallCard
                href="/domains"
                icon={<Globe className="w-5 h-5" strokeWidth={2} />}
                kicker="Routing & SSL"
                label="Domains"
                value={domains.length}
                sublabel={`${sslOk}/${domains.length || 0} secured · nginx + Let's Encrypt`}
                accent="emerald"
                decoration={
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-100 text-emerald-700 text-[9px] uppercase tracking-wider">
                    <Shield className="w-2.5 h-2.5" strokeWidth={2.5} />
                    SSL
                  </span>
                }
              />
              <GSmallCard
                href="/settings?section=reports"
                icon={<BarChart3 className="w-5 h-5" strokeWidth={2} />}
                kicker="Last 24h"
                label="Fleet uptime"
                value={`${totalCount > 0 ? Math.round((onlineCount / totalCount) * 100) : 0}%`}
                sublabel={`${totalCount} node${totalCount === 1 ? '' : 's'} · ${activity.length} events`}
                accent="rose"
                decoration={
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-100 text-rose-700 text-[9px] uppercase tracking-wider">
                    <Activity className="w-2.5 h-2.5" strokeWidth={2.5} />
                    Live
                  </span>
                }
              />
              <GSmallCard
                href="/settings"
                icon={<SettingsIcon className="w-5 h-5" strokeWidth={2} />}
                kicker="Configuration"
                label="Settings"
                value="—"
                sublabel="Theme · logo · integrations · security"
                accent="zinc"
                decoration={
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-100 border border-zinc-200 text-zinc-600 text-[9px] uppercase tracking-wider">
                    GH · DH
                  </span>
                }
              />
            </div>

            {/* Detail row — keep the strong charts below the section grid */}
            <div className="grid grid-cols-12 gap-4 mt-4">
              <ResourceTrendsCard perServerCpu={perServerCpu} />
              <TopServersCard servers={filteredServers} perServer={perServer} />
            </div>
          </>
        );
      })()}

      {/* Recent activity */}
      <div className="mt-4">
        <RecentActivity items={activity} />
      </div>

      {/* Bottom search row */}
      <BottomSearchRow query={searchQuery} onQueryChange={setSearchQuery} onSubmit={handleSearch} />
    </div>
  );
}

/** Human label for the auto-refresh interval pill. */
function labelForInterval(sec: number): string {
  if (sec < 60) return `Last ${sec}s`;
  if (sec < 3600) {
    const m = Math.round(sec / 60);
    return `Last ${m}m`;
  }
  return `Last ${Math.round(sec / 3600)}h`;
}
