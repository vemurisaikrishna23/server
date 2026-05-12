'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import {
  User, Bell, Palette, Shield, Database, Plug, Info, Image as ImageIcon,
  Mail, Wifi, CheckCircle2, RotateCcw, Upload, FileImage,
  BarChart3, TrendingUp, FileText, Download,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { serversApi, deploymentsApi, cicdApi, dashboardApi } from '../../api/client';

const SECTIONS = [
  { id: 'general', icon: User, label: 'General' },
  { id: 'appearance', icon: Palette, label: 'Appearance' },
  { id: 'logo', icon: ImageIcon, label: 'Logo' },
  { id: 'reports', icon: BarChart3, label: 'Reports' },
  { id: 'notifications', icon: Bell, label: 'Notifications' },
  { id: 'security', icon: Shield, label: 'Security' },
  { id: 'integrations', icon: Plug, label: 'Integrations' },
  { id: 'data', icon: Database, label: 'Data & Storage' },
  { id: 'about', icon: Info, label: 'About' },
];

export default function SettingsPage() {
  // useSearchParams in a client component requires a Suspense boundary in app/.
  return (
    <Suspense fallback={null}>
      <SettingsInner />
    </Suspense>
  );
}

function SettingsInner() {
  const params = useSearchParams();
  // Honour ?section=reports (or any other id) so deep links like the legacy
  // /reports route can forward users straight to the right tab.
  const initial = params?.get('section') || 'general';
  const [section, setSection] = useState(
    SECTIONS.some((s) => s.id === initial) ? initial : 'general',
  );
  const [backendVersion, setBackendVersion] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setBackendVersion(d.timestamp || null))
      .catch(() => {});
  }, []);

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-3xl font-semibold heading-italic text-zinc-900">Settings</h1>
        <p className="text-sm text-zinc-500 mt-2">Manage your CloudPanel preferences.</p>
      </div>

      {/* Horizontal sub-tab nav */}
      <div className="border-b border-zinc-200 mb-6 overflow-x-auto">
        <nav className="flex items-center gap-1 min-w-max">
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            const active = section === s.id;
            return (
              <button
                key={s.id}
                onClick={() => setSection(s.id)}
                className={`relative px-4 py-3 text-sm flex items-center gap-2 transition-colors ${
                  active
                    ? 'text-zinc-900 font-medium after:absolute after:left-0 after:right-0 after:-bottom-px after:h-0.5 after:bg-orange-500'
                    : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                <Icon className="w-4 h-4" strokeWidth={1.8} />
                {s.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Content */}
      <div>
        {section === 'general' && (
          <Card title="General" description="Your basic account and panel settings.">
            <Row label="Panel name" value="CloudPanel" />
            <Row label="Default server" value="—" />
            <Row label="Time zone" value={Intl.DateTimeFormat().resolvedOptions().timeZone} />
            <Row label="Language" value="English (en)" />
          </Card>
        )}

        {section === 'appearance' && (
          <Card title="Appearance" description="Theme and display preferences.">
            <Row label="Theme" value="Light (cream)" />
            <Row label="Accent color" value="Orange" pill="bg-orange-500" />
            <Row label="Font" value="Inter" />
            <Row label="Density" value="Comfortable" />
          </Card>
        )}

        {section === 'logo' && <LogoSection />}

        {section === 'reports' && <ReportsSection />}

        {section === 'notifications' && (
          <Card title="Notifications" description="Where CloudPanel sends you alerts.">
            <ToggleRow icon={Mail} label="Email notifications" value="Not configured"
              hint="Add an SMTP server to enable email alerts on deploy failures, SSL expiry, etc." />
            <ToggleRow icon={Bell} label="In-app notifications" value="Enabled" />
            <ToggleRow icon={Wifi} label="Webhook on events" value="Not configured"
              hint="POST events to a custom URL — useful for Slack/Discord." />
          </Card>
        )}

        {section === 'security' && (
          <Card title="Security" description="Authentication and access control.">
            <Row label="Login" value="Single user (no auth)" />
            <Row label="Multi-factor authentication" value="Off" />
            <Row label="Session timeout" value="Never" />
            <Row label="Audit log" value="Off" />
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-2xl p-3 mt-4">
              <strong>Heads up:</strong> CloudPanel currently runs without authentication. Don&apos;t expose it
              to the public internet without putting it behind a reverse proxy with basic auth or a VPN.
            </p>
          </Card>
        )}

        {section === 'integrations' && (
          <Card title="Integrations" description="Connect external services.">
            <Row label="GitHub" value="Not connected" />
            <Row label="GitLab" value="Not connected" />
            <Row label="Docker Hub" value="Anonymous" />
            <Row label="Let's Encrypt" value="Enabled (per-domain email)" />
            <Row label="Slack" value="Not connected" />
          </Card>
        )}

        {section === 'data' && (
          <Card title="Data & Storage" description="Where CloudPanel stores its own data.">
            <Row label="Database" value="SQLite (backend/cloudpanel.db)" />
            <Row label="Container data root" value="/var/lib/cloudpanel/" />
            <Row label="Deployments root" value="/opt/cloudpanel/" />
            <Row label="Auto-cleanup of dangling images" value="Off" />
          </Card>
        )}

        {section === 'about' && (
          <Card title="About" description="Build info.">
            <Row label="CloudPanel" value="0.1.0 (dev)" />
            <Row label="Backend" value={backendVersion ? `Connected · ${new Date(backendVersion).toLocaleString()}` : 'Disconnected'} />
            <Row label="Frontend framework" value="Next.js 16 (App Router)" />
            <Row label="UI" value="Tailwind CSS + custom theme" />
            <Row label="Editor" value="Monaco + code-server" />
          </Card>
        )}
      </div>
    </div>
  );
}

/* ───── Logo section ───── */

interface LogoData {
  dataUrl: string;
  name: string;
  size: number;
  format: string;
  width?: number;
  height?: number;
}

function LogoSection() {
  const [light, setLight] = useState<LogoData | null>(null);
  const [dark, setDark] = useState<LogoData | null>(null);

  // Persist to localStorage
  useEffect(() => {
    try {
      const l = localStorage.getItem('cp-logo-light');
      const d = localStorage.getItem('cp-logo-dark');
      if (l) setLight(JSON.parse(l));
      if (d) setDark(JSON.parse(d));
    } catch {}
  }, []);

  const save = (variant: 'light' | 'dark', data: LogoData | null) => {
    const key = variant === 'light' ? 'cp-logo-light' : 'cp-logo-dark';
    if (data) localStorage.setItem(key, JSON.stringify(data));
    else localStorage.removeItem(key);
    (variant === 'light' ? setLight : setDark)(data);
    // Notify the Layout so the header updates in the same tab without a reload.
    window.dispatchEvent(new Event('cp-logo-changed'));
  };

  const bothActive = !!light && !!dark;
  const variantCount = (light ? 1 : 0) + (dark ? 1 : 0);
  const usedBytes = (light?.size ?? 0) + (dark?.size ?? 0);
  const quota = 4 * 1024 * 1024; // 4 MB

  const formats = new Set<string>();
  [light, dark].forEach((l) => l && formats.add(l.format.toUpperCase()));
  const primaryFormat = light?.format || dark?.format || '—';

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-2xl font-semibold text-zinc-900">Logo</h2>
        <p className="text-sm text-zinc-500 mt-1">
          Upload your brand logos. The right variant is shown automatically based on the active theme.
        </p>
      </div>

      {/* Logo upload cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <LogoUploadCard
          variant="light"
          title="LIGHT MODE LOGO"
          subtitle="Shown when Theme is set to Light"
          data={light}
          onUpload={(d) => save('light', d)}
          onReset={() => save('light', null)}
        />
        <LogoUploadCard
          variant="dark"
          title="DARK MODE LOGO"
          subtitle="Shown when Theme is set to Dark"
          data={dark}
          onUpload={(d) => save('dark', d)}
          onReset={() => save('dark', null)}
        />
      </div>

      {/* Stats panel */}
      <div className="bg-white border border-zinc-200 rounded-3xl p-6">
        <div className="flex items-center justify-between mb-5">
          <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium">Logo stats</p>
          <Info className="w-3.5 h-3.5 text-zinc-400" />
        </div>

        <div className="flex items-start gap-4 flex-wrap">
          <div className="flex items-center gap-3 flex-1 min-w-[260px]">
            <div className="w-14 h-14 rounded-2xl bg-orange-100 flex items-center justify-center flex-shrink-0">
              <FileImage className="w-6 h-6 text-orange-600" strokeWidth={1.6} />
            </div>
            <div>
              <p className="text-base font-semibold text-zinc-900">
                {variantCount === 0
                  ? 'No logo uploaded'
                  : variantCount === 1
                    ? 'One variant active'
                    : 'Both variants active'}
              </p>
              <p className="text-xs text-zinc-500 mt-0.5">
                SVG · PNG · JPG · WebP · <span className="text-zinc-700">Vector preferred</span>
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <StatChip label="USED" value={formatBytes(usedBytes)} />
            <StatChip label="VARIANTS" value={`${variantCount} / 2`} />
            <StatChip label="FORMAT" value={primaryFormat.toUpperCase()} />
          </div>
        </div>

        {/* Storage bar */}
        <div className="mt-6">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-500 mb-2">
            <span>Storage</span>
            <span className="font-mono tabular-nums text-zinc-700">
              {formatBytes(usedBytes)} / {formatBytes(quota)}
            </span>
          </div>
          <div className="h-2 bg-zinc-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-orange-500 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, (usedBytes / quota) * 100)}%` }}
            />
          </div>
        </div>

        {/* Per-variant detail */}
        {(light || dark) && (
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {light && <VariantDetail label="LIGHT VARIANT" data={light} />}
            {dark && <VariantDetail label="DARK VARIANT" data={dark} />}
          </div>
        )}
      </div>
    </div>
  );
}

function LogoUploadCard({
  variant,
  title,
  subtitle,
  data,
  onUpload,
  onReset,
}: {
  variant: 'light' | 'dark';
  title: string;
  subtitle: string;
  data: LogoData | null;
  onUpload: (d: LogoData) => void;
  onReset: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      alert('Please choose an image file.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      alert('File exceeds 4 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      const format = file.name.split('.').pop()?.toLowerCase() || 'png';
      // Try to read dimensions for raster images
      if (file.type !== 'image/svg+xml') {
        const img = new Image();
        img.onload = () => {
          onUpload({
            dataUrl,
            name: file.name,
            size: file.size,
            format,
            width: img.width,
            height: img.height,
          });
        };
        img.src = dataUrl;
      } else {
        // SVG — parse out viewBox if present
        const svgText = atob(dataUrl.split(',')[1] || '');
        const m = svgText.match(/viewBox\s*=\s*["']([^"']+)["']/i);
        const w = m ? parseFloat(m[1].split(/\s+/)[2]) : undefined;
        const h = m ? parseFloat(m[1].split(/\s+/)[3]) : undefined;
        onUpload({ dataUrl, name: file.name, size: file.size, format, width: w, height: h });
      }
    };
    reader.readAsDataURL(file);
  };

  const previewBg = variant === 'light' ? 'bg-white' : 'bg-zinc-900';
  const isActive = !!data;

  return (
    <div className="bg-white border border-zinc-200 rounded-3xl p-5">
      <div className="flex items-center justify-between mb-3">
        <p className="text-[10px] uppercase tracking-wider text-zinc-500 font-medium">{title}</p>
        <button
          onClick={onReset}
          disabled={!isActive}
          className="w-7 h-7 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-500 hover:text-zinc-900 flex items-center justify-center disabled:opacity-30 disabled:hover:bg-stone-100 transition-colors"
          title="Reset"
        >
          <RotateCcw className="w-3 h-3" strokeWidth={2} />
        </button>
      </div>

      {/* Preview area */}
      <div
        className={`relative ${previewBg} rounded-2xl border-2 border-dashed ${
          isActive ? 'border-orange-300' : 'border-zinc-200'
        } h-32 flex items-center justify-center overflow-hidden`}
      >
        {isActive && data ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={data.dataUrl}
            alt={`${variant} logo`}
            className="max-h-20 max-w-[70%] object-contain"
          />
        ) : (
          <div className={`text-center ${variant === 'dark' ? 'text-zinc-500' : 'text-zinc-400'}`}>
            <Upload className="w-6 h-6 mx-auto mb-2" strokeWidth={1.5} />
            <p className="text-xs">No logo yet — upload below</p>
          </div>
        )}
        {isActive && (
          <span className="absolute top-3 right-3 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] uppercase tracking-wider">
            <CheckCircle2 className="w-2.5 h-2.5" strokeWidth={2.5} /> Active
          </span>
        )}
      </div>

      <p className="text-xs text-zinc-500 mt-3">{subtitle}</p>

      <div className="flex items-center gap-2 mt-4">
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/svg+xml,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = '';
          }}
        />
        <button
          onClick={() => fileRef.current?.click()}
          className="flex items-center gap-2 px-4 py-2 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-medium transition-colors"
        >
          <Upload className="w-3.5 h-3.5" strokeWidth={2} />
          Replace
        </button>
        <button
          onClick={onReset}
          disabled={!isActive}
          className="flex items-center gap-2 px-4 py-2 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 text-sm transition-colors disabled:opacity-40"
        >
          <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.8} />
          Reset
        </button>
      </div>
    </div>
  );
}

function StatChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-stone-50 border border-zinc-200 rounded-2xl px-3 py-2 min-w-[80px]">
      <p className="text-[9px] uppercase tracking-wider text-zinc-500 font-medium">{label}</p>
      <p className="text-sm font-semibold text-zinc-900 tabular-nums mt-0.5">{value}</p>
    </div>
  );
}

function VariantDetail({ label, data }: { label: string; data: LogoData }) {
  const dims = data.width && data.height ? `${data.width}×${data.height}` : '—';
  const ratio = data.width && data.height ? (data.width / data.height).toFixed(2) + ':1' : '—';
  return (
    <div className="bg-stone-50 border border-zinc-200 rounded-2xl px-4 py-3 flex items-center justify-between">
      <div className="flex items-center gap-2 min-w-0">
        <span className="w-1.5 h-1.5 rounded-full bg-orange-500 flex-shrink-0" />
        <div className="min-w-0">
          <p className="text-[9px] uppercase tracking-wider text-zinc-500 font-medium">{label}</p>
          <p className="text-xs text-zinc-700 font-mono mt-0.5 truncate">
            {data.format.toUpperCase()} · {dims} · {formatBytes(data.size)}
          </p>
        </div>
      </div>
      <span className="text-[10px] text-zinc-500 font-mono">{ratio}</span>
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let v = bytes;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  return `${v.toFixed(u === 0 ? 0 : 1)} ${units[u]}`;
}

/* ───── Reused helpers ───── */

function Card({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-3xl border border-zinc-200 p-6">
      <h2 className="text-xl font-semibold text-zinc-900">{title}</h2>
      <p className="text-sm text-zinc-500 mt-1 mb-5">{description}</p>
      <div className="space-y-0.5">{children}</div>
    </div>
  );
}

function Row({ label, value, pill }: { label: string; value: React.ReactNode; pill?: string }) {
  return (
    <div className="flex items-center justify-between py-3 border-t border-zinc-100 first:border-0">
      <span className="text-sm text-zinc-700">{label}</span>
      <span className="text-sm text-zinc-900 font-medium flex items-center gap-2">
        {pill && <span className={`w-2.5 h-2.5 rounded-full ${pill}`} />}
        {value}
      </span>
    </div>
  );
}

function ToggleRow({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: any;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="py-3 border-t border-zinc-100 first:border-0">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-3 text-sm text-zinc-700">
          <Icon className="w-4 h-4 text-zinc-500" strokeWidth={1.8} />
          {label}
        </span>
        <span className="text-sm text-zinc-500">{value}</span>
      </div>
      {hint && <p className="text-xs text-zinc-500 mt-1.5 ml-7">{hint}</p>}
    </div>
  );
}

/* ─── ReportsSection — fleet activity over the last 30 days ─── */

function ReportsSection() {
  const [servers, setServers] = useState<any[]>([]);
  const [deployments, setDeployments] = useState<any[]>([]);
  const [pipelines, setPipelines] = useState<any[]>([]);
  const [pipelineRuns, setPipelineRuns] = useState<any[]>([]);
  const [containers, setContainers] = useState<any>({ total: 0, running: 0, stopped: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      serversApi.list(),
      deploymentsApi.list(),
      cicdApi.list(),
      dashboardApi.pipelineRuns(30),
      dashboardApi.containers(),
    ])
      .then(([s, d, p, runs, c]) => {
        setServers(s.data);
        setDeployments(d.data);
        setPipelines(p.data);
        setPipelineRuns(runs.data);
        setContainers(c.data);
      })
      .finally(() => setLoading(false));
  }, []);

  const onlineServers = servers.filter((s: any) => s.status === 'online').length;
  const failedDeploys = deployments.filter((d: any) => d.status === 'failed').length;
  const successfulDeploys = deployments.filter((d: any) => d.status === 'success').length;
  const runsLast30Days = pipelineRuns.reduce((acc, r) => acc + r.total, 0);
  const totalSuccess = pipelineRuns.reduce((acc, r) => acc + r.success, 0);
  const successRate = runsLast30Days > 0 ? Math.round((totalSuccess / runsLast30Days) * 100) : 0;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <h2 className="text-base text-zinc-900 font-medium">Reports</h2>
          <p className="text-xs text-zinc-500 mt-1">Infrastructure activity over the last 30 days.</p>
        </div>
        <button
          disabled
          className="flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-zinc-200 text-zinc-400 text-xs cursor-not-allowed"
          title="Coming soon"
        >
          <Download className="w-3.5 h-3.5" strokeWidth={1.8} />
          Export PDF
        </button>
      </div>

      <div className="grid grid-cols-12 gap-4 mb-6">
        <ReportStat
          icon={<TrendingUp className="w-4 h-4 text-emerald-600" />}
          label="Server Uptime"
          value={`${servers.length > 0 ? Math.round((onlineServers / servers.length) * 100) : 0}%`}
          sub={`${onlineServers} of ${servers.length} online`}
          accent="emerald"
        />
        <ReportStat
          icon={<BarChart3 className="w-4 h-4 text-orange-600" />}
          label="Pipeline Runs"
          value={String(runsLast30Days)}
          sub={`${successRate}% success rate`}
          accent="orange"
        />
        <ReportStat
          icon={<FileText className="w-4 h-4 text-blue-600" />}
          label="Deployments"
          value={String(deployments.length)}
          sub={`${successfulDeploys} success · ${failedDeploys} failed`}
          accent="blue"
        />
        <ReportStat
          icon={<TrendingUp className="w-4 h-4 text-violet-600" />}
          label="Containers"
          value={String(containers.total)}
          sub={`${containers.running} running · ${containers.stopped} stopped`}
          accent="violet"
        />
      </div>

      <div className="bg-white rounded-3xl border border-zinc-200 p-6 mb-6">
        <h3 className="text-sm text-zinc-900 font-medium mb-4">Pipeline activity — 30 days</h3>
        {pipelineRuns.length === 0 ? (
          <p className="text-sm text-zinc-500 text-center py-8">No data yet</p>
        ) : (
          <div className="flex items-end gap-1.5 h-32 px-2">
            {pipelineRuns.map((r) => {
              const max = Math.max(...pipelineRuns.map((p) => p.total), 1);
              const totalH = (r.total / max) * 100;
              const successH = (r.success / max) * 100;
              const failedH = (r.failed / max) * 100;
              return (
                <div
                  key={r.day}
                  className="flex-1 flex flex-col-reverse gap-px"
                  title={`${r.day}: ${r.total} runs (${r.success} ok, ${r.failed} failed)`}
                >
                  <div className="bg-emerald-400 rounded-sm" style={{ height: `${successH}%` }} />
                  <div className="bg-red-400 rounded-sm" style={{ height: `${failedH}%` }} />
                  <div className="bg-zinc-200 rounded-sm" style={{ height: `${totalH - successH - failedH}%` }} />
                </div>
              );
            })}
          </div>
        )}
        <div className="flex items-center gap-4 mt-3 text-xs text-zinc-500">
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-400" />Success</span>
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-red-400" />Failed</span>
          <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-zinc-300" />Other</span>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-6 bg-white rounded-3xl border border-zinc-200 p-6">
          <h3 className="text-sm text-zinc-900 font-medium mb-4">Servers by status</h3>
          {servers.length === 0 ? (
            <p className="text-sm text-zinc-500">No servers</p>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {servers.map((s: any) => (
                  <tr key={s.id} className="border-t border-zinc-100">
                    <td className="py-2.5 text-zinc-900 font-mono text-xs">{s.name}</td>
                    <td className="py-2.5 text-zinc-500 font-mono text-xs">{s.host}</td>
                    <td className="py-2.5 text-right">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wider border ${
                          s.status === 'online'
                            ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                            : 'bg-zinc-100 text-zinc-500 border-zinc-200'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="col-span-12 lg:col-span-6 bg-white rounded-3xl border border-zinc-200 p-6">
          <h3 className="text-sm text-zinc-900 font-medium mb-4">Pipelines</h3>
          {pipelines.length === 0 ? (
            <p className="text-sm text-zinc-500">No pipelines</p>
          ) : (
            <table className="w-full text-sm">
              <tbody>
                {pipelines.map((p: any) => (
                  <tr key={p.id} className="border-t border-zinc-100">
                    <td className="py-2.5 text-zinc-900 text-xs">{p.name}</td>
                    <td className="py-2.5 text-zinc-500 text-xs">{p.trigger_type || 'manual'}</td>
                    <td className="py-2.5 text-right">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wider border ${
                          p.status === 'success'
                            ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                            : p.status === 'failed'
                              ? 'bg-red-100 text-red-700 border-red-200'
                              : 'bg-zinc-100 text-zinc-500 border-zinc-200'
                        }`}
                      >
                        {p.status || 'idle'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {loading && <p className="text-xs text-zinc-400 mt-4">Loading…</p>}
    </div>
  );
}

function ReportStat({
  icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
  accent: 'emerald' | 'orange' | 'blue' | 'violet';
}) {
  const tint = {
    emerald: 'from-emerald-100 to-transparent',
    orange: 'from-orange-100 to-transparent',
    blue: 'from-blue-100 to-transparent',
    violet: 'from-violet-100 to-transparent',
  }[accent];
  return (
    <div className="col-span-12 sm:col-span-6 lg:col-span-3 bg-white rounded-3xl border border-zinc-200 p-5 relative overflow-hidden">
      <div className={`absolute inset-0 bg-gradient-to-br ${tint} opacity-50 pointer-events-none`} />
      <div className="relative">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs text-zinc-500 font-medium">{label}</span>
          <span className="w-8 h-8 rounded-xl bg-white border border-zinc-200 flex items-center justify-center">
            {icon}
          </span>
        </div>
        <p className="text-3xl font-bold text-zinc-900 tabular-nums">{value}</p>
        <p className="text-xs text-zinc-500 mt-1">{sub}</p>
      </div>
    </div>
  );
}
