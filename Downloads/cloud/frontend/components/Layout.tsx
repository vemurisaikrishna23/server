'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard, Server, Container, Rocket,
  Globe, GitBranch, Search, Bell, ShoppingBag, Code2, LayoutGrid,
  BarChart3, Settings as SettingsIcon, Grid3x3, Sun, Moon,
  CornerDownLeft,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { serversApi, deploymentsApi, cicdApi, domainsApi, aiApi } from '../api/client';
import {
  Sparkles, Loader, Terminal, AlertTriangle, Plus, Mic as MicIcon,
  ChevronDown as ChevronDownIcon, Activity,
} from 'lucide-react';

// Re-read a logo from localStorage. Returns the data URL or null.
function readLogo(variant: 'light' | 'dark'): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`cp-logo-${variant}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.dataUrl || null;
  } catch {
    return null;
  }
}

const navItems = [
  { href: '/', icon: LayoutDashboard, label: 'Overview' },
  { href: '/cluster', icon: LayoutGrid, label: 'Dashboard' },
  { href: '/servers', icon: Server, label: 'Servers' },
  { href: '/docker', icon: Container, label: 'Docker' },
  // Code moved into the Servers page — open any server card and click "IDE".
  { href: '/deployments', icon: Rocket, label: 'Deploy' },
  { href: '/domains', icon: Globe, label: 'Domains' },
  { href: '/cicd', icon: GitBranch, label: 'CI/CD' },
  // Reports moved into Settings as a sub-tab (Settings → Reports).
  { href: '/settings', icon: SettingsIcon, label: 'Settings' },
];

export default function Layout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [logo, setLogo] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Global ⌘K / Ctrl+K opens the command palette.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if (e.key === 'Escape') setPaletteOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    // Read once on mount. Currently we only have the light theme, so always use the
    // light variant; if a future dark theme is added, swap based on theme state here.
    setLogo(readLogo('light'));

    // React to logo changes — both cross-tab (storage event) and same-tab
    // (custom event dispatched by Settings → Logo on upload/reset).
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'cp-logo-light' || e.key === 'cp-logo-dark') {
        setLogo(readLogo('light'));
      }
    };
    const onCustom = () => setLogo(readLogo('light'));
    window.addEventListener('storage', onStorage);
    window.addEventListener('cp-logo-changed', onCustom);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('cp-logo-changed', onCustom);
    };
  }, []);

  return (
    <div className="cp-page-bg min-h-screen">
      {/* Single-row header — logo (left), nav (centered), icons (right) — balanced 3-col grid */}
      <header className="relative z-40 bg-transparent px-8 py-3 grid grid-cols-[1fr_auto_1fr] items-center gap-6">
        {/* Left: Logo — uploaded user logo if available, otherwise fallback wordmark */}
        <Link href="/" className="flex items-center gap-2.5 justify-self-start">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="Logo" className="h-5 max-w-[160px] object-contain" />
          ) : (
            <>
              <span className="w-7 h-7 rounded-md bg-orange-500 flex items-center justify-center">
                <ShoppingBag className="w-4 h-4 text-white" strokeWidth={2.5} />
              </span>
              <span className="text-base font-semibold italic text-zinc-900 tracking-tight">
                CloudPanel
              </span>
            </>
          )}
        </Link>

        {/* Center: Nav (perfectly centered in the header) */}
        <nav className="flex items-center gap-5 justify-self-center">
            {navItems.map(({ href, icon: Icon, label }) => {
              const isActive =
                href === '/'
                  ? pathname === '/'
                  : pathname === href || pathname.startsWith(href + '/');
              return (
                <Link
                  key={href}
                  href={href}
                  className={`relative pb-1 text-sm flex items-center gap-1.5 transition-colors ${
                    isActive
                      ? 'text-zinc-900 font-medium after:absolute after:left-0 after:right-0 after:bottom-0 after:h-0.5 after:bg-zinc-900 after:rounded-full'
                      : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  <Icon className="w-4 h-4 flex-shrink-0" strokeWidth={1.8} />
                  <span>{label}</span>
                </Link>
              );
            })}
        </nav>

        {/* Right: Icons */}
        <div className="flex items-center gap-2 justify-self-end">
            <button
              onClick={() => setPaletteOpen(true)}
              className="w-10 h-10 rounded-full bg-white hover:bg-zinc-50 border border-zinc-200 flex items-center justify-center text-zinc-600 hover:text-zinc-900 transition-colors group"
              aria-label="Open search palette"
              title="Search (⌘K)"
            >
              <Search className="w-4 h-4 group-hover:scale-110 transition-transform" strokeWidth={1.8} />
            </button>
            <button
              className="relative w-10 h-10 rounded-full bg-white hover:bg-zinc-50 border border-zinc-200 flex items-center justify-center text-zinc-600 hover:text-zinc-900 transition-colors"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" strokeWidth={1.8} />
              <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-orange-500 ring-2 ring-[#F4F4F0]" />
            </button>
            <button
              className="w-10 h-10 rounded-full bg-gradient-to-br from-orange-400 via-orange-500 to-orange-700 flex items-center justify-center text-white font-semibold text-xs"
              aria-label="Account"
            >
              CP
            </button>
        </div>
      </header>

      {/* Page content */}
      <main className="pt-2 px-8 pb-16">{children}</main>

      {/* Global command palette — ⌘K or click the search icon */}
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}

      {/* Floating controls — grid on/off + dark/light theme toggle.
          Persisted in localStorage so reloads keep the user's choice. */}
      <FloatingControls />
    </div>
  );
}

/**
 * Two stacked circular buttons pinned to the bottom-right of the viewport.
 * Each one persists its state in localStorage and applies a class on either
 * <html> (theme) or <body> (grid) so styles in globals.css can react.
 */
function FloatingControls() {
  // Hydration-safe initial values: read on mount. Defaults: grid on, light theme.
  const [grid, setGrid] = useState(true);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    try {
      const savedGrid = window.localStorage.getItem('cp-grid');
      const savedTheme = window.localStorage.getItem('cp-theme');
      const g = savedGrid === null ? true : savedGrid === '1';
      const d = savedTheme === 'dark';
      setGrid(g);
      setDark(d);
      // Apply immediately so the page paints with the right styles.
      document.body.classList.toggle('no-grid', !g);
      document.documentElement.classList.toggle('dark', d);
    } catch {
      // localStorage unavailable — leave defaults.
    }
  }, []);

  const toggleGrid = () => {
    const next = !grid;
    setGrid(next);
    document.body.classList.toggle('no-grid', !next);
    try { window.localStorage.setItem('cp-grid', next ? '1' : '0'); } catch {}
  };

  const toggleDark = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    try { window.localStorage.setItem('cp-theme', next ? 'dark' : 'light'); } catch {}
  };

  return (
    <div className="fixed bottom-5 right-5 z-30 flex flex-col gap-2">
      <button
        type="button"
        onClick={toggleGrid}
        aria-pressed={grid}
        title={grid ? 'Hide grid background' : 'Show grid background'}
        aria-label={grid ? 'Hide grid background' : 'Show grid background'}
        className={`w-11 h-11 rounded-full border shadow-[0_4px_16px_rgba(0,0,0,0.08)] flex items-center justify-center transition-colors backdrop-blur-sm ${
          grid
            ? 'bg-white/90 border-zinc-200 text-zinc-700 hover:text-orange-600 dark:bg-zinc-800/90 dark:border-zinc-700 dark:text-zinc-200'
            : 'bg-white/70 border-zinc-200 text-zinc-400 hover:text-zinc-900 dark:bg-zinc-900/70 dark:border-zinc-800 dark:text-zinc-500'
        }`}
      >
        <Grid3x3 className="w-4 h-4" strokeWidth={1.8} />
      </button>
      <button
        type="button"
        onClick={toggleDark}
        aria-pressed={dark}
        title={dark ? 'Switch to light theme' : 'Switch to dark theme'}
        aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
        className="w-11 h-11 rounded-full bg-white/90 dark:bg-zinc-800/90 border border-zinc-200 dark:border-zinc-700 shadow-[0_4px_16px_rgba(0,0,0,0.08)] flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:text-orange-600 dark:hover:text-orange-400 transition-colors backdrop-blur-sm"
      >
        {dark ? <Sun className="w-4 h-4" strokeWidth={1.8} /> : <Moon className="w-4 h-4" strokeWidth={1.8} />}
      </button>
    </div>
  );
}

/**
 * CommandPalette — global search overlay.
 *
 * Opened by clicking the search icon in the header or pressing ⌘K / Ctrl+K
 * from anywhere. Fetches the four main entity lists (servers, deployments,
 * pipelines, domains) once on mount and filters them locally as the user
 * types. Up / Down moves the highlight; Enter navigates to the highlighted
 * result. Esc closes the palette.
 */
type PaletteItem = {
  id: string;
  type: 'server' | 'deployment' | 'pipeline' | 'domain' | 'nav';
  title: string;
  subtitle: string;
  href: string;
};

const NAV_ITEMS: PaletteItem[] = [
  { id: 'nav-overview',    type: 'nav', title: 'Overview',        subtitle: 'Cluster snapshot',       href: '/' },
  { id: 'nav-dashboard',   type: 'nav', title: 'Dashboard',       subtitle: 'Command center',         href: '/cluster' },
  { id: 'nav-servers',     type: 'nav', title: 'Servers',         subtitle: 'Fleet management',       href: '/servers' },
  { id: 'nav-docker',      type: 'nav', title: 'Docker',          subtitle: 'Containers & images',    href: '/docker' },
  { id: 'nav-code',        type: 'nav', title: 'Open IDE',        subtitle: 'In-browser VS Code on a server', href: '/servers' },
  { id: 'nav-deployments', type: 'nav', title: 'Deployments',     subtitle: 'Live deploys',           href: '/deployments' },
  { id: 'nav-domains',     type: 'nav', title: 'Domains',         subtitle: 'Routing & SSL',          href: '/domains' },
  { id: 'nav-cicd',        type: 'nav', title: 'CI/CD',           subtitle: 'Pipelines',              href: '/cicd' },
  { id: 'nav-reports',     type: 'nav', title: 'Reports',         subtitle: 'Fleet analytics (in Settings)', href: '/settings?section=reports' },
  { id: 'nav-settings',    type: 'nav', title: 'Settings',        subtitle: 'Theme, logo, security',  href: '/settings' },
];

interface AITrace {
  name: string;
  input: any;
  output: string;
  ok: boolean;
}

function CommandPalette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<PaletteItem[]>([]);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // ── AI mode state ──
  // `aiMode` = the palette has switched from a navigator to a chat view.
  // `aiPrompt` is the last prompt the user sent (so we can show it).
  // `aiThinking` is true while the backend is running the tool-use loop.
  // `aiResult` / `aiError` are the final answer (or failure).
  const [aiMode, setAiMode] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiThinking, setAiThinking] = useState(false);
  const [aiResult, setAiResult] = useState<{ text: string; trace: AITrace[] } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Fetch live data the moment the palette mounts so first-keypress results
  // are instant. All four endpoints can fail independently — swallow errors.
  useEffect(() => {
    Promise.all([
      serversApi.list().catch(() => ({ data: [] })),
      deploymentsApi.list().catch(() => ({ data: [] })),
      cicdApi.list().catch(() => ({ data: [] })),
      domainsApi.list().catch(() => ({ data: [] })),
    ]).then(([s, d, p, dom]) => {
      const out: PaletteItem[] = [
        ...NAV_ITEMS,
        ...(s.data || []).map((x: any) => ({
          id: `s-${x.id}`,
          type: 'server' as const,
          title: x.name || x.host,
          subtitle: `${x.username || 'root'}@${x.host}${x.port ? ':' + x.port : ''} · ${x.status || ''}`.trim(),
          href: `/servers?focus=${x.id}`,
        })),
        ...(d.data || []).map((x: any) => ({
          id: `d-${x.id}`,
          type: 'deployment' as const,
          title: x.name || x.id,
          subtitle: `${x.status || 'unknown'} · ${x.image || x.repo || ''}`,
          href: `/deployments`,
        })),
        ...(p.data || []).map((x: any) => ({
          id: `p-${x.id}`,
          type: 'pipeline' as const,
          title: x.name || x.id,
          subtitle: `${x.status || 'idle'} · pipeline`,
          href: `/cicd`,
        })),
        ...(dom.data || []).map((x: any) => ({
          id: `dm-${x.id}`,
          type: 'domain' as const,
          title: x.domain || x.name,
          subtitle: `${x.target || x.upstream || ''} · ${x.ssl_enabled || x.ssl ? 'SSL' : 'http'}`,
          href: `/domains`,
        })),
      ];
      setItems(out);
    });
  }, []);

  // Autofocus the input on open.
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Filter — case-insensitive substring on title + subtitle. Without a query
  // we still show everything so the palette doubles as a "browse" panel.
  const q = query.trim().toLowerCase();
  const filtered = q
    ? items.filter(
        (it) =>
          it.title.toLowerCase().includes(q) ||
          it.subtitle.toLowerCase().includes(q),
      )
    : items;

  // Reset the highlighted row whenever the query changes. If the query looks
  // like a question we start on the synthetic Ask-AI row (-1) so Enter sends
  // it; otherwise on the first real result (0).
  useEffect(() => {
    setActive(query.trim() && filtered.length === 0 ? -1 : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // Scroll the active row into view when navigating with the keyboard.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const el = list.querySelector<HTMLElement>(`[data-row="${active}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  // Whether the current input looks like a natural-language question (long-ish,
  // contains spaces, or starts with `?`). Used to surface the AI suggestion row.
  const looksLikeQuestion =
    query.trim().startsWith('?') ||
    (query.trim().length >= 8 && / /.test(query.trim())) ||
    filtered.length === 0;

  const askAi = async (prompt: string) => {
    const p = prompt.replace(/^\?\s*/, '').trim();
    if (!p) return;
    setAiMode(true);
    setAiPrompt(p);
    setAiThinking(true);
    setAiResult(null);
    setAiError(null);
    try {
      const r = await aiApi.command(p, pathname || undefined);
      setAiResult({ text: r.data.text, trace: r.data.trace || [] });
    } catch (e: any) {
      setAiError(e?.response?.data?.error || e?.message || 'AI request failed');
    } finally {
      setAiThinking(false);
    }
  };

  const exitAiMode = () => {
    setAiMode(false);
    setAiPrompt('');
    setAiResult(null);
    setAiError(null);
    setQuery('');
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (aiMode) {
      // In AI chat mode, Enter submits a follow-up; Esc exits back to navigator.
      if (e.key === 'Enter' && query.trim()) {
        e.preventDefault();
        askAi(query);
        setQuery('');
      } else if (e.key === 'Escape') {
        e.preventDefault();
        exitAiMode();
      }
      return;
    }
    // Navigator mode
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      // -1 = the Ask-AI synthetic row when present
      const max = filtered.length - 1;
      setActive((i) => Math.min(max, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(-1, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // Active === -1 means the synthetic "Ask AI" row at the top.
      if (active === -1 || (filtered.length === 0 && query.trim())) {
        askAi(query);
        return;
      }
      const target = filtered[active];
      if (target) {
        onClose();
        router.push(target.href);
      }
    }
  };

  // Group filtered items by type so the rendered list has section headings.
  const groups: { type: PaletteItem['type']; label: string; rows: PaletteItem[] }[] = [
    { type: 'nav',        label: 'Navigate',   rows: filtered.filter((r) => r.type === 'nav') },
    { type: 'server',     label: 'Servers',    rows: filtered.filter((r) => r.type === 'server') },
    { type: 'deployment', label: 'Deployments',rows: filtered.filter((r) => r.type === 'deployment') },
    { type: 'pipeline',   label: 'Pipelines',  rows: filtered.filter((r) => r.type === 'pipeline') },
    { type: 'domain',     label: 'Domains',    rows: filtered.filter((r) => r.type === 'domain') },
  ];

  // Build a flat index → group/row map so the keyboard-active index lines up
  // with what we render (groups are skipped when empty).
  let flatIdx = -1;

  // ── Idle state derivations ─────────────────────────────────────────
  const showHero = !aiMode && !query.trim();
  const dayOfWeek = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const userName =
    typeof window !== 'undefined'
      ? window.localStorage.getItem('cp-username') || 'operator'
      : 'operator';

  // Quick-action chips — pressing one fills the input with a ready-to-send
  // prompt. The user can edit before submitting, or press ↵ to send right away.
  const SKILLS: { label: string; icon: React.ReactNode; prompt: string }[] = [
    {
      label: 'Diagnose',
      icon: <Activity className="w-3.5 h-3.5" strokeWidth={2} />,
      prompt: 'Diagnose any obvious issues across the fleet — high CPU, full disks, failed services.',
    },
    {
      label: 'Inspect',
      icon: <Server className="w-3.5 h-3.5" strokeWidth={2} />,
      prompt: 'Inspect the system info, uptime, and current load on every online server.',
    },
    {
      label: 'Logs',
      icon: <Terminal className="w-3.5 h-3.5" strokeWidth={2} />,
      prompt: 'Tail the last 30 lines of /var/log/syslog on each online server and flag anything that looks like an error.',
    },
    {
      label: 'Containers',
      icon: <Container className="w-3.5 h-3.5" strokeWidth={2} />,
      prompt: 'List the running Docker containers across the fleet and call out any that have restarted recently.',
    },
    {
      label: 'Performance',
      icon: <BarChart3 className="w-3.5 h-3.5" strokeWidth={2} />,
      prompt: 'Which server is using the most CPU right now, and what process is responsible?',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[8vh] px-4 overflow-y-auto">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
      />

      <div className="relative w-full max-w-2xl pb-12">
        {/* ── Hero greeting — only when idle (no query, not in AI mode) ── */}
        {showHero && (
          <div className="flex items-center justify-center gap-3 mb-6">
            <Sparkles className="w-7 h-7 text-orange-500" strokeWidth={1.6} />
            <h1 className="text-3xl md:text-4xl font-serif text-zinc-900 tracking-tight">
              Happy {dayOfWeek}, <span className="capitalize">{userName}</span>
            </h1>
          </div>
        )}

        {/* ── Big input panel ── */}
        <div className="relative bg-white rounded-3xl border border-zinc-200 shadow-[0_20px_60px_rgba(0,0,0,0.12)] overflow-hidden">
          {/* Input area */}
          <div className="px-5 pt-4">
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={
                aiMode
                  ? 'Ask a follow-up…'
                  : 'Type / for skills or ask anything about your fleet'
              }
              className="w-full bg-transparent outline-none text-base text-zinc-900 placeholder:text-zinc-400 py-2"
            />
          </div>

          {/* Input toolbar */}
          <div className="flex items-center px-3 pb-3">
            <button
              type="button"
              title="Attach a server / deployment context"
              aria-label="Add context"
              className="w-9 h-9 rounded-full hover:bg-stone-100 text-zinc-500 hover:text-zinc-900 flex items-center justify-center transition-colors"
            >
              <Plus className="w-4 h-4" strokeWidth={1.8} />
            </button>
            <div className="flex-1" />
            {/* Model picker (visual for now) */}
            <button
              type="button"
              title="Model"
              className="px-2.5 py-1.5 rounded-full hover:bg-stone-100 text-zinc-600 hover:text-zinc-900 text-xs flex items-center gap-1 transition-colors"
            >
              <Sparkles className="w-3 h-3 text-orange-500" strokeWidth={2} />
              <span>Claude Sonnet 4.5</span>
              <ChevronDownIcon className="w-3 h-3" strokeWidth={2} />
            </button>
            {aiMode && (
              <button
                onClick={exitAiMode}
                className="ml-1 text-[10px] px-2 py-1 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 transition-colors"
                title="Back to navigator"
              >
                ← search
              </button>
            )}
            <button
              type="button"
              title="Voice input (coming soon)"
              aria-label="Voice"
              className="ml-1 w-9 h-9 rounded-full hover:bg-stone-100 text-zinc-500 hover:text-zinc-900 flex items-center justify-center transition-colors"
            >
              <MicIcon className="w-4 h-4" strokeWidth={1.8} />
            </button>
          </div>
        </div>

        {/* ── Skill chips — only when idle ── */}
        {showHero && (
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {SKILLS.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => {
                  setQuery(s.prompt);
                  setTimeout(() => inputRef.current?.focus(), 0);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-white hover:bg-stone-50 border border-zinc-200 text-zinc-700 hover:text-zinc-900 text-sm transition-colors shadow-[0_2px_8px_rgba(0,0,0,0.04)]"
              >
                <span className="text-zinc-500">{s.icon}</span>
                {s.label}
              </button>
            ))}
          </div>
        )}

        {/* ── Results panel (typing) or AI conversation (after submit) ── */}
        {(query.trim() || aiMode) && (
          <div className="mt-3 relative bg-white rounded-3xl border border-zinc-200 shadow-[0_8px_24px_rgba(0,0,0,0.06)] overflow-hidden">
            {/* Mode header strip */}
            <div className="flex items-center gap-2 px-4 py-2 border-b border-zinc-100 bg-stone-50/50">
              {aiMode ? (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-orange-500" strokeWidth={2} />
                  <span className="text-[11px] uppercase tracking-wider text-orange-600 font-semibold">
                    AI · read-only diagnostics
                  </span>
                </>
              ) : (
                <>
                  <Search className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.8} />
                  <span className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
                    Results
                  </span>
                </>
              )}
              <kbd className="ml-auto hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-zinc-200 bg-white text-[10px] text-zinc-500 font-mono">
                esc
              </kbd>
            </div>

            {aiMode ? (
            <div
              ref={listRef}
              className="max-h-[50vh] overflow-y-auto p-4 space-y-3"
            >
            {/* User prompt bubble */}
            <div className="flex items-start gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-zinc-900 text-white flex items-center justify-center text-[10px] font-semibold flex-shrink-0">
                CP
              </div>
              <div className="flex-1 min-w-0 bg-stone-50 rounded-xl px-3 py-2 text-sm text-zinc-800">
                {aiPrompt}
              </div>
            </div>

            {/* Tool-call trace */}
            {aiResult && aiResult.trace.length > 0 && (
              <details className="ml-9 rounded-xl border border-zinc-100 bg-stone-50/60">
                <summary className="cursor-pointer px-3 py-1.5 text-[10px] text-zinc-500 uppercase tracking-wider font-semibold hover:text-zinc-900">
                  Tool calls ({aiResult.trace.length})
                </summary>
                <div className="px-3 pb-2 space-y-2">
                  {aiResult.trace.map((t, i) => (
                    <div key={i} className="text-[11px]">
                      <div className="flex items-center gap-1.5">
                        <Terminal
                          className={`w-3 h-3 flex-shrink-0 ${t.ok ? 'text-emerald-600' : 'text-red-600'}`}
                          strokeWidth={2}
                        />
                        <span className="font-mono text-zinc-700">{t.name}</span>
                        <span className="text-zinc-400 truncate font-mono">
                          {JSON.stringify(t.input)}
                        </span>
                      </div>
                      <pre className="mt-1 ml-4 max-h-32 overflow-auto rounded-lg bg-white border border-zinc-100 p-2 text-[10px] font-mono text-zinc-700 whitespace-pre-wrap break-all">
                        {t.output}
                      </pre>
                    </div>
                  ))}
                </div>
              </details>
            )}

            {/* AI answer */}
            {aiThinking && (
              <div className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-orange-400 to-orange-600 text-white flex items-center justify-center flex-shrink-0">
                  <Loader className="w-3.5 h-3.5 animate-spin" />
                </div>
                <div className="flex-1 bg-orange-50 rounded-xl px-3 py-2 text-sm text-zinc-700">
                  Thinking — inspecting the fleet…
                </div>
              </div>
            )}
            {aiError && (
              <div className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-red-100 text-red-600 flex items-center justify-center flex-shrink-0">
                  <AlertTriangle className="w-3.5 h-3.5" strokeWidth={2} />
                </div>
                <div className="flex-1 bg-red-50 border border-red-100 rounded-xl px-3 py-2 text-sm text-red-700 break-words">
                  {aiError}
                </div>
              </div>
            )}
            {aiResult && !aiThinking && (
              <div className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-orange-400 to-orange-600 text-white flex items-center justify-center flex-shrink-0">
                  <Sparkles className="w-3.5 h-3.5" strokeWidth={2} />
                </div>
                <div className="flex-1 min-w-0 rounded-xl px-3 py-2 text-sm text-zinc-900 leading-relaxed bg-gradient-to-br from-orange-50/60 to-white border border-orange-100 whitespace-pre-wrap">
                  {aiResult.text}
                </div>
              </div>
            )}
          </div>
        ) : (
        <div
          ref={listRef}
          className="max-h-[60vh] overflow-y-auto p-2"
        >
          {/* Synthetic "Ask AI" row — appears at the top when the query looks
              like a natural-language question or when there are no entity matches. */}
          {query.trim() && looksLikeQuestion && (
            <button
              data-row={-1}
              onMouseEnter={() => setActive(-1)}
              onClick={() => askAi(query)}
              className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left transition-colors mb-2 ${
                active === -1 ? 'bg-orange-50' : 'hover:bg-stone-50'
              }`}
            >
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-orange-400 to-orange-600 text-white flex items-center justify-center flex-shrink-0">
                <Sparkles className="w-3.5 h-3.5" strokeWidth={2} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-zinc-900 truncate">
                  Ask AI <span className="text-zinc-500 font-normal">— "{query.replace(/^\?\s*/, '')}"</span>
                </p>
                <p className="text-[11px] text-zinc-500 truncate">
                  Read-only diagnosis · inspects servers / logs / docker
                </p>
              </div>
              {active === -1 && (
                <CornerDownLeft className="w-3.5 h-3.5 text-orange-500 flex-shrink-0" strokeWidth={2} />
              )}
            </button>
          )}

          {filtered.length === 0 ? (
            !query.trim() && (
              <p className="text-center text-xs text-zinc-500 py-8">
                No matches — try a different keyword.
              </p>
            )
          ) : (
            groups.map((g) => {
              if (g.rows.length === 0) return null;
              return (
                <div key={g.type} className="mb-2 last:mb-0">
                  <p className="px-2 pt-1.5 pb-1 text-[9px] text-zinc-400 uppercase tracking-wider font-semibold">
                    {g.label}
                  </p>
                  {g.rows.map((row) => {
                    flatIdx++;
                    const isActive = flatIdx === active;
                    const myIndex = flatIdx;
                    return (
                      <button
                        key={row.id}
                        data-row={myIndex}
                        onMouseEnter={() => setActive(myIndex)}
                        onClick={() => {
                          onClose();
                          router.push(row.href);
                        }}
                        className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left transition-colors ${
                          isActive
                            ? 'bg-orange-50'
                            : 'hover:bg-stone-50'
                        }`}
                      >
                        <RowIcon type={row.type} />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-zinc-900 truncate">{row.title}</p>
                          <p className="text-[11px] text-zinc-500 truncate">{row.subtitle}</p>
                        </div>
                        {isActive && (
                          <CornerDownLeft
                            className="w-3.5 h-3.5 text-orange-500 flex-shrink-0"
                            strokeWidth={2}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
        )}
          </div>
        )}

        {/* Compact hint row beneath the panel — wrapped in a soft white pill
            so the text reads clearly against the dimmed backdrop. */}
        <div className="mt-4 flex justify-center">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/90 backdrop-blur-sm border border-zinc-200 shadow-[0_4px_16px_rgba(0,0,0,0.06)] text-[10px] text-zinc-600">
          {aiMode ? (
            <>
              <span className="flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-orange-500" strokeWidth={2} />
                <span className="font-semibold text-orange-600">AI</span>
                · read-only
              </span>
              <span className="text-zinc-300">·</span>
              <span className="flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 rounded border border-zinc-200 bg-stone-50 font-mono text-zinc-700">esc</kbd>
                back
              </span>
            </>
          ) : (
            <>
              <span className="flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 rounded border border-zinc-200 bg-stone-50 font-mono text-zinc-700">↑↓</kbd>
                navigate
              </span>
              <span className="text-zinc-300">·</span>
              <span className="flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 rounded border border-zinc-200 bg-stone-50 font-mono text-zinc-700">↵</kbd>
                open / ask AI
              </span>
              <span className="text-zinc-300">·</span>
              <span className="flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 rounded border border-zinc-200 bg-stone-50 font-mono text-zinc-700">⌘K</kbd>
                toggle
              </span>
            </>
          )}
          </div>
        </div>
      </div>
    </div>
  );
}

function RowIcon({ type }: { type: PaletteItem['type'] }) {
  const cls = 'w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0';
  if (type === 'server')      return <div className={`${cls} bg-orange-50 text-orange-600`}><Server className="w-3.5 h-3.5" strokeWidth={1.8} /></div>;
  if (type === 'deployment')  return <div className={`${cls} bg-rose-50 text-rose-600`}><Rocket className="w-3.5 h-3.5" strokeWidth={1.8} /></div>;
  if (type === 'pipeline')    return <div className={`${cls} bg-amber-50 text-amber-600`}><GitBranch className="w-3.5 h-3.5" strokeWidth={1.8} /></div>;
  if (type === 'domain')      return <div className={`${cls} bg-emerald-50 text-emerald-600`}><Globe className="w-3.5 h-3.5" strokeWidth={1.8} /></div>;
  return <div className={`${cls} bg-violet-50 text-violet-600`}><LayoutGrid className="w-3.5 h-3.5" strokeWidth={1.8} /></div>;
}
