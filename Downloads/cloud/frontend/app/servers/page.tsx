'use client';

import { useState, useEffect, useRef, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { io, Socket } from 'socket.io-client';
import {
  Plus, Terminal, Trash2, Eye, RefreshCw, Cpu, HardDrive, MemoryStick,
  CheckCircle, XCircle, Loader, Server, Pencil, X, Wifi, WifiOff, Globe, Activity, Clock,
  ExternalLink, Copy, Check, ChevronDown, ChevronUp, KeyRound, Lock, Sparkles, Tag, Zap, ArrowRight,
  LayoutGrid, List as ListIcon, Upload, FileText, Search, Code2,
} from 'lucide-react';
import { serversApi } from '../../api/client';
import { useMetrics, MetricPoint } from '../../hooks/useMetrics';
import VSCodeEmbed from '../../components/VSCodeEmbed';

const TerminalWidget = dynamic(() => import('../../components/TerminalWidget'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full bg-[#0F0F0F] rounded-2xl flex items-center justify-center text-zinc-400 text-sm">
      Loading terminal…
    </div>
  ),
});

function getBackendUrl(): string {
  if (typeof window === 'undefined') return '';
  const envUrl = process.env.NEXT_PUBLIC_BACKEND_URL;
  if (envUrl) return envUrl;
  return `${window.location.protocol}//${window.location.hostname}:3001`;
}

interface ServerForm {
  name: string;
  host: string;
  port: string;
  username: string;
  auth_type: 'password' | 'key';
  password: string;
  private_key: string;
  tags: string;
}

const defaultForm: ServerForm = {
  name: '',
  host: '',
  port: '22',
  username: 'root',
  auth_type: 'password',
  password: '',
  private_key: '',
  tags: '',
};

const inputClass =
  'w-full bg-white rounded-full px-5 py-3 border border-zinc-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-200 text-zinc-900 placeholder:text-zinc-400 outline-none transition-colors';

const labelClass = 'block text-xs text-zinc-600 mb-2';

const SUB_TABS = ['All', 'Online', 'Offline'];

export default function ServersPage() {
  return (
    <Suspense fallback={null}>
      <ServersPageInner />
    </Suspense>
  );
}

function ServersPageInner() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams?.get('q') ?? '';
  const [servers, setServers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<ServerForm>(defaultForm);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<Record<string, boolean>>({});
  const [testResults, setTestResults] = useState<Record<string, boolean | null>>({});
  const [testErrors, setTestErrors] = useState<Record<string, string | null>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('All');
  const [query, setQuery] = useState(initialQuery);
  // Collapsed-by-default search — expands into a full input when the icon is
  // clicked. Stays expanded as long as the query has content or the input has
  // focus; collapses when the user blurs it with no query (or hits Escape).
  const [searchOpen, setSearchOpen] = useState<boolean>(!!initialQuery);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [focusedId, setFocusedId] = useState<string>('');
  const [showTerminal, setShowTerminal] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [addingNew, setAddingNew] = useState(false);
  // 'list' = single column + right detail panel.
  // 'grid' = full-width responsive grid, detail panel collapses (clicking a card
  // hops back to list mode with that server focused).
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [systemInfoCache, setSystemInfoCache] = useState<Record<string, any>>({});
  // Per-card collapse state for the "System" info grid on each hero card.
  // Stored at the page level so toggling it doesn't get reset by metric re-renders.
  const [systemCollapsed, setSystemCollapsed] = useState<Record<string, boolean>>({});
  const toggleSystem = (id: string) =>
    setSystemCollapsed((p) => ({ ...p, [id]: !p[id] }));

  const openInlineTerminal = (id: string) => {
    setFocusedId(id);
    setShowCode(false);
    setShowTerminal(true);
  };

  const openInlineCode = (id: string) => {
    setFocusedId(id);
    setShowTerminal(false);
    setShowCode(true);
  };

  // Subscribe to live metrics for ALL visible servers so each card shows live CPU/Mem.
  // The focused server is included since it's always part of the filtered set.
  const serverIds = servers.map((s) => s.id);
  const { metrics } = useMetrics(serverIds);

  // Lazy-load system info for ALL online servers so each card can show OS, CPU,
  // RAM, Disk, Uptime, etc. Only fetched once per server (cached by id).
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

  const load = () => {
    setLoading(true);
    serversApi.list().then((r) => setServers(r.data)).finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const openAdd = () => {
    setForm(defaultForm);
    setEditingId(null);
    // Show the inline "new server" panel in the right column instead of the modal.
    // The detail panel and inline terminal/IDE step aside while it's open.
    setShowTerminal(false);
    setShowCode(false);
    setFocusedId('');
    setAddingNew(true);
  };

  // Called after a successful inline create — switch to viewing the new card.
  const onInlineCreated = (newId: string) => {
    setAddingNew(false);
    setFocusedId(newId);
  };

  const openEdit = (server: any) => {
    setForm({
      name: server.name,
      host: server.host,
      port: String(server.port),
      username: server.username,
      auth_type: server.auth_type,
      password: server.password || '',
      private_key: server.private_key || '',
      tags: Array.isArray(server.tags) ? server.tags.join(', ') : '',
    });
    setEditingId(server.id);
    // Open the inline right-panel for edit too (same as add). The panel reads
    // `editingId` to swap its title and button copy. The Servers list keeps
    // its focused row visible behind, so the user has clear context.
    setShowTerminal(false);
    setShowCode(false);
    setAddingNew(true);
  };

  const save = async (): Promise<string | null> => {
    setSaving(true);
    try {
      const payload = {
        ...form,
        port: parseInt(form.port) || 22,
        tags: form.tags ? form.tags.split(',').map((t: string) => t.trim()).filter(Boolean) : [],
      };
      let createdId: string | null = null;
      if (editingId) {
        await serversApi.update(editingId, payload);
      } else {
        const r = await serversApi.create(payload);
        createdId = r?.data?.id ?? null;
      }
      setShowModal(false);
      load();
      return createdId;
    } catch (e: any) {
      alert(e.response?.data?.error || e.message);
      return null;
    } finally {
      setSaving(false);
    }
  };

  const del = async (id: string) => {
    if (!confirm('Delete this server?')) return;
    await serversApi.delete(id);
    load();
  };

  const test = async (id: string) => {
    setTesting((p) => ({ ...p, [id]: true }));
    setTestErrors((p) => ({ ...p, [id]: null }));
    try {
      const r = await serversApi.test(id);
      setTestResults((p) => ({ ...p, [id]: r.data.success }));
      if (!r.data.success && r.data.error) {
        setTestErrors((p) => ({ ...p, [id]: r.data.error }));
      }
      load();
    } catch (err: any) {
      setTestResults((p) => ({ ...p, [id]: false }));
      setTestErrors((p) => ({ ...p, [id]: err?.response?.data?.error || err?.message || 'Request failed' }));
    } finally {
      setTesting((p) => ({ ...p, [id]: false }));
    }
  };

  const statusBadge = (status: string) => {
    if (status === 'online') return 'bg-emerald-100 text-emerald-700 border border-emerald-200';
    if (status === 'offline') return 'bg-red-100 text-red-700 border border-red-200';
    return 'bg-stone-100 text-zinc-500 border border-zinc-200';
  };

  const filtered = servers.filter((s) => {
    if (activeTab === 'Online' && s.status !== 'online') return false;
    if (activeTab === 'Offline' && s.status !== 'offline') return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      const haystack = [
        s.name,
        s.host,
        s.username,
        ...(Array.isArray(s.tags) ? s.tags : []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const onlineCount = servers.filter((s) => s.status === 'online').length;
  const offlineCount = servers.filter((s) => s.status === 'offline').length;
  const totalCount = servers.length;

  return (
    <div>
      {/* Hero — number + inline sub-tabs to the right of the headline */}
      <div className="flex flex-wrap items-end justify-between gap-6 mb-6">
        <div className="flex flex-wrap items-end gap-8 flex-1 min-w-[260px]">
          {/* Big number headline */}
          <h1 className="text-5xl md:text-6xl font-black text-zinc-900 tracking-[-0.04em] leading-none tabular-nums">
            {totalCount}
            <span className="text-xl md:text-2xl font-medium ml-2 align-top mt-2 inline-block tracking-normal text-zinc-700">
              Server{totalCount !== 1 ? 's' : ''}
            </span>
          </h1>

          {/* Sub-tabs — baseline-aligned to the headline; active tab lifts slightly via pb-1 */}
          <div className="flex items-end gap-6 pb-2">
            {SUB_TABS.map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`text-sm transition-colors ${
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

        <div className="flex items-center gap-3 flex-wrap">
          {/* Collapsible search — icon-only by default, expands on click.
              Width animates from w-10 (just the icon) to w-64 (full input). */}
          <div
            className={`relative bg-white rounded-full border border-zinc-200 shadow-sm transition-[width,box-shadow,border-color] duration-200 ease-out overflow-hidden ${
              searchOpen
                ? 'w-64 focus-within:border-orange-500 focus-within:ring-1 focus-within:ring-orange-200'
                : 'w-10 hover:border-zinc-300'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setSearchOpen(true);
                // Wait for the layout transition before focusing so the cursor
                // lands inside the fully expanded input.
                setTimeout(() => searchInputRef.current?.focus(), 0);
              }}
              tabIndex={searchOpen ? -1 : 0}
              aria-label="Open search"
              className="absolute left-0 top-0 w-10 h-10 flex items-center justify-center text-zinc-500 hover:text-zinc-900 transition-colors"
            >
              <Search className="w-4 h-4" strokeWidth={2} />
            </button>
            <input
              ref={searchInputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onBlur={() => {
                if (!query) setSearchOpen(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setQuery('');
                  setSearchOpen(false);
                  searchInputRef.current?.blur();
                }
              }}
              placeholder="Search…"
              aria-label="Search servers"
              tabIndex={searchOpen ? 0 : -1}
              className={`bg-transparent pl-10 pr-9 py-2 h-10 text-sm text-zinc-900 placeholder:text-zinc-400 outline-none w-full transition-opacity duration-150 ${
                searchOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            />
            {searchOpen && query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                title="Clear"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full hover:bg-stone-100 text-zinc-400 hover:text-zinc-900 flex items-center justify-center"
              >
                <X className="w-3 h-3" strokeWidth={2} />
              </button>
            )}
          </div>
          <button
            onClick={openAdd}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-medium transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4" strokeWidth={2} />
            Add Server
          </button>
        </div>
      </div>

      {/* Card grid — replaces the table */}
      {loading ? (
        <div className="bg-white rounded-3xl shadow-[0_2px_24px_rgba(0,0,0,0.04)] flex items-center justify-center h-32 text-zinc-500 text-sm">
          <Loader className="w-4 h-4 animate-spin mr-2 text-orange-500" /> Loading
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-3xl shadow-[0_2px_24px_rgba(0,0,0,0.04)] flex flex-col items-center justify-center h-48 text-zinc-500">
          <Server className="w-10 h-10 mb-4 text-orange-300" strokeWidth={1.5} />
          <p className="text-sm">No servers</p>
          <button onClick={openAdd} className="mt-3 text-sm text-orange-600 hover:text-orange-500">
            Add your first server
          </button>
        </div>
      ) : (
        <div className={`flex flex-col gap-6 items-start ${viewMode === 'list' ? 'lg:flex-row' : ''}`}>
        {/* Left — scrollable card list.
            • list: narrow column (22rem) with sticky right detail panel
            • grid: full-width fluid grid; detail panel hides */}
        <div
          className={`scrollbar-hide pr-1 -mr-1 ${
            viewMode === 'list'
              ? 'overflow-y-auto w-full lg:w-auto lg:flex-shrink-0'
              : 'w-full overflow-visible'
          }`}
          style={viewMode === 'list' ? { maxHeight: 'calc(100vh - 240px)' } : undefined}
        >
          <div
            className={
              viewMode === 'list'
                ? 'flex flex-col gap-3 pb-2 lg:w-[22rem]'
                : 'flex flex-col gap-3 pb-2 w-full'
            }
          >
          {/* ── Bulk system-info toggle — collapses / expands the System grid
                on every visible card. State persists per-card so individual
                tweaks aren't clobbered unless the user clicks one of these. */}
          {filtered.length > 0 && (() => {
            const collapsedCount = filtered.filter((s: any) => systemCollapsed[s.id]).length;
            const allCollapsed = collapsedCount === filtered.length;
            const allExpanded = collapsedCount === 0;
            const expandAll = () =>
              setSystemCollapsed((p) => {
                const next = { ...p };
                filtered.forEach((s: any) => { next[s.id] = false; });
                return next;
              });
            const collapseAll = () =>
              setSystemCollapsed((p) => {
                const next = { ...p };
                filtered.forEach((s: any) => { next[s.id] = true; });
                return next;
              });
            return (
              <div className="flex items-center justify-between gap-2 px-1 py-1.5 flex-wrap">
                <span className="text-[10px] text-zinc-500 uppercase tracking-wider">
                  {filtered.length} server{filtered.length === 1 ? '' : 's'}
                </span>
                <div className="flex items-center gap-2">
                  {/* Expand / Collapse all */}
                  <div className="inline-flex items-center rounded-full bg-stone-100 border border-zinc-200 p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={expandAll}
                      disabled={allExpanded}
                      aria-pressed={allExpanded}
                      title="Expand all system info"
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-full transition-colors ${
                        allExpanded
                          ? 'bg-white text-zinc-900 shadow-sm'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      <ChevronDown className="w-3 h-3" strokeWidth={2} />
                      Expand
                    </button>
                    <button
                      type="button"
                      onClick={collapseAll}
                      disabled={allCollapsed}
                      aria-pressed={allCollapsed}
                      title="Collapse all system info"
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-full transition-colors ${
                        allCollapsed
                          ? 'bg-white text-zinc-900 shadow-sm'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      <ChevronUp className="w-3 h-3" strokeWidth={2} />
                      Collapse
                    </button>
                  </div>
                  {/* List / Grid view toggle */}
                  <div className="inline-flex items-center rounded-full bg-stone-100 border border-zinc-200 p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setViewMode('list')}
                      aria-pressed={viewMode === 'list'}
                      title="List view"
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-full transition-colors ${
                        viewMode === 'list'
                          ? 'bg-white text-zinc-900 shadow-sm'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      <ListIcon className="w-3 h-3" strokeWidth={2} />
                      List
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      aria-pressed={viewMode === 'grid'}
                      title="Grid view"
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-full transition-colors ${
                        viewMode === 'grid'
                          ? 'bg-white text-zinc-900 shadow-sm'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      <LayoutGrid className="w-3 h-3" strokeWidth={2} />
                      Grid
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
          {/* Cards container — single column in list mode, responsive grid in grid mode */}
          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3'
                : 'flex flex-col gap-3'
            }
          >
          {filtered.map((server: any) => {
            const online = server.status === 'online';
            const isTesting = testing[server.id];
            const testRes = testResults[server.id];
            const testErr = testErrors[server.id];
            const h = metrics[server.id];
            const last = h && h.length > 0 ? h[h.length - 1] : null;
            const cpu = last?.cpu ?? null;
            const memPct = last?.memory?.percent ?? null;
            const diskPct = last?.disk?.percent
              ? parseInt(String(last.disk.percent).replace('%', '')) || 0
              : null;
            const isFocused = focusedId === server.id;

            const stateLabel =
              server.tags && server.tags.length > 0
                ? server.tags[0]
                : online
                  ? 'Running'
                  : 'Stopped';
            const cpuPct = cpu ?? 0;

            const sysInfo = systemInfoCache[server.id];
            const totalGB = sysInfo?.memory?.totalMB ? (sysInfo.memory.totalMB / 1024).toFixed(0) : null;
            const cores = sysInfo?.cpu?.coresPhysical ?? sysInfo?.cpu?.cores ?? null;
            const usedMemGB = last?.memory?.used ? (last.memory.used / 1024).toFixed(1) : null;
            // Metric color is a pure "active" indicator now: orange when this card is the
            // focused (selected) one, gray otherwise. Keep the danger override at >90% so
            // critical load still draws attention even on unselected cards.
            const critical = cpuPct > 90;
            const metricTone: 'orange' | 'gray' | 'red' = critical
              ? 'red'
              : isFocused
                ? 'orange'
                : 'gray';

            return (
              <div
                key={server.id}
                onClick={() => {
                  // Switching servers resets the inline terminal / IDE so the
                  // right column reverts to the detail view for the new card.
                  if (focusedId !== server.id) {
                    setShowTerminal(false);
                    setShowCode(false);
                  }
                  setFocusedId(server.id);
                  // From grid view, a click means "show me details" — hop back
                  // to list mode so the right detail panel is visible.
                  if (viewMode === 'grid') setViewMode('list');
                }}
                className={`relative bg-white rounded-2xl border cursor-pointer transition-all ${
                  isFocused
                    ? 'border-orange-400 ring-2 ring-orange-100 shadow-[0_8px_24px_rgba(255,140,66,0.12)]'
                    : 'border-zinc-200 hover:border-zinc-300 shadow-[0_2px_8px_rgba(0,0,0,0.04)] hover:shadow-[0_8px_20px_rgba(0,0,0,0.06)]'
                }`}
              >
                {/* Decorative gradient corner — kept inside its own clipped layer so
                    the card itself can stay `overflow-visible` (otherwise InfoPair
                    tooltips that escape the card boundary get cut off). */}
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
                        <CopyButton value={server.host} title="Copy IP" size="xs" />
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

                {/* ── Hero CPU stat — the "grandeur" centerpiece ── */}
                <div className="relative px-4 pb-3">
                  <p className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1">
                    CPU load
                  </p>
                  <div className="flex items-baseline gap-2">
                    <span
                      className={`text-4xl font-black tabular-nums leading-none tracking-tight ${
                        metricTone === 'red'
                          ? 'text-red-600'
                          : metricTone === 'orange'
                            ? 'text-orange-600'
                            : 'text-zinc-400'
                      }`}
                    >
                      {online && cpu !== null ? cpuPct.toFixed(0) : '—'}
                    </span>
                    <span className={`text-base font-semibold ${metricTone === 'gray' ? 'text-zinc-400' : 'text-zinc-500'}`}>%</span>
                    <span className="ml-auto text-[10px] text-zinc-400 uppercase tracking-wider">
                      {online && cpu !== null
                        ? metricTone === 'red'
                          ? 'critical'
                          : isFocused
                            ? 'active'
                            : 'idle'
                        : 'no data'}
                    </span>
                  </div>
                  {/* Wide horizontal CPU bar */}
                  <div className="mt-2 h-1.5 bg-zinc-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        metricTone === 'red'
                          ? 'bg-red-500'
                          : metricTone === 'orange'
                            ? 'bg-orange-500'
                            : 'bg-zinc-300'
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
                        : last
                          ? `${(memPct ?? 0).toFixed(0)}%`
                          : '—'
                    }
                    pct={memPct ?? 0}
                    color={metricTone}
                  />
                  <MetricRow
                    label="Disk"
                    value={last?.disk?.percent ? String(last.disk.percent) : '—'}
                    pct={diskPct ?? 0}
                    color={metricTone}
                  />
                </div>

                {/* ── System parameters — 2-col grid, label/value pairs ──
                    Collapsible per-card. Data still fetches in the background;
                    toggling only hides the grid for a denser card. */}
                <div className="relative px-4 pb-3">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSystem(server.id);
                    }}
                    aria-expanded={!systemCollapsed[server.id]}
                    aria-label={systemCollapsed[server.id] ? 'Show system info' : 'Hide system info'}
                    className="w-full mb-2 flex items-center justify-between text-[10px] text-zinc-500 uppercase tracking-wider hover:text-zinc-900 transition-colors group"
                  >
                    <span>System</span>
                    <span className="flex items-center gap-1 text-[9px] text-zinc-400 group-hover:text-zinc-700 normal-case tracking-normal">
                      {systemCollapsed[server.id] ? 'Show' : 'Hide'}
                      {systemCollapsed[server.id] ? (
                        <ChevronDown className="w-3 h-3" strokeWidth={2} />
                      ) : (
                        <ChevronUp className="w-3 h-3" strokeWidth={2} />
                      )}
                    </span>
                  </button>
                  {!systemCollapsed[server.id] && (
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                      <InfoPair
                        label="OS"
                        value={sysInfo?.os ? capitalizeOs(sysInfo.os) : '—'}
                      />
                      <InfoPair
                        label="Distro"
                        value={
                          sysInfo?.distro
                            ? sysInfo.distro
                            : sysInfo?.kernel
                              ? shortKernel(sysInfo.kernel)
                              : '—'
                        }
                      />
                      <InfoPair
                        label="CPU"
                        value={
                          sysInfo?.cpu?.model
                            ? shortCpuModel(sysInfo.cpu.model)
                            : '—'
                        }
                      />
                      <InfoPair
                        label="Speed"
                        value={sysInfo?.cpu?.speed || '—'}
                      />
                      <InfoPair
                        label="Cores"
                        value={
                          cores
                            ? `${cores}${sysInfo?.cpu?.cores && sysInfo.cpu.cores !== cores ? ` · ${sysInfo.cpu.cores}T` : ''}`
                            : '—'
                        }
                      />
                      <InfoPair
                        label="RAM"
                        value={totalGB ? `${totalGB} GB` : '—'}
                      />
                      <InfoPair
                        label="Disk"
                        value={sysInfo?.disk?.total ? normalizeDiskShort(sysInfo.disk.total) : '—'}
                      />
                      <InfoPair
                        label="Uptime"
                        value={sysInfo?.uptime ? shortUptime(sysInfo.uptime) : '—'}
                      />
                      <InfoPair label="State" value={stateLabel} capitalize />
                      <InfoPair label="Auth" value={server.auth_type === 'key' ? 'SSH Key' : 'Password'} />
                    </div>
                  )}
                </div>

                {/* ── Action row ── */}
                <div
                  className="relative border-t border-zinc-100 grid grid-cols-5 divide-x divide-zinc-100"
                  onClick={(e) => e.stopPropagation()}
                >
                  <ActionCell
                    icon={
                      isTesting ? (
                        <Loader className="w-3.5 h-3.5 animate-spin" />
                      ) : testRes === true ? (
                        <CheckCircle className="w-3.5 h-3.5 text-emerald-600" strokeWidth={2} />
                      ) : testRes === false ? (
                        <XCircle className="w-3.5 h-3.5 text-red-600" strokeWidth={2} />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.8} />
                      )
                    }
                    label="Test"
                    onClick={() => test(server.id)}
                    disabled={isTesting}
                  />
                  <ActionCell
                    icon={<Terminal className="w-3.5 h-3.5" strokeWidth={1.8} />}
                    label="SSH"
                    onClick={() => openInlineTerminal(server.id)}
                  />
                  <ActionCell
                    icon={<Code2 className="w-3.5 h-3.5" strokeWidth={1.8} />}
                    label="IDE"
                    onClick={() => openInlineCode(server.id)}
                  />
                  <ActionCell
                    icon={<Pencil className="w-3.5 h-3.5" strokeWidth={1.8} />}
                    label="Edit"
                    onClick={() => openEdit(server)}
                  />
                  <ActionCell
                    icon={<Trash2 className="w-3.5 h-3.5" strokeWidth={1.8} />}
                    label="Del"
                    onClick={() => del(server.id)}
                    danger
                  />
                </div>

                {testErr && (
                  <div className="mx-3 mb-3 rounded-lg bg-red-50 border border-red-200 px-2.5 py-1.5 flex items-start gap-1.5 text-[10px] text-red-700">
                    <XCircle className="w-3 h-3 mt-0.5 flex-shrink-0" strokeWidth={1.8} />
                    <p className="flex-1 break-all">{testErr}</p>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setTestErrors((p) => ({ ...p, [server.id]: null }));
                      }}
                      className="text-red-500 hover:text-red-700"
                    >
                      ✕
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          </div>
          </div>
        </div>

        {/* Right — detail panel for the focused server.
            When the terminal is mounted we drop `overflow-y-auto` and the maxHeight cap
            because xterm's FitAddon + a scrollable parent create a ResizeObserver
            feedback loop that hangs the page. The terminal owns its own height.
            In grid view the detail panel is hidden — clicking a card hops back to
            list view (see the card onClick below). */}
        {viewMode === 'list' && (
        <div
          className={`flex-1 w-full lg:sticky lg:top-24 scrollbar-hide ${
            focusedId && (showTerminal || showCode) ? 'overflow-hidden' : 'overflow-y-auto'
          }`}
          style={
            focusedId && (showTerminal || showCode)
              ? { height: 'calc(100vh - 240px)' }
              : { maxHeight: 'calc(100vh - 240px)' }
          }
        >
          {addingNew ? (
            <AddServerPanel
              form={form}
              setForm={setForm}
              saving={saving}
              editingId={editingId}
              onSave={async () => {
                const id = await save();
                if (id) {
                  onInlineCreated(id);
                } else if (editingId) {
                  // Successful edit — close the panel and keep the row focused.
                  setAddingNew(false);
                  setFocusedId(editingId);
                  setEditingId(null);
                }
              }}
              onCancel={() => {
                setAddingNew(false);
                setEditingId(null);
              }}
            />
          ) : focusedId && showTerminal ? (
            <InlineTerminal
              server={servers.find((s: any) => s.id === focusedId)}
              onClose={() => setShowTerminal(false)}
            />
          ) : focusedId && showCode ? (
            <InlineCodeWorkspace
              server={servers.find((s: any) => s.id === focusedId)}
              onClose={() => setShowCode(false)}
            />
          ) : focusedId ? (
            <ServerDetailPanel
              server={servers.find((s: any) => s.id === focusedId)}
              systemInfo={systemInfoCache[focusedId] || null}
              history={metrics[focusedId] || []}
              onClose={() => { setFocusedId(''); setShowTerminal(false); setShowCode(false); }}
              onEdit={() => openEdit(servers.find((s: any) => s.id === focusedId))}
              onDelete={() => del(focusedId)}
              onTest={() => test(focusedId)}
              onOpenTerminal={() => setShowTerminal(true)}
              onOpenCode={() => setShowCode(true)}
              testing={testing[focusedId]}
              testRes={testResults[focusedId]}
            />
          ) : (
            <button
              type="button"
              onClick={openAdd}
              className="group w-full bg-white rounded-2xl border border-dashed border-zinc-200 hover:border-orange-300 hover:bg-orange-50/30 p-10 text-center transition-colors"
            >
              <div className="w-12 h-12 mx-auto rounded-2xl bg-stone-100 group-hover:bg-orange-100 flex items-center justify-center mb-3 transition-colors">
                <Sparkles className="w-5 h-5 text-zinc-400 group-hover:text-orange-500" strokeWidth={1.8} />
              </div>
              <p className="text-sm text-zinc-700 font-medium">Pick a server to inspect</p>
              <p className="text-xs text-zinc-500 mt-1">
                Click any card on the left, or
                <span className="text-orange-600 font-medium"> add a new one </span>
                to get started.
              </p>
            </button>
          )}
        </div>
        )}
        </div>
      )}

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-lg">
            <div className="flex items-center justify-between p-6 border-b border-zinc-200">
              <h2 className="text-2xl font-semibold heading-italic text-zinc-900">
                {editingId ? 'Edit Server' : 'Add Server'}
              </h2>
              <button
                onClick={() => setShowModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Name *</label>
                  <input
                    className={inputClass}
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="My Server"
                  />
                </div>
                <div>
                  <label className={labelClass}>Host *</label>
                  <input
                    className={`${inputClass} font-mono`}
                    value={form.host}
                    onChange={(e) => setForm((p) => ({ ...p, host: e.target.value }))}
                    placeholder="192.168.1.1"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Port</label>
                  <input
                    className={inputClass}
                    value={form.port}
                    onChange={(e) => setForm((p) => ({ ...p, port: e.target.value }))}
                    placeholder="22"
                  />
                </div>
                <div>
                  <label className={labelClass}>Username *</label>
                  <input
                    className={inputClass}
                    value={form.username}
                    onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))}
                    placeholder="root"
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>Auth Type</label>
                <select
                  className={inputClass}
                  value={form.auth_type}
                  onChange={(e) => setForm((p) => ({ ...p, auth_type: e.target.value as 'password' | 'key' }))}
                >
                  <option value="password">Password</option>
                  <option value="key">Private Key</option>
                </select>
              </div>
              {form.auth_type === 'password' ? (
                <div>
                  <label className={labelClass}>Password</label>
                  <input
                    type="password"
                    className={inputClass}
                    value={form.password}
                    onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                  />
                </div>
              ) : (
                <div>
                  <label className={labelClass}>Private Key (PEM)</label>
                  <textarea
                    className={`${inputClass} font-mono text-xs resize-none rounded-2xl`}
                    rows={5}
                    value={form.private_key}
                    onChange={(e) => setForm((p) => ({ ...p, private_key: e.target.value }))}
                    placeholder="-----BEGIN RSA PRIVATE KEY-----&#10;..."
                  />
                </div>
              )}
              <div>
                <label className={labelClass}>Tags (comma separated)</label>
                <input
                  className={inputClass}
                  value={form.tags}
                  onChange={(e) => setForm((p) => ({ ...p, tags: e.target.value }))}
                  placeholder="production, web, us-east"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 p-6 border-t border-zinc-200">
              <button
                onClick={() => setShowModal(false)}
                className="px-5 py-2.5 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-700 hover:text-zinc-900 text-sm transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={save}
                disabled={saving || !form.name || !form.host || !form.username}
                className="px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors"
              >
                {saving ? 'Saving…' : editingId ? 'Update Server' : 'Add Server'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────── Right-side detail panel ─────────── */

function ServerDetailPanel({
  server,
  systemInfo,
  history,
  onClose,
  onEdit,
  onDelete,
  onTest,
  onOpenTerminal,
  onOpenCode,
  testing,
  testRes,
}: {
  server: any;
  systemInfo: any;
  history: MetricPoint[];
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onTest: () => void;
  onOpenTerminal: () => void;
  onOpenCode: () => void;
  testing?: boolean;
  testRes?: boolean | null;
}) {
  if (!server) return null;
  const latest = history.length > 0 ? history[history.length - 1] : null;
  const online = server.status === 'online';
  const totalMB = systemInfo?.memory?.totalMB ?? latest?.memory?.total ?? 0;
  const usedMB = latest?.memory?.used ?? 0;
  const memPct = latest?.memory?.percent ?? 0;
  const diskPct = latest?.disk?.percent
    ? parseInt(String(latest.disk.percent).replace('%', '')) || 0
    : 0;
  const cpu = latest?.cpu ?? 0;
  const cores = systemInfo?.cpu?.cores ?? 0;
  const coresPhysical = systemInfo?.cpu?.coresPhysical ?? cores;

  return (
    <div className="space-y-3">
      {/* ── Header card ── */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-[0_2px_16px_rgba(0,0,0,0.04)] p-4">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                online ? 'bg-zinc-900 text-white' : 'bg-stone-100 text-zinc-500'
              }`}
            >
              <Server className="w-4 h-4" strokeWidth={2} />
            </div>
            <div className="min-w-0">
              <p className="text-base font-semibold text-zinc-900 truncate">{server.name}</p>
              <div className="flex items-center gap-1 min-w-0">
                <p className="text-[11px] text-zinc-500 font-mono truncate">
                  {server.username}@{server.host}:{server.port}
                </p>
                <CopyButton value={server.host} title="Copy IP" size="xs" />
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] ${
                online ? 'bg-emerald-50 text-emerald-700' : 'bg-stone-100 text-zinc-500'
              }`}
            >
              <span className={`w-1 h-1 rounded-full ${online ? 'bg-emerald-500' : 'bg-zinc-400'}`} />
              {online ? 'Online' : 'Offline'}
            </span>
            <button
              onClick={onClose}
              className="w-6 h-6 rounded-full hover:bg-stone-100 text-zinc-400 hover:text-zinc-900 flex items-center justify-center"
              title="Close"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Tags */}
        {server.tags?.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-3">
            {server.tags.map((t: string) => (
              <span
                key={t}
                className="px-2 py-0.5 rounded-full bg-stone-100 text-zinc-600 text-[10px] uppercase tracking-wider"
              >
                {t}
              </span>
            ))}
          </div>
        )}

        {/* Action chips */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            onClick={onTest}
            disabled={testing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-stone-50 hover:bg-stone-100 text-zinc-700 text-xs transition-colors disabled:opacity-50"
          >
            {testing ? (
              <Loader className="w-3 h-3 animate-spin" />
            ) : testRes === true ? (
              <CheckCircle className="w-3 h-3 text-emerald-600" strokeWidth={2} />
            ) : testRes === false ? (
              <XCircle className="w-3 h-3 text-red-600" strokeWidth={2} />
            ) : (
              <RefreshCw className="w-3 h-3" strokeWidth={1.8} />
            )}
            Test
          </button>
          <button
            onClick={onOpenTerminal}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zinc-900 hover:bg-zinc-800 text-white text-xs transition-colors"
          >
            <Terminal className="w-3 h-3" strokeWidth={2} />
            SSH
          </button>
          <button
            onClick={onOpenCode}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-violet-600 hover:bg-violet-500 text-white text-xs transition-colors"
          >
            <Code2 className="w-3 h-3" strokeWidth={2} />
            Open IDE
          </button>
          <button
            onClick={onEdit}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-stone-50 hover:bg-stone-100 text-zinc-700 text-xs transition-colors"
          >
            <Pencil className="w-3 h-3" strokeWidth={1.8} />
            Edit
          </button>
          <button
            onClick={onDelete}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-stone-50 hover:bg-red-50 text-zinc-700 hover:text-red-600 text-xs transition-colors"
          >
            <Trash2 className="w-3 h-3" strokeWidth={1.8} />
            Delete
          </button>
        </div>
      </div>

      {/* ── Three live metric tiles ── */}
      <div className="grid grid-cols-3 gap-2">
        <MetricTile
          icon={<Cpu className="w-3 h-3" strokeWidth={2} />}
          label="CPU"
          value={latest ? `${cpu.toFixed(0)}%` : '—'}
          percent={cpu}
          color="orange"
        />
        <MetricTile
          icon={<MemoryStick className="w-3 h-3" strokeWidth={2} />}
          label="Memory"
          value={
            latest && totalMB > 0
              ? `${(usedMB / 1024).toFixed(1)}/${(totalMB / 1024).toFixed(0)}G`
              : '—'
          }
          percent={memPct}
          color="emerald"
        />
        <MetricTile
          icon={<HardDrive className="w-3 h-3" strokeWidth={2} />}
          label="Disk"
          value={latest?.disk?.percent || '—'}
          percent={diskPct}
          color="blue"
        />
      </div>

      {/* ── Mini live charts (CPU & Memory) ── */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-[0_2px_16px_rgba(0,0,0,0.04)] p-4">
        <div className="flex items-center justify-between mb-2">
          <p className="text-[10px] uppercase tracking-wider text-zinc-500">Live</p>
          <p className="text-[10px] text-zinc-400">last {Math.min(history.length, 30)} samples</p>
        </div>
        <MiniChart series={history.map((p) => p.cpu)} color="#FF8C42" label="CPU %" max={100} />
        <div className="h-2" />
        <MiniChart
          series={history.map((p) => p.memory?.percent ?? 0)}
          color="#10B981"
          label="Memory %"
          max={100}
        />
      </div>

      {/* ── System info ── */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-[0_2px_16px_rgba(0,0,0,0.04)] p-4">
        <p className="text-[10px] uppercase tracking-wider text-zinc-500 mb-3">System</p>
        {systemInfo ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
            <Pair
              icon={<Globe className="w-3 h-3" />}
              label="IP"
              value={
                <span className="inline-flex items-center gap-1 min-w-0">
                  <span className="truncate">{systemInfo.ip || server.host}</span>
                  <CopyButton value={systemInfo.ip || server.host} title="Copy IP" size="xs" />
                </span>
              }
            />
            <Pair icon={<Wifi className="w-3 h-3" />} label="OS" value={capitalize(systemInfo.os)} />
            <Pair
              icon={<Cpu className="w-3 h-3" />}
              label="CPU"
              value={
                systemInfo.cpu?.model
                  ? `${coresPhysical}c · ${systemInfo.cpu.speed || ''}`
                  : '—'
              }
            />
            <Pair
              icon={<MemoryStick className="w-3 h-3" />}
              label="Memory"
              value={totalMB > 0 ? `${(totalMB / 1024).toFixed(1)} GB` : '—'}
            />
            <Pair
              icon={<HardDrive className="w-3 h-3" />}
              label="Disk"
              value={normalizeDisk(systemInfo.disk?.total)}
            />
            <Pair
              icon={<Clock className="w-3 h-3" />}
              label="Uptime"
              value={systemInfo.uptime || '—'}
            />
            <Pair
              icon={<Activity className="w-3 h-3" />}
              label="Kernel"
              value={systemInfo.kernel || '—'}
              colSpan
            />
          </div>
        ) : (
          <div className="text-xs text-zinc-400 flex items-center gap-2">
            <Loader className="w-3 h-3 animate-spin" /> Loading system info…
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Hero card pieces ─── */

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
          // Toggle persistent display on click (useful on touch devices)
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <span
          className={`text-zinc-900 font-medium truncate block ${
            cap ? 'capitalize' : ''
          }`}
        >
          {value}
        </span>
        {/* Full-value tooltip — shows on hover, or toggled by click */}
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

function shortKernel(k: string): string {
  // "6.8.0-110-generic" → "6.8.0"
  const m = k.match(/^([\d.]+)/);
  return m ? m[1] : k;
}

function shortCpuModel(model: string): string {
  // Try to shorten "Intel(R) Xeon(R) CPU E5-2690 v2 @ 3.00GHz" → "Xeon E5-2690"
  // Or "Apple M1" → "Apple M1"
  // Strip (R)/(TM), CPU, frequency tail
  const cleaned = model
    .replace(/\(R\)|\(TM\)|\(C\)/g, '')
    .replace(/\s+CPU\s+/i, ' ')
    .replace(/\s*@\s*[\d.]+\s*[GM]Hz\s*$/i, '')
    .trim();
  // Take the chunk after a brand if it's still long
  if (cleaned.length <= 22) return cleaned;
  // E.g., "Intel Xeon E5-2690 v2" → "Xeon E5-2690"
  const parts = cleaned.split(/\s+/);
  return parts.slice(0, Math.min(3, parts.length)).join(' ');
}

function normalizeDiskShort(t: string): string {
  // "57G" → "57 GB", "228Gi" → "228 GB", "1.2T" → "1.2 TB"
  return t.replace(/Gi$/, ' GB').replace(/G$/, ' GB').replace(/Ti$/, ' TB').replace(/T$/, ' TB');
}

function shortUptime(u: string): string {
  // "1 week, 4 days, 6 hours, 43 minutes" → "1w 4d"
  const parts: string[] = [];
  const w = u.match(/(\d+)\s+week/);
  const d = u.match(/(\d+)\s+day/);
  const h = u.match(/(\d+)\s+hour/);
  const m = u.match(/(\d+)\s+min/);
  if (w) parts.push(`${w[1]}w`);
  if (d) parts.push(`${d[1]}d`);
  if (!w && h) parts.push(`${h[1]}h`);
  if (!w && !d && m) parts.push(`${m[1]}m`);
  return parts.join(' ') || u.split(',')[0];
}

function MetricRow({
  label,
  value,
  pct,
  color,
}: {
  label: string;
  value: string;
  pct: number;
  color: 'orange' | 'emerald' | 'blue' | 'gray' | 'red';
}) {
  const tint = {
    orange: 'bg-orange-500',
    emerald: 'bg-emerald-500',
    blue: 'bg-blue-500',
    gray: 'bg-zinc-300',
    red: 'bg-red-500',
  }[color];
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-1">
        <p className="text-[10px] text-zinc-500 uppercase tracking-wider">{label}</p>
        <p className="text-xs font-semibold text-zinc-900 tabular-nums">{value}</p>
      </div>
      <div className="mt-1 h-1 bg-zinc-100 rounded-full overflow-hidden">
        <div
          className={`h-full ${tint} rounded-full transition-all duration-500`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

function ActionCell({
  icon,
  label,
  onClick,
  href,
  disabled,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
  danger?: boolean;
}) {
  const cls = `px-2 py-2.5 flex items-center justify-center gap-1.5 text-[11px] transition-colors ${
    disabled
      ? 'opacity-50 cursor-not-allowed text-zinc-500'
      : danger
        ? 'text-zinc-600 hover:bg-red-50 hover:text-red-600'
        : 'text-zinc-600 hover:bg-stone-50 hover:text-zinc-900'
  }`;
  if (href) {
    return (
      <Link href={href} target="_blank" className={cls}>
        <span className="flex-shrink-0">{icon}</span>
        <span>{label}</span>
      </Link>
    );
  }
  return (
    <button onClick={onClick} disabled={disabled} className={cls}>
      <span className="flex-shrink-0">{icon}</span>
      <span>{label}</span>
    </button>
  );
}

/* ─── Old card bottom-row pieces (still used elsewhere) ─── */

function BottomCell({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: React.ReactNode;
  onClick?: () => void;
}) {
  return (
    <button
      onClick={(e) => {
        if (onClick) {
          e.stopPropagation();
          onClick();
        }
      }}
      className={`px-1.5 py-2 flex items-center justify-center gap-1 text-[10px] text-zinc-700 transition-colors ${
        onClick ? 'hover:bg-stone-50' : 'cursor-default'
      }`}
    >
      <span className="flex-shrink-0">{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  );
}

// Half-filled circle icon (like the "Partialy" indicator in the reference)
function SemiCircle({ filled = true, color = '#3B82F6' }: { filled?: boolean; color?: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" className="flex-shrink-0">
      <circle cx="7" cy="7" r="6" fill="none" stroke={color} strokeWidth="1.5" />
      {filled && <path d="M7 1 A 6 6 0 0 1 7 13 Z" fill={color} />}
    </svg>
  );
}

// Three-bar status indicator (like the "In Fleet" bars in the reference)
function BarsGlyph({ active }: { active: boolean }) {
  const color = active ? '#10B981' : '#D4D4D8';
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" className="flex-shrink-0">
      <rect x="2"  y="9" width="2.5" height="3"   rx="1" fill={color} opacity="0.6" />
      <rect x="5.5" y="6" width="2.5" height="6"  rx="1" fill={color} opacity="0.8" />
      <rect x="9"  y="3" width="2.5" height="9"   rx="1" fill={color} />
    </svg>
  );
}

// Horizontal battery-style indicator with fill proportional to pct
function BatteryGlyph({ pct, online }: { pct: number; online: boolean }) {
  const clamped = Math.max(0, Math.min(100, pct));
  const fill = !online
    ? '#D4D4D8'
    : clamped > 80
      ? '#EF4444'
      : clamped > 50
        ? '#F59E0B'
        : '#10B981';
  return (
    <svg width="20" height="12" viewBox="0 0 20 12" className="flex-shrink-0">
      <rect x="0" y="1" width="17" height="10" rx="2" fill="none" stroke="#A1A1AA" strokeWidth="1" />
      <rect x="17.5" y="3.5" width="2" height="5" rx="0.5" fill="#A1A1AA" />
      <rect
        x="1.5"
        y="2.5"
        width={(15 * clamped) / 100}
        height="7"
        rx="0.8"
        fill={fill}
      />
    </svg>
  );
}

function capitalizeOs(s?: string): string {
  if (!s) return '';
  if (s === 'darwin') return 'macOS';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function InlineMetric({
  label,
  pct,
  color,
}: {
  label: string;
  pct: number | null;
  color: 'orange' | 'emerald' | 'blue';
}) {
  if (pct === null) {
    return (
      <div className="px-2 py-0.5 rounded-md bg-stone-50 text-zinc-400 text-[10px] tabular-nums">
        {label} —
      </div>
    );
  }
  const tint = {
    orange: { text: 'text-orange-700', bg: 'bg-orange-50' },
    emerald: { text: 'text-emerald-700', bg: 'bg-emerald-50' },
    blue: { text: 'text-blue-700', bg: 'bg-blue-50' },
  }[color];
  return (
    <div
      className={`px-2 py-0.5 rounded-md ${tint.bg} ${tint.text} text-[10px] tabular-nums font-medium`}
      title={`${label} ${pct.toFixed(1)}%`}
    >
      <span className="opacity-70 mr-1">{label}</span>
      {pct.toFixed(0)}%
    </div>
  );
}

function MiniBar({
  label,
  pct,
  color,
}: {
  label: string;
  pct: number;
  color: 'orange' | 'emerald' | 'blue';
}) {
  const tint = { orange: 'bg-orange-500', emerald: 'bg-emerald-500', blue: 'bg-blue-500' }[color];
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-zinc-400 uppercase tracking-wider font-medium w-7">{label}</span>
      <div className="flex-1 h-1 bg-zinc-100 rounded-full overflow-hidden">
        <div
          className={`h-full ${tint} rounded-full transition-all duration-500`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="tabular-nums text-zinc-700 font-medium w-7 text-right">
        {clamped.toFixed(0)}%
      </span>
    </div>
  );
}

function MetricTile({
  icon,
  label,
  value,
  percent,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  percent: number;
  color: 'orange' | 'emerald' | 'blue';
}) {
  const tint = {
    orange: { bar: 'bg-orange-500', text: 'text-orange-600', bg: 'bg-orange-50' },
    emerald: { bar: 'bg-emerald-500', text: 'text-emerald-700', bg: 'bg-emerald-50' },
    blue: { bar: 'bg-blue-500', text: 'text-blue-700', bg: 'bg-blue-50' },
  }[color];
  const pct = Math.max(0, Math.min(100, percent || 0));
  return (
    <div className="bg-white rounded-xl border border-zinc-200 p-3 shadow-[0_2px_8px_rgba(0,0,0,0.02)]">
      <div className="flex items-center justify-between mb-2">
        <span className={`w-5 h-5 rounded-md ${tint.bg} ${tint.text} flex items-center justify-center`}>
          {icon}
        </span>
        <span className="text-[10px] uppercase tracking-wider text-zinc-400">{label}</span>
      </div>
      <p className="text-base font-semibold text-zinc-900 tabular-nums leading-none">{value}</p>
      <div className="mt-2 h-1 bg-zinc-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${tint.bar} transition-all duration-500`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function MiniChart({
  series,
  color,
  label,
  max,
}: {
  series: number[];
  color: string;
  label: string;
  max: number;
}) {
  if (series.length < 2) {
    return (
      <div>
        <p className="text-[10px] text-zinc-500 mb-1">{label}</p>
        <div className="h-10 flex items-center justify-center text-[10px] text-zinc-400">
          waiting for samples…
        </div>
      </div>
    );
  }
  const W = 280;
  const H = 36;
  const step = W / (series.length - 1);
  const points = series.map((v, i) => `${i * step},${H - (v / max) * (H - 4) - 2}`).join(' ');
  const area = `0,${H} ${points} ${W},${H}`;
  const latest = series[series.length - 1];
  return (
    <div>
      <div className="flex items-center justify-between text-[10px] mb-0.5">
        <span className="text-zinc-500">{label}</span>
        <span className="font-mono tabular-nums text-zinc-700">{latest.toFixed(1)}%</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" preserveAspectRatio="none" style={{ height: H }}>
        <defs>
          <linearGradient id={`mc-${color.replace('#', '')}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.35" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points={area} fill={`url(#mc-${color.replace('#', '')})`} />
        <polyline
          points={points}
          fill="none"
          stroke={color}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

function Pair({
  icon,
  label,
  value,
  colSpan,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  colSpan?: boolean;
}) {
  return (
    <div className={colSpan ? 'col-span-2' : ''}>
      <p className="text-[10px] text-zinc-400 uppercase tracking-wider flex items-center gap-1">
        {icon}
        {label}
      </p>
      <p className="text-zinc-900 font-medium mt-0.5 truncate">{value}</p>
    </div>
  );
}

/**
 * Inline copy-to-clipboard button.
 *
 * - Stops propagation so it won't trigger a parent card's onClick (focus/select).
 * - Uses the async Clipboard API when available, falling back to a hidden textarea
 *   + execCommand('copy') for insecure contexts (e.g. plain http on a LAN IP).
 * - Shows a quick check-mark for ~1.2s after a successful copy.
 */
function CopyButton({
  value,
  title = 'Copy',
  size = 'sm',
}: {
  value: string;
  title?: string;
  size?: 'xs' | 'sm';
}) {
  const [copied, setCopied] = useState(false);
  const dims = size === 'xs' ? 'w-4 h-4' : 'w-5 h-5';
  const icon = size === 'xs' ? 'w-2.5 h-2.5' : 'w-3 h-3';

  const doCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const text = value ?? '';
    if (!text) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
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
      // swallow — clipboard denied
    }
  };

  return (
    <button
      type="button"
      onClick={doCopy}
      title={copied ? 'Copied!' : title}
      aria-label={copied ? 'Copied' : title}
      className={`inline-flex items-center justify-center rounded-md flex-shrink-0 transition-colors ${dims} ${
        copied
          ? 'text-emerald-600 bg-emerald-50'
          : 'text-zinc-400 hover:text-zinc-900 hover:bg-stone-100'
      }`}
    >
      {copied ? (
        <Check className={icon} strokeWidth={2.5} />
      ) : (
        <Copy className={icon} strokeWidth={1.8} />
      )}
    </button>
  );
}

function capitalize(s?: string): string {
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function normalizeDisk(t?: string): string {
  if (!t) return '—';
  return t.replace(/Gi$/, ' GB').replace(/G$/, ' GB').replace(/Ti$/, ' TB').replace(/T$/, ' TB');
}

/* ─── Inline Terminal — renders the SSH terminal in the right detail panel ─── */

interface TermTab {
  id: string;
  label: string;
  connected: boolean;
}

function InlineTerminal({
  server,
  onClose,
}: {
  server: any;
  onClose: () => void;
}) {
  // Each tab is an independent SSH session with its own socket + xterm.
  // Tabs are kept mounted while inactive (display:none) so scrollback survives
  // switching. Sockets live in a ref-map so React state changes don't tear them down.
  const [tabs, setTabs] = useState<TermTab[]>(() => [
    { id: `t-${Date.now()}`, label: 'Session 1', connected: false },
  ]);
  const [activeId, setActiveId] = useState<string>(() => tabs[0].id);
  const socketsRef = useRef<Map<string, Socket>>(new Map());
  // Bumping a tab's key re-mounts its TerminalWidget — used by Reconnect.
  const [tabKeys, setTabKeys] = useState<Record<string, number>>(() => ({ [tabs[0].id]: 0 }));

  // Window-chrome state — mirrors a real macOS terminal:
  //  • minimized: hides the xterm body, keeps sockets alive so output buffers
  //  • maximized: pins the whole window to the viewport via a fixed overlay
  const [minimized, setMinimized] = useState(false);
  const [maximized, setMaximized] = useState(false);

  // Lazily create sockets for any tab that doesn't have one yet, and disconnect
  // sockets whose tab has been removed.
  useEffect(() => {
    if (!server?.id) return;
    const known = new Set(tabs.map((t) => t.id));
    // Spin up sockets for new tabs
    tabs.forEach((t) => {
      if (socketsRef.current.has(t.id)) return;
      const socket = io(`${getBackendUrl()}/terminal`, {
        transports: ['websocket', 'polling'],
        reconnection: true,
      });
      socketsRef.current.set(t.id, socket);
    });
    // Tear down sockets for removed tabs
    for (const [id, socket] of socketsRef.current.entries()) {
      if (!known.has(id)) {
        socket.disconnect();
        socketsRef.current.delete(id);
      }
    }
  }, [tabs, server?.id]);

  // Cleanup all sockets on unmount or server switch
  useEffect(() => {
    return () => {
      for (const socket of socketsRef.current.values()) socket.disconnect();
      socketsRef.current.clear();
    };
  }, [server?.id]);

  // Esc exits maximized fullscreen mode for parity with native window behaviour.
  useEffect(() => {
    if (!maximized) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMaximized(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [maximized]);

  const setTabConnected = (id: string, connected: boolean) =>
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, connected } : t)));

  const addTab = () => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nextIndex = tabs.length + 1;
    setTabs((prev) => [...prev, { id, label: `Session ${nextIndex}`, connected: false }]);
    setTabKeys((k) => ({ ...k, [id]: 0 }));
    setActiveId(id);
  };

  const closeTab = (id: string) => {
    // Disconnect the socket explicitly; the effect above will also catch it,
    // but doing it here avoids a one-render window where it's still streaming.
    const socket = socketsRef.current.get(id);
    if (socket) {
      socket.disconnect();
      socketsRef.current.delete(id);
    }
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== id);
      // If we closed the last tab, fall back to closing the whole terminal panel
      if (next.length === 0) {
        // Defer so React doesn't complain about a parent state update during render
        setTimeout(onClose, 0);
        return prev;
      }
      // If we closed the active tab, pick a sensible neighbour
      if (id === activeId) {
        const idx = prev.findIndex((t) => t.id === id);
        const neighbour = next[Math.min(idx, next.length - 1)];
        setActiveId(neighbour.id);
      }
      return next;
    });
  };

  const reconnect = () => {
    // Reconnect *the active tab*: drop its socket, build a fresh one, bump its key
    const id = activeId;
    const existing = socketsRef.current.get(id);
    existing?.disconnect();
    const socket = io(`${getBackendUrl()}/terminal`, {
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
    socketsRef.current.set(id, socket);
    setTabKeys((k) => ({ ...k, [id]: (k[id] ?? 0) + 1 }));
    setTabConnected(id, false);
  };

  const activeTab = tabs.find((t) => t.id === activeId);
  const connected = activeTab?.connected ?? false;

  if (!server) return null;

  // Window-chrome geometry — when maximized, escape the right-column flow and
  // pin to the viewport with a backdrop. Otherwise fill the column.
  const wrapperClass = maximized
    ? 'fixed inset-4 z-50 flex flex-col rounded-2xl border border-zinc-800 bg-[#0F0F0F] shadow-[0_20px_60px_rgba(0,0,0,0.4)] overflow-hidden'
    : 'flex flex-col rounded-2xl border border-zinc-800 bg-[#0F0F0F] shadow-[0_8px_24px_rgba(0,0,0,0.18)] overflow-hidden';
  const wrapperStyle: React.CSSProperties = maximized
    ? {}
    : { height: 'calc(100vh - 240px)' };

  return (
    <>
      {/* Backdrop when maximized — click to restore */}
      {maximized && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
          onClick={() => setMaximized(false)}
        />
      )}

      <div className={wrapperClass} style={wrapperStyle}>
        {/* ── Title bar — macOS-style traffic lights + centered title ── */}
        <div className="relative flex items-center px-3 py-2.5 border-b border-zinc-800/70 bg-gradient-to-b from-[#1A1A1A] to-[#0F0F0F] flex-shrink-0">
          {/* Traffic lights */}
          <div className="flex items-center gap-2 z-10">
            <button
              onClick={onClose}
              aria-label="Close terminal"
              title="Close"
              className="group w-3 h-3 rounded-full bg-[#FF5F57] hover:bg-[#FF5F57] flex items-center justify-center transition-transform hover:scale-110"
            >
              <X className="w-2 h-2 text-[#4D0000] opacity-0 group-hover:opacity-100" strokeWidth={3} />
            </button>
            <button
              onClick={() => setMinimized((v) => !v)}
              aria-label={minimized ? 'Restore terminal' : 'Minimize terminal'}
              title={minimized ? 'Restore' : 'Minimize'}
              className="group w-3 h-3 rounded-full bg-[#FEBC2E] hover:bg-[#FEBC2E] flex items-center justify-center transition-transform hover:scale-110"
            >
              <span className="w-1.5 h-px bg-[#5C4400] opacity-0 group-hover:opacity-100" />
            </button>
            <button
              onClick={() => setMaximized((v) => !v)}
              aria-label={maximized ? 'Restore terminal' : 'Maximize terminal'}
              title={maximized ? 'Restore' : 'Maximize'}
              className="group w-3 h-3 rounded-full bg-[#28C840] hover:bg-[#28C840] flex items-center justify-center transition-transform hover:scale-110"
            >
              <span className="w-1.5 h-1.5 border-l border-t border-[#0A4A0A] opacity-0 group-hover:opacity-100" />
            </button>
          </div>

          {/* Centered title */}
          <div className="absolute left-1/2 -translate-x-1/2 flex items-center gap-2 pointer-events-none">
            <span
              className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                connected ? 'bg-emerald-400' : 'bg-red-400'
              }`}
            />
            <span className="text-[11px] uppercase tracking-[0.18em] text-zinc-400 font-medium">
              MYACCESS // SSH
            </span>
            <span className="text-[11px] text-zinc-500 font-mono hidden md:inline">
              · {server.username}@{server.host}
            </span>
          </div>

          {/* Right-side window tools */}
          <div className="ml-auto flex items-center gap-1.5 z-10">
            <button
              onClick={reconnect}
              title="Reconnect"
              aria-label="Reconnect"
              className="w-7 h-7 rounded-md flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
            >
              <RefreshCw className="w-3 h-3" strokeWidth={1.8} />
            </button>
            <Link
              href={`/servers/${server.id}/terminal`}
              target="_blank"
              title="Open in full page"
              aria-label="Open in full page"
              className="w-7 h-7 rounded-md flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
            >
              <ExternalLink className="w-3 h-3" strokeWidth={1.8} />
            </Link>
          </div>
        </div>

        {/* ── Tab strip — Chrome/iTerm style ── */}
        {!minimized && (
          <div className="flex items-center gap-px px-2 pt-1.5 bg-[#0F0F0F] border-b border-zinc-800/70 flex-shrink-0 overflow-x-auto scrollbar-hide">
            {tabs.map((t) => {
              const isActive = t.id === activeId;
              return (
                <div
                  key={t.id}
                  onClick={() => setActiveId(t.id)}
                  className={`group relative flex items-center gap-2 pl-3 pr-2 py-1.5 text-[11px] cursor-pointer rounded-t-md select-none flex-shrink-0 transition-colors ${
                    isActive
                      ? 'bg-[#1A1A1A] text-white border-t border-x border-zinc-800'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                      t.connected ? 'bg-emerald-400' : 'bg-zinc-600'
                    }`}
                  />
                  <span className="truncate max-w-[140px]">{t.label}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(t.id);
                    }}
                    aria-label={`Close ${t.label}`}
                    title="Close tab"
                    className={`w-4 h-4 rounded flex items-center justify-center flex-shrink-0 transition-opacity ${
                      isActive
                        ? 'text-zinc-400 hover:text-white hover:bg-zinc-700'
                        : 'text-zinc-500 hover:text-white hover:bg-zinc-700 opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    <X className="w-2.5 h-2.5" strokeWidth={2.2} />
                  </button>
                  {/* Active-tab seamless joiner — covers the strip's bottom border under the active tab */}
                  {isActive && (
                    <span className="absolute left-0 right-0 -bottom-px h-px bg-[#1A1A1A]" />
                  )}
                </div>
              );
            })}
            <button
              onClick={addTab}
              title="New tab (⌘T)"
              aria-label="New tab"
              className="ml-1 w-6 h-6 rounded-md flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors flex-shrink-0"
            >
              <Plus className="w-3 h-3" strokeWidth={2.2} />
            </button>
          </div>
        )}

        {/* ── Terminal body ── */}
        {!minimized ? (
          <div className="relative flex-1 min-h-0 bg-[#1A1A1A]">
            {/* Stack every tab's TerminalWidget absolutely so scrollback survives
                a tab switch — only the active one is visible. Sockets keep streaming
                in the background regardless of which tab is in front. */}
            {tabs.map((t) => {
              const socket = socketsRef.current.get(t.id);
              if (!socket) return null;
              const isActive = t.id === activeId;
              return (
                <div
                  key={t.id}
                  className="absolute inset-0"
                  style={{ display: isActive ? 'block' : 'none' }}
                >
                  <TerminalWidget
                    key={tabKeys[t.id] ?? 0}
                    socket={socket}
                    serverId={server.id}
                    onConnected={() => setTabConnected(t.id, true)}
                    onDisconnected={() => setTabConnected(t.id, false)}
                  />
                </div>
              );
            })}
          </div>
        ) : (
          // Minimized — thin status strip; sockets keep running underneath.
          <button
            onClick={() => setMinimized(false)}
            className="px-4 py-2 text-left text-[11px] text-zinc-400 hover:text-white hover:bg-zinc-900 flex items-center gap-2 transition-colors"
          >
            <Terminal className="w-3 h-3" strokeWidth={1.8} />
            {tabs.length} session{tabs.length === 1 ? '' : 's'} minimized — click to restore
            <span className="ml-auto text-zinc-600">
              {tabs.filter((t) => t.connected).length}/{tabs.length} connected
            </span>
          </button>
        )}
      </div>
    </>
  );
}

/* ─── AddServerPanel — inline "new server" experience in the right column ─── */

function AddServerPanel({
  form,
  setForm,
  saving,
  editingId,
  onSave,
  onCancel,
}: {
  form: ServerForm;
  setForm: React.Dispatch<React.SetStateAction<ServerForm>>;
  saving: boolean;
  editingId: string | null;
  onSave: () => void | Promise<void>;
  onCancel: () => void;
}) {
  const isEdit = !!editingId;
  const canSave = !!form.name && !!form.host && !!form.username;
  const tagList = form.tags
    ? form.tags.split(',').map((t) => t.trim()).filter(Boolean)
    : [];

  // Compact reusable styles tuned for the inline panel (slightly tighter than the
  // global modal form so the whole flow fits in the right column without scrolling
  // unless the user has expanded the private-key textarea).
  const fieldLabel = 'block text-[10px] text-zinc-500 uppercase tracking-wider mb-1.5';
  const fieldInput =
    'w-full bg-white rounded-xl px-3.5 py-2.5 border border-zinc-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-200 text-sm text-zinc-900 placeholder:text-zinc-400 outline-none transition-colors';

  return (
    <div className="space-y-3">
      {/* ── Hero strip — gradient + animated dot ── */}
      <div className="relative bg-white rounded-2xl border border-zinc-200 shadow-[0_2px_16px_rgba(0,0,0,0.04)] overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-orange-50 via-white to-white pointer-events-none" />
        <div className="absolute -top-12 -right-12 w-40 h-40 rounded-full bg-orange-200/40 blur-3xl pointer-events-none" />
        <div className="relative flex items-start justify-between gap-3 p-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 flex items-center justify-center text-white shadow-[0_4px_12px_rgba(255,140,66,0.3)] flex-shrink-0">
              {isEdit ? (
                <Pencil className="w-4 h-4" strokeWidth={2} />
              ) : (
                <Sparkles className="w-4 h-4" strokeWidth={2} />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-base font-semibold text-zinc-900 leading-tight">
                {isEdit ? `Edit ${form.name || 'server'}` : 'New server'}
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-1.5">
                <span className="relative flex w-1.5 h-1.5">
                  <span className="absolute inset-0 rounded-full bg-orange-400 animate-ping opacity-75" />
                  <span className="relative rounded-full w-1.5 h-1.5 bg-orange-500" />
                </span>
                {isEdit
                  ? 'Update connection details — changes apply on save.'
                  : "Fill in the details, we'll verify the SSH connection for you."}
              </p>
            </div>
          </div>
          <button
            onClick={onCancel}
            className="w-7 h-7 rounded-full bg-white/80 hover:bg-stone-100 border border-zinc-200 text-zinc-500 hover:text-zinc-900 flex items-center justify-center transition-colors flex-shrink-0"
            aria-label="Cancel"
            title="Cancel"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.8} />
          </button>
        </div>

        {/* Live preview chip — shows how the future card will appear */}
        <div className="relative px-4 pb-4">
          <p className="text-[9px] text-zinc-400 uppercase tracking-wider mb-1.5">Preview</p>
          <div className="bg-white rounded-xl border border-zinc-200 px-3 py-2 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-zinc-900 text-white flex items-center justify-center flex-shrink-0">
              <Server className="w-3.5 h-3.5" strokeWidth={2} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-zinc-900 truncate leading-tight">
                {form.name || 'Untitled server'}
              </p>
              <p className="text-[10px] text-zinc-500 font-mono truncate leading-tight">
                {form.username || 'user'}@{form.host || 'host'}:{form.port || '22'}
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] uppercase tracking-wider flex-shrink-0 ${
                isEdit
                  ? 'bg-orange-50 text-orange-700 border border-orange-100'
                  : 'bg-stone-100 text-zinc-500 border border-zinc-200'
              }`}
            >
              <span className={`w-1 h-1 rounded-full ${isEdit ? 'bg-orange-500' : 'bg-zinc-400'}`} />
              {isEdit ? 'Editing' : 'Pending'}
            </span>
          </div>
        </div>
      </div>

      {/* ── Identity ── */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-[0_2px_16px_rgba(0,0,0,0.04)] p-4 space-y-3">
        <SectionTitle icon={<Server className="w-3 h-3" />}>Identity</SectionTitle>
        <div>
          <label className={fieldLabel}>Display name</label>
          <input
            className={fieldInput}
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            placeholder="e.g. Production web — us-east"
            autoFocus
          />
        </div>
        <div>
          <label className={fieldLabel}>Tags <span className="text-zinc-400 normal-case tracking-normal">(comma separated)</span></label>
          <input
            className={fieldInput}
            value={form.tags}
            onChange={(e) => setForm((p) => ({ ...p, tags: e.target.value }))}
            placeholder="production, web, us-east"
          />
          {tagList.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-2">
              {tagList.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-100 text-zinc-600 text-[10px] uppercase tracking-wider"
                >
                  <Tag className="w-2.5 h-2.5" strokeWidth={1.8} />
                  {t}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Connection ── */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-[0_2px_16px_rgba(0,0,0,0.04)] p-4 space-y-3">
        <SectionTitle icon={<Globe className="w-3 h-3" />}>Connection</SectionTitle>
        <div className="grid grid-cols-[1fr_88px] gap-2.5">
          <div>
            <label className={fieldLabel}>Host / IP</label>
            <input
              className={`${fieldInput} font-mono`}
              value={form.host}
              onChange={(e) => setForm((p) => ({ ...p, host: e.target.value }))}
              placeholder="192.168.1.10"
            />
          </div>
          <div>
            <label className={fieldLabel}>Port</label>
            <input
              className={`${fieldInput} font-mono tabular-nums`}
              value={form.port}
              onChange={(e) => setForm((p) => ({ ...p, port: e.target.value }))}
              placeholder="22"
              inputMode="numeric"
            />
          </div>
        </div>
        <div>
          <label className={fieldLabel}>Username</label>
          <input
            className={`${fieldInput} font-mono`}
            value={form.username}
            onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))}
            placeholder="root"
          />
        </div>
      </div>

      {/* ── Authentication — visual selector ── */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-[0_2px_16px_rgba(0,0,0,0.04)] p-4 space-y-3">
        <SectionTitle icon={<KeyRound className="w-3 h-3" />}>Authentication</SectionTitle>
        <div className="grid grid-cols-2 gap-2.5">
          <AuthCard
            active={form.auth_type === 'password'}
            icon={<Lock className="w-4 h-4" strokeWidth={1.8} />}
            label="Password"
            hint="Username & password"
            onClick={() => setForm((p) => ({ ...p, auth_type: 'password' }))}
          />
          <AuthCard
            active={form.auth_type === 'key'}
            icon={<KeyRound className="w-4 h-4" strokeWidth={1.8} />}
            label="SSH Key"
            hint="Private key (PEM)"
            onClick={() => setForm((p) => ({ ...p, auth_type: 'key' }))}
          />
        </div>

        {form.auth_type === 'password' ? (
          <div>
            <label className={fieldLabel}>Password</label>
            <input
              type="password"
              className={fieldInput}
              value={form.password}
              onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
              placeholder="••••••••"
            />
          </div>
        ) : (
          <PrivateKeyField
            value={form.private_key}
            onChange={(v) => setForm((p) => ({ ...p, private_key: v }))}
            fieldLabel={fieldLabel}
            fieldInput={fieldInput}
          />
        )}
      </div>

      {/* ── Action footer ── */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-[0_2px_16px_rgba(0,0,0,0.04)] p-3 flex items-center gap-2">
        <button
          onClick={onCancel}
          className="px-4 py-2 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-700 text-xs transition-colors"
        >
          Cancel
        </button>
        <div className="flex-1" />
        {!canSave && (
          <span className="text-[10px] text-zinc-400 mr-1">Name, host & user required</span>
        )}
        <button
          onClick={onSave}
          disabled={saving || !canSave}
          className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors shadow-[0_4px_12px_rgba(255,140,66,0.3)]"
        >
          {saving ? (
            <>
              <Loader className="w-3 h-3 animate-spin" />
              {isEdit ? 'Saving…' : 'Adding…'}
            </>
          ) : isEdit ? (
            <>
              <Check className="w-3 h-3" strokeWidth={2.4} />
              Save changes
              <ArrowRight className="w-3 h-3" strokeWidth={2.2} />
            </>
          ) : (
            <>
              <Zap className="w-3 h-3" strokeWidth={2.2} />
              Add server
              <ArrowRight className="w-3 h-3" strokeWidth={2.2} />
            </>
          )}
        </button>
      </div>
    </div>
  );
}

function SectionTitle({
  icon,
  children,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <p className="text-[10px] text-zinc-500 uppercase tracking-wider flex items-center gap-1.5">
      <span className="w-5 h-5 rounded-md bg-stone-100 text-zinc-500 flex items-center justify-center">
        {icon}
      </span>
      {children}
    </p>
  );
}

function AuthCard({
  active,
  icon,
  label,
  hint,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`relative text-left rounded-xl border px-3 py-2.5 transition-all ${
        active
          ? 'border-orange-400 bg-orange-50/40 shadow-[0_4px_12px_rgba(255,140,66,0.12)]'
          : 'border-zinc-200 hover:border-zinc-300 bg-white'
      }`}
    >
      <div className="flex items-center gap-2">
        <div
          className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 ${
            active ? 'bg-orange-500 text-white' : 'bg-stone-100 text-zinc-500'
          }`}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <p className={`text-xs font-semibold ${active ? 'text-zinc-900' : 'text-zinc-700'}`}>
            {label}
          </p>
          <p className="text-[10px] text-zinc-500 truncate">{hint}</p>
        </div>
      </div>
      {active && (
        <CheckCircle
          className="absolute top-2 right-2 w-3.5 h-3.5 text-orange-500"
          strokeWidth={2.5}
        />
      )}
    </button>
  );
}

/* ─── PrivateKeyField — paste OR upload OR drop a .pem/.key file ───
 *
 * Three input paths, all writing into the same `value`:
 *   1. Paste into the textarea (existing behaviour)
 *   2. Click "Upload key file" → native file picker (.pem .key .ppk .txt)
 *   3. Drag a key file directly onto the textarea
 *
 * We don't try to parse or validate the key here — the backend handles that —
 * but we do strip common BOM/CR artefacts so a Windows-saved file pastes
 * cleanly. A small chip below the textarea reports the loaded file's name
 * and size after a successful read.
 */
function PrivateKeyField({
  value,
  onChange,
  fieldLabel,
  fieldInput,
}: {
  value: string;
  onChange: (v: string) => void;
  fieldLabel: string;
  fieldInput: string;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [meta, setMeta] = useState<{ name: string; size: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const readFile = (file: File) => {
    setError(null);
    // 256 KB is more than generous for any SSH private key (RSA-4096 is ~3 KB).
    if (file.size > 256 * 1024) {
      setError('File looks too large to be a private key');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result ?? '');
      // Strip UTF-8 BOM + normalise CRLF to LF so the backend doesn't see
      // stray \r characters in the PEM body.
      const cleaned = raw.replace(/^﻿/, '').replace(/\r\n/g, '\n');
      onChange(cleaned);
      setMeta({ name: file.name, size: file.size });
    };
    reader.onerror = () => setError('Could not read file');
    reader.readAsText(file);
  };

  const onFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) readFile(file);
    // Reset so picking the same file twice still fires onChange
    e.target.value = '';
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) readFile(file);
  };

  const onPaste = () => {
    // If the user pasted text directly, we lose the file context — clear the chip.
    if (meta) setMeta(null);
  };

  const clearKey = () => {
    onChange('');
    setMeta(null);
    setError(null);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label className={fieldLabel + ' mb-0'}>Private key (PEM)</label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 text-[10px] text-orange-600 hover:text-orange-500 font-medium"
          >
            <Upload className="w-2.5 h-2.5" strokeWidth={2.4} />
            Upload key file
          </button>
          {value && (
            <button
              type="button"
              onClick={clearKey}
              className="inline-flex items-center gap-1 text-[10px] text-zinc-400 hover:text-zinc-900"
            >
              <X className="w-2.5 h-2.5" strokeWidth={2.4} />
              Clear
            </button>
          )}
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className="relative"
      >
        <textarea
          className={`${fieldInput} font-mono text-xs resize-none ${
            dragging ? 'border-orange-400 ring-2 ring-orange-100' : ''
          }`}
          rows={5}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onPaste={onPaste}
          placeholder={'-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----\n\nOr drop a .pem / .key file here'}
          spellCheck={false}
        />
        {dragging && (
          <div className="absolute inset-0 rounded-xl bg-orange-50/70 backdrop-blur-[1px] pointer-events-none flex items-center justify-center text-[11px] text-orange-700 font-medium">
            <Upload className="w-3.5 h-3.5 mr-1.5" strokeWidth={2.2} />
            Drop to load private key
          </div>
        )}
      </div>

      {/* Hidden native input — opened by the "Upload key file" button. */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pem,.key,.ppk,.txt,application/x-pem-file,application/octet-stream,text/plain"
        onChange={onFilePicked}
        className="hidden"
      />

      {/* File chip + error */}
      {meta && (
        <div className="mt-2 inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-100 text-[10px] text-emerald-700">
          <FileText className="w-3 h-3" strokeWidth={1.8} />
          <span className="font-mono">{meta.name}</span>
          <span className="text-emerald-600/70">· {formatBytes(meta.size)}</span>
        </div>
      )}
      {error && (
        <p className="mt-1.5 text-[10px] text-red-600 flex items-center gap-1">
          <XCircle className="w-3 h-3" strokeWidth={1.8} />
          {error}
        </p>
      )}
    </div>
  );
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}


/* ─── Inline IDE — wraps VSCodeEmbed in the same macOS-style chrome the
       Inline Terminal uses, with a traffic-light close button on the left
       and a maximize toggle. Mounts in the right detail column. ─── */

function InlineCodeWorkspace({
  server,
  onClose,
}: {
  server: any;
  onClose: () => void;
}) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!maximized) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMaximized(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [maximized]);

  if (!server) return null;

  const wrapperClass = maximized
    ? 'fixed inset-4 z-50 flex flex-col rounded-2xl border border-zinc-800 bg-[#0F0F0F] shadow-[0_20px_60px_rgba(0,0,0,0.4)] overflow-hidden'
    : 'flex flex-col rounded-2xl border border-zinc-800 bg-[#0F0F0F] shadow-[0_8px_24px_rgba(0,0,0,0.18)] overflow-hidden';
  const wrapperStyle: React.CSSProperties = maximized
    ? {}
    : { height: 'calc(100vh - 240px)' };

  return (
    <>
      {maximized && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm"
          onClick={() => setMaximized(false)}
        />
      )}

      <div className={wrapperClass} style={wrapperStyle}>
        {/* macOS title bar */}
        <div className="relative flex items-center px-3 py-2.5 border-b border-zinc-800/70 bg-gradient-to-b from-[#1A1A1A] to-[#0F0F0F] flex-shrink-0">
          <div className="flex items-center gap-2 z-10">
            <button
              onClick={onClose}
              aria-label="Close IDE"
              title="Close"
              className="group w-3 h-3 rounded-full bg-[#FF5F57] hover:bg-[#FF5F57] flex items-center justify-center transition-transform hover:scale-110"
            >
              <X className="w-2 h-2 text-[#4D0000] opacity-0 group-hover:opacity-100" strokeWidth={3} />
            </button>
            <span className="w-3 h-3 rounded-full bg-[#FEBC2E]" />
            <button
              onClick={() => setMaximized((v) => !v)}
              aria-label={maximized ? 'Restore IDE' : 'Maximize IDE'}
              title={maximized ? 'Restore' : 'Maximize'}
              className="group w-3 h-3 rounded-full bg-[#28C840] hover:bg-[#28C840] flex items-center justify-center transition-transform hover:scale-110"
            >
              <span className="w-1.5 h-1.5 border-l border-t border-[#0A4A0A] opacity-0 group-hover:opacity-100" />
            </button>
          </div>

          <div className="absolute left-1/2 -translate-x-1/2 flex items-center gap-2 pointer-events-none">
            <Code2 className="w-3 h-3 text-violet-400" strokeWidth={2} />
            <span className="text-[11px] uppercase tracking-[0.18em] text-zinc-400 font-medium">
              CODE · {server.name}
            </span>
            <span className="text-[11px] text-zinc-500 font-mono hidden md:inline">
              · {server.username}@{server.host}
            </span>
          </div>
        </div>

        {/* code-server embed (or its setup wizard) */}
        <div className="flex-1 min-h-0 bg-[#1E1E1E]">
          <VSCodeEmbed serverId={server.id} serverHost={server.host} />
        </div>
      </div>
    </>
  );
}
