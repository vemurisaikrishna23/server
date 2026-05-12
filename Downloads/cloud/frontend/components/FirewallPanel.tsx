'use client';

import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  Shield, ShieldOff, ShieldCheck, RefreshCw, Trash2, Plus, Loader,
  Eye, EyeOff, AlertTriangle, CheckCircle2, XCircle, Wifi, WifiOff,
  Download, X, Terminal as TerminalIcon,
} from 'lucide-react';
import { firewallApi } from '../api/client';

function getBackendUrl(): string {
  if (typeof window === 'undefined') return '';
  const envUrl = process.env.NEXT_PUBLIC_BACKEND_URL;
  if (envUrl) return envUrl;
  return `${window.location.protocol}//${window.location.hostname}:3001`;
}

interface Rule {
  number: number;
  to: string;
  action: string;
  from: string;
}
interface Status {
  installed: boolean;
  active: boolean;
  defaultIncoming?: string;
  defaultOutgoing?: string;
  rules: Rule[];
  needsSudoPassword?: boolean;
  error?: string;
}

const COMMON_PORTS = [
  { port: 80, label: 'HTTP', tcp: true },
  { port: 443, label: 'HTTPS', tcp: true },
  { port: 22, label: 'SSH', tcp: true },
  { port: 8080, label: '8080', tcp: true },
];

export default function FirewallPanel({ serverId }: { serverId: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [sudoPassword, setSudoPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reach, setReach] = useState<Record<number, { reachable: boolean; ms: number }>>({});
  const [installModal, setInstallModal] = useState<{
    running: boolean;
    output: string;
    done: boolean;
    success: boolean | null;
  } | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const installOutputRef = useRef<HTMLPreElement>(null);

  // Custom rule form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newRule, setNewRule] = useState<{
    action: 'allow' | 'deny';
    port: string;
    protocol: 'tcp' | 'udp' | 'any';
    from: string;
  }>({ action: 'allow', port: '', protocol: 'tcp', from: '' });

  const fetchStatus = async (pw?: string) => {
    setLoading(true);
    setError(null);
    try {
      const r = await firewallApi.status(serverId, pw ?? sudoPassword);
      setStatus(r.data);
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message || 'Failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus(''); // initial try without password (works if passwordless sudo)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverId]);

  useEffect(() => {
    if (installModal && installOutputRef.current) {
      installOutputRef.current.scrollTop = installOutputRef.current.scrollHeight;
    }
  }, [installModal?.output]);

  const handleAction = async (label: string, fn: () => Promise<any>) => {
    setBusy(label);
    setError(null);
    try {
      const r = await fn();
      if (r.data?.success === false) {
        const out = String(r.data.output || '');
        if (/password is required|a terminal is required|incorrect password/i.test(out)) {
          setError(
            'Sudo password required — type it in the password field above, then click again.',
          );
        } else {
          setError(out || 'Operation failed');
        }
      }
      await fetchStatus();
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message || 'Operation failed');
    } finally {
      setBusy(null);
    }
  };

  const addRule = (port: number, protocol: 'tcp' | 'udp' = 'tcp', action: 'allow' | 'deny' = 'allow', from?: string) =>
    handleAction(`add-${port}`, () =>
      firewallApi.addRule(serverId, {
        action,
        port,
        protocol,
        from: from || undefined,
        sudoPassword: sudoPassword || undefined,
      }),
    );

  const submitCustomRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const port = parseInt(newRule.port);
    if (!port) return;
    await addRule(
      port,
      newRule.protocol === 'any' ? 'tcp' : newRule.protocol,
      newRule.action,
      newRule.from.trim() || undefined,
    );
    setNewRule({ action: 'allow', port: '', protocol: 'tcp', from: '' });
    setShowAddForm(false);
  };

  const deleteRule = (n: number) =>
    handleAction(`delete-${n}`, () => firewallApi.deleteRule(serverId, n, sudoPassword || undefined));

  const toggleFirewall = () =>
    handleAction(
      status?.active ? 'disable' : 'enable',
      () =>
        status?.active
          ? firewallApi.disable(serverId, sudoPassword || undefined)
          : firewallApi.enable(serverId, sudoPassword || undefined),
    );

  const checkReachability = async (port: number) => {
    try {
      const r = await firewallApi.reachable(serverId, port);
      setReach((p) => ({ ...p, [port]: r.data }));
    } catch {}
  };

  const startInstall = () => {
    setInstallModal({ running: true, output: '', done: false, success: null });
    const socket = io(`${getBackendUrl()}/setup`, { transports: ['websocket', 'polling'] });
    socketRef.current = socket;
    socket.on('connect', () => {
      socket.emit('firewall-install', { serverId, sudoPassword: sudoPassword || undefined });
    });
    socket.on('data', (chunk: string) =>
      setInstallModal((m) => (m ? { ...m, output: m.output + chunk } : null)),
    );
    socket.on('done', ({ success }: { success: boolean }) => {
      setInstallModal((m) =>
        m ? { ...m, running: false, done: true, success } : null,
      );
      socket.disconnect();
      fetchStatus();
    });
    socket.on('error', (msg: string) =>
      setInstallModal((m) =>
        m ? { ...m, running: false, done: true, success: false, output: m.output + `\n${msg}\n` } : null,
      ),
    );
  };

  // ---- Render ----

  if (!status && loading) {
    return (
      <div className="bg-white rounded-3xl p-6 border border-zinc-200 flex items-center gap-2 text-sm text-zinc-500">
        <Loader className="w-4 h-4 animate-spin text-orange-500" /> Loading firewall…
      </div>
    );
  }

  if (!status) return null;

  // ---- Not installed ----
  if (!status.installed) {
    return (
      <div className="bg-white rounded-3xl p-6 border border-zinc-200">
        <div className="flex items-start gap-3 mb-4">
          <Shield className="w-5 h-5 text-zinc-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <h3 className="text-base text-zinc-900 font-medium">UFW not installed</h3>
            <p className="text-xs text-zinc-500 mt-1">
              Install Uncomplicated Firewall to manage inbound ports. SSH (22) is auto-allowed
              before activation so you can&apos;t lock yourself out.
            </p>
          </div>
        </div>
        <SudoInput value={sudoPassword} onChange={setSudoPassword} show={showPassword} onToggle={() => setShowPassword(!showPassword)} />
        <button
          onClick={startInstall}
          className="mt-3 w-full flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-medium transition-colors"
        >
          <Download className="w-4 h-4" strokeWidth={2} />
          Install UFW
        </button>

        {installModal && <InstallModal modal={installModal} onClose={() => setInstallModal(null)} outputRef={installOutputRef} />}
      </div>
    );
  }

  // ---- Sudo required to query state ----
  if (status.needsSudoPassword) {
    return (
      <div className="bg-white rounded-3xl p-6 border border-zinc-200">
        <div className="flex items-start gap-3 mb-4">
          <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <h3 className="text-base text-zinc-900 font-medium">Sudo password needed</h3>
            <p className="text-xs text-zinc-500 mt-1">
              Reading firewall state requires root access. Enter your sudo password — it stays in
              this tab only and is reused for all firewall actions.
            </p>
          </div>
        </div>
        <SudoInput value={sudoPassword} onChange={setSudoPassword} show={showPassword} onToggle={() => setShowPassword(!showPassword)} />
        <button
          onClick={() => fetchStatus()}
          disabled={!sudoPassword || loading}
          className="mt-3 w-full flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-white text-sm font-medium transition-colors"
        >
          {loading ? <Loader className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
          Load firewall state
        </button>
      </div>
    );
  }

  // ---- Main panel ----

  // Quick-add: which common ports are missing as ALLOW rules
  const isAllowed = (port: number) =>
    status.rules.some(
      (r) => /^ALLOW/i.test(r.action) && new RegExp(`^${port}(/(tcp|udp))?\\b`).test(r.to),
    );

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-3xl p-6 border border-zinc-200">
        {/* Status header */}
        <div className="flex items-start gap-3 mb-5 flex-wrap">
          {status.active ? (
            <ShieldCheck className="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" />
          ) : (
            <ShieldOff className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
          )}
          <div className="flex-1 min-w-0">
            <h3 className="text-base text-zinc-900 font-medium flex items-center gap-2">
              Firewall
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] uppercase tracking-wider border ${
                  status.active
                    ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                    : 'bg-amber-100 text-amber-700 border-amber-200'
                }`}
              >
                {status.active ? 'active' : 'inactive'}
              </span>
            </h3>
            <p className="text-xs text-zinc-500 mt-1">
              {status.active
                ? `Default policy: ${status.defaultIncoming} incoming · ${status.defaultOutgoing} outgoing`
                : 'No firewall rules are being enforced. The OS will accept any inbound connection (unless your VPS provider has its own firewall).'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchStatus()}
              disabled={loading}
              className="w-9 h-9 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-700 hover:text-zinc-900 flex items-center justify-center transition-colors disabled:opacity-40"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.8} />
            </button>
            <button
              onClick={toggleFirewall}
              disabled={!!busy}
              className={`px-4 py-2 rounded-full text-sm transition-colors disabled:opacity-40 ${
                status.active
                  ? 'bg-stone-100 hover:bg-red-100 border border-red-200 text-red-600'
                  : 'bg-orange-500 hover:bg-orange-400 text-white font-medium'
              }`}
            >
              {busy === 'enable' || busy === 'disable' ? (
                <Loader className="w-3.5 h-3.5 animate-spin inline mr-1" />
              ) : null}
              {status.active ? 'Disable' : 'Enable firewall'}
            </button>
          </div>
        </div>

        {/* Sudo input — sticky for the whole panel */}
        <SudoInput value={sudoPassword} onChange={setSudoPassword} show={showPassword} onToggle={() => setShowPassword(!showPassword)} />

        {/* Error display */}
        {error && (
          <div className="mt-3 bg-red-50 border border-red-200 rounded-2xl p-3 flex items-start gap-2 text-xs text-red-700">
            <XCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
            <span className="break-all">{error}</span>
            <button
              onClick={() => setError(null)}
              className="text-red-500 hover:text-red-700 ml-auto flex-shrink-0"
            >
              ×
            </button>
          </div>
        )}

        {/* Quick-add common ports */}
        <div className="mt-5">
          <p className="text-[10px] uppercase tracking-wider text-zinc-500 mb-2">Quick allow</p>
          <div className="flex flex-wrap gap-2">
            {COMMON_PORTS.map((p) => {
              const allowed = isAllowed(p.port);
              return (
                <button
                  key={p.port}
                  onClick={() => !allowed && addRule(p.port, 'tcp', 'allow')}
                  disabled={allowed || !!busy}
                  className={`px-4 py-2 rounded-full text-sm transition-colors flex items-center gap-2 ${
                    allowed
                      ? 'bg-emerald-100 border border-emerald-200 text-emerald-700 cursor-default'
                      : 'bg-stone-100 hover:bg-orange-100 border border-zinc-200 hover:border-orange-200 text-zinc-700 hover:text-orange-700 disabled:opacity-40'
                  }`}
                  title={allowed ? `Port ${p.port} is already allowed` : `Allow port ${p.port}/tcp`}
                >
                  {allowed && <CheckCircle2 className="w-3 h-3" />}
                  {!allowed && busy === `add-${p.port}` ? <Loader className="w-3 h-3 animate-spin" /> : null}
                  <span className="font-mono">{p.port}</span>
                  <span className="text-zinc-500">{p.label}</span>
                </button>
              );
            })}
            <button
              onClick={() => setShowAddForm(!showAddForm)}
              className="px-4 py-2 rounded-full text-sm bg-stone-100 hover:bg-stone-200 border border-dashed border-zinc-300 text-zinc-600 hover:text-zinc-900 flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3 h-3" />
              Custom rule
            </button>
          </div>
        </div>

        {/* Custom rule form */}
        {showAddForm && (
          <form
            onSubmit={submitCustomRule}
            className="mt-4 bg-stone-50 rounded-2xl p-4 border border-zinc-200 space-y-3"
          >
            <p className="text-[10px] uppercase tracking-wider text-zinc-500">Custom rule</p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <select
                value={newRule.action}
                onChange={(e) => setNewRule((r) => ({ ...r, action: e.target.value as any }))}
                className="bg-white rounded-full px-3 py-2 border border-zinc-200 text-zinc-900 text-xs outline-none"
              >
                <option value="allow">allow</option>
                <option value="deny">deny</option>
              </select>
              <input
                type="number"
                value={newRule.port}
                onChange={(e) => setNewRule((r) => ({ ...r, port: e.target.value }))}
                placeholder="port"
                min={1}
                max={65535}
                required
                className="bg-white rounded-full px-3 py-2 border border-zinc-200 text-zinc-900 text-xs font-mono outline-none"
              />
              <select
                value={newRule.protocol}
                onChange={(e) => setNewRule((r) => ({ ...r, protocol: e.target.value as any }))}
                className="bg-white rounded-full px-3 py-2 border border-zinc-200 text-zinc-900 text-xs outline-none"
              >
                <option value="tcp">tcp</option>
                <option value="udp">udp</option>
              </select>
              <input
                type="text"
                value={newRule.from}
                onChange={(e) => setNewRule((r) => ({ ...r, from: e.target.value }))}
                placeholder="from IP (optional)"
                className="bg-white rounded-full px-3 py-2 border border-zinc-200 text-zinc-900 text-xs font-mono outline-none"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={!newRule.port || !!busy}
                className="flex-1 px-4 py-2 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-white text-xs font-medium transition-colors"
              >
                Add rule
              </button>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 rounded-full bg-white border border-zinc-200 text-zinc-700 text-xs"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Rules table */}
      <div className="bg-white rounded-3xl border border-zinc-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between">
          <p className="text-base text-zinc-900 font-medium">
            Rules{' '}
            <span className="text-xs text-zinc-500 ml-1 tabular-nums">{status.rules.length}</span>
          </p>
          <p className="text-[10px] text-zinc-500">
            "Reachability" = can this backend connect from outside
          </p>
        </div>
        {status.rules.length === 0 ? (
          <div className="p-10 text-center text-sm text-zinc-500">
            No rules configured.
            {!status.active && ' Firewall is also inactive — everything is open.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-stone-50 text-zinc-600 text-xs uppercase tracking-wider border-b border-zinc-200">
                  <th className="text-left py-3 px-5 font-medium w-12">#</th>
                  <th className="text-left py-3 px-5 font-medium">Port / Service</th>
                  <th className="text-left py-3 px-5 font-medium">Action</th>
                  <th className="text-left py-3 px-5 font-medium">From</th>
                  <th className="text-left py-3 px-5 font-medium">Reachability</th>
                  <th className="text-right py-3 px-5 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {status.rules.map((rule) => {
                  const portMatch = rule.to.match(/^(\d+)/);
                  const portNum = portMatch ? parseInt(portMatch[1]) : null;
                  const isV6 = /\(v6\)/.test(rule.to);
                  const r = portNum ? reach[portNum] : undefined;
                  return (
                    <tr key={rule.number} className="border-t border-zinc-100 hover:bg-stone-50">
                      <td className="py-3.5 px-5 text-zinc-400 text-xs font-mono tabular-nums">
                        {rule.number}
                      </td>
                      <td className="py-3.5 px-5 font-mono text-zinc-900 text-xs">
                        {rule.to}
                        {isV6 && <span className="text-zinc-400 ml-1">IPv6</span>}
                      </td>
                      <td className="py-3.5 px-5">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wider border ${
                            /allow/i.test(rule.action)
                              ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                              : 'bg-red-100 text-red-700 border-red-200'
                          }`}
                        >
                          {rule.action}
                        </span>
                      </td>
                      <td className="py-3.5 px-5 text-zinc-600 text-xs font-mono">
                        {rule.from}
                      </td>
                      <td className="py-3.5 px-5">
                        {portNum && !isV6 ? (
                          r === undefined ? (
                            <button
                              onClick={() => checkReachability(portNum)}
                              className="text-[10px] text-zinc-500 hover:text-orange-500 transition-colors"
                            >
                              check
                            </button>
                          ) : r.reachable ? (
                            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-600">
                              <Wifi className="w-2.5 h-2.5" /> reachable ({r.ms}ms)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] text-amber-600">
                              <WifiOff className="w-2.5 h-2.5" /> blocked
                            </span>
                          )
                        ) : (
                          <span className="text-[10px] text-zinc-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => deleteRule(rule.number)}
                            disabled={!!busy}
                            className="w-8 h-8 rounded-full bg-stone-100 hover:bg-red-100 text-zinc-700 hover:text-red-600 flex items-center justify-center transition-colors disabled:opacity-40"
                            title="Delete rule"
                          >
                            {busy === `delete-${rule.number}` ? (
                              <Loader className="w-3 h-3 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.8} />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {installModal && (
        <InstallModal modal={installModal} onClose={() => setInstallModal(null)} outputRef={installOutputRef} />
      )}
    </div>
  );
}

/* ─────────────── Helpers ─────────────── */

function SudoInput({
  value,
  onChange,
  show,
  onToggle,
}: {
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex gap-2">
      <input
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="sudo password (blank if passwordless sudo)"
        className="flex-1 bg-white rounded-full px-5 py-2.5 border border-zinc-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-200 text-zinc-900 placeholder:text-zinc-400 outline-none text-sm"
      />
      <button
        type="button"
        onClick={onToggle}
        className="px-4 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-600 hover:text-zinc-900 text-xs transition-colors"
      >
        {show ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
}

function InstallModal({
  modal,
  onClose,
  outputRef,
}: {
  modal: { running: boolean; output: string; done: boolean; success: boolean | null };
  onClose: () => void;
  outputRef: React.RefObject<HTMLPreElement | null>;
}) {
  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-2xl flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between p-5 border-b border-zinc-200 flex-shrink-0">
          <h2 className="text-2xl font-semibold heading-italic text-zinc-900 flex items-center gap-2">
            <TerminalIcon className="w-5 h-5 text-orange-500" /> Installing UFW
          </h2>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-3 overflow-auto">
          <div className="flex items-center gap-2 text-xs">
            {modal.running ? (
              <>
                <Loader className="w-3 h-3 animate-spin text-orange-500" />
                <span className="text-zinc-700">Running…</span>
              </>
            ) : modal.success ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-600">Installed</span>
              </>
            ) : (
              <>
                <XCircle className="w-3.5 h-3.5 text-red-600" />
                <span className="text-red-600">Failed</span>
              </>
            )}
          </div>
          <pre
            ref={outputRef}
            className="bg-zinc-900 rounded-2xl border border-zinc-800 p-4 text-[11px] text-orange-300 font-mono overflow-auto max-h-[55vh] whitespace-pre-wrap"
          >
            {modal.output || '...'}
          </pre>
          {modal.done && (
            <button
              onClick={onClose}
              className="w-full px-5 py-3 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-900 text-sm transition-colors"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
