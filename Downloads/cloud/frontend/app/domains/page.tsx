'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  Plus, Globe, X, Loader, Shield, CheckCircle, Code, Bell, ArrowUpRight,
} from 'lucide-react';
import { serversApi, domainsApi, dockerApi } from '../../api/client';
import NginxSetupPanel from '../../components/NginxSetupPanel';

interface DomainForm {
  server_id: string;
  domain: string;
  target_port: string;
  ssl_email: string;
}

const defaultForm: DomainForm = {
  server_id: '',
  domain: '',
  target_port: '3000',
  ssl_email: '',
};

const inputClass =
  'w-full bg-white rounded-full px-5 py-3 border border-zinc-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-200 text-zinc-900 placeholder:text-zinc-400 outline-none transition-colors';

const labelClass = 'block text-xs text-zinc-600 mb-2';

const SUB_TABS = ['All', 'SSL', 'Pending'];

export default function DomainsPage() {
  const [servers, setServers] = useState<any[]>([]);
  const [domains, setDomains] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<DomainForm>(defaultForm);
  const [saving, setSaving] = useState(false);
  const [actionLoading, setActionLoading] = useState<Record<string, string>>({});
  const [nginxModal, setNginxModal] = useState<{ domain: string; config: string } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('All');
  const [selectedServerId, setSelectedServerId] = useState<string>('');
  const [containers, setContainers] = useState<any[]>([]);
  const [sudoModal, setSudoModal] = useState<{
    domainId: string;
    action: 'apply' | 'ssl';
    password: string;
    show: boolean;
    output?: string;
    success?: boolean;
    error?: string;
  } | null>(null);
  const [dnsCheck, setDnsCheck] = useState<{ a: string[]; aaaa: string[] } | null>(null);

  const load = () => {
    setLoading(true);
    domainsApi.list().then((r) => setDomains(r.data)).finally(() => setLoading(false));
  };

  useEffect(() => {
    serversApi.list().then((r) => {
      setServers(r.data);
      if (r.data.length > 0 && !selectedServerId) setSelectedServerId(r.data[0].id);
    });
    load();
  }, []);

  // Refresh container list when the selected server changes — used for port autocomplete
  useEffect(() => {
    if (!selectedServerId) {
      setContainers([]);
      return;
    }
    dockerApi.listContainers(selectedServerId).then((r) => setContainers(r.data)).catch(() => setContainers([]));
  }, [selectedServerId]);

  // Build a list of "container:hostPort" suggestions from published ports
  const portSuggestions = useMemo(() => {
    const out: Array<{ label: string; port: string }> = [];
    for (const c of containers) {
      const ports: string = c.ports || '';
      // Format like "0.0.0.0:8082->80/tcp, [::]:8082->80/tcp"
      const matches = Array.from(ports.matchAll(/:(\d+)->(\d+)\/(tcp|udp)/g));
      const seen = new Set<string>();
      for (const m of matches) {
        const hostPort = m[1];
        if (seen.has(hostPort)) continue;
        seen.add(hostPort);
        out.push({ label: `${c.name} (${hostPort}→${m[2]})`, port: hostPort });
      }
    }
    return out;
  }, [containers]);

  const save = async () => {
    setSaving(true);
    try {
      const payload = { ...form, target_port: parseInt(form.target_port) || 3000 };
      if (editingId) await domainsApi.update(editingId, payload);
      else await domainsApi.create(payload);
      setShowModal(false);
      load();
    } catch (e: any) {
      alert(e.response?.data?.error || e.message);
    } finally {
      setSaving(false);
    }
  };

  const del = async (id: string) => {
    if (!confirm('Delete domain?')) return;
    await domainsApi.delete(id);
    load();
  };

  const applyNginx = (id: string) => {
    setSudoModal({ domainId: id, action: 'apply', password: '', show: false });
    setDnsCheck(null);
  };

  const enableSSL = (id: string) => {
    setSudoModal({ domainId: id, action: 'ssl', password: '', show: false });
    setDnsCheck(null);
    // Pre-fetch DNS so we can warn before running certbot
    const dom = domains.find((d: any) => d.id === id);
    if (dom?.domain) {
      domainsApi.dnsLookup(dom.domain).then((r) => setDnsCheck(r.data)).catch(() => setDnsCheck(null));
    }
  };

  const submitSudoAction = async () => {
    if (!sudoModal) return;
    const { domainId, action, password } = sudoModal;
    setActionLoading((p) => ({ ...p, [domainId]: action === 'apply' ? 'nginx' : 'ssl' }));
    setSudoModal((m) => (m ? { ...m, output: undefined, success: undefined, error: undefined } : null));
    try {
      const r =
        action === 'apply'
          ? await domainsApi.applyNginx(domainId, password || undefined)
          : await domainsApi.enableSSL(domainId, password || undefined);
      setSudoModal((m) =>
        m ? { ...m, output: r.data.output, success: r.data.success } : null,
      );
      if (r.data.success) load();
    } catch (e: any) {
      setSudoModal((m) =>
        m
          ? {
              ...m,
              success: false,
              error: e?.response?.data?.error || e?.message || 'Request failed',
            }
          : null,
      );
    } finally {
      setActionLoading((p) => ({ ...p, [domainId]: '' }));
    }
  };

  // Translate common certbot/nginx errors into a one-line, actionable hint
  const diagnoseError = (out: string): string | null => {
    if (!out) return null;
    if (/timeout|connection refused|connection reset/i.test(out))
      return 'Server is not reachable from the internet on port 80. Open the port in your VPS firewall (e.g. `sudo ufw allow 80`) or your cloud provider security group.';
    if (/dns problem|nxdomain|no [a-z]+ records/i.test(out))
      return 'DNS for this domain does not resolve. Verify the A record points to your server and wait for propagation (~5 min).';
    if (/unauthorized.*invalid response|404 not found.*acme-challenge/i.test(out))
      return 'Certbot ran but Let\'s Encrypt could not reach your server. Either DNS points elsewhere, or another nginx server block is intercepting requests on port 80.';
    if (/too many certificates|rate ?limit/i.test(out))
      return 'Let\'s Encrypt rate limit hit (5 certs per domain per week). Try again later, or use --staging to test.';
    if (/sudo: a password is required|sudo: a terminal is required/i.test(out))
      return 'Sudo password was rejected or not provided. Re-enter it above.';
    if (/permission denied/i.test(out))
      return 'The SSH user does not have permission. Make sure the sudo password is correct, or grant the user passwordless sudo for certbot/nginx.';
    if (/server_name .* not found|no server block/i.test(out))
      return 'Apply the nginx config first (above) before enabling SSL — certbot --nginx needs an existing server block.';
    if (/certbot.*command not found|nginx.*command not found/i.test(out))
      return 'certbot or nginx is not installed. Use the setup panel above to install them.';
    if (/syntax is ok.*test failed|nginx: configuration file.*test failed/i.test(out))
      return 'nginx config test failed. Open the generated config in the row to inspect, or check `sudo nginx -t` on the server.';
    return null;
  };

  const serverName = (id: string) => servers.find((s: any) => s.id === id)?.name || id;

  const statusBadge: Record<string, string> = {
    pending: 'bg-stone-100 text-zinc-500 border border-zinc-200',
    applied: 'bg-emerald-100 text-emerald-700 border border-emerald-200',
    error: 'bg-red-100 text-red-700 border border-red-200',
  };

  const filtered = domains.filter((d) => {
    if (activeTab === 'SSL') return d.ssl_enabled;
    if (activeTab === 'Pending') return d.status === 'pending';
    return true;
  });

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-6 mb-8">
        <div className="flex flex-wrap items-end gap-8">
          <h1 className="text-3xl font-semibold heading-italic text-zinc-900">Domains</h1>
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
          <select
            value={selectedServerId}
            onChange={(e) => setSelectedServerId(e.target.value)}
            className="bg-white rounded-full px-5 py-2.5 border border-zinc-200 focus:border-orange-500 text-zinc-900 outline-none text-sm"
          >
            <option value="">Select server…</option>
            {servers.map((s: any) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.host})
              </option>
            ))}
          </select>
          <button
            onClick={() => {
              setForm({ ...defaultForm, server_id: selectedServerId });
              setEditingId(null);
              setShowModal(true);
            }}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-medium transition-colors"
          >
            <Plus className="w-4 h-4" strokeWidth={2} />
            Add Domain
          </button>
        </div>
      </div>

      {selectedServerId && <NginxSetupPanel serverId={selectedServerId} />}

      <div className="space-y-4">
        {loading ? (
          <div className="flex items-center justify-center h-32 text-zinc-500 text-sm">
            <Loader className="w-4 h-4 animate-spin mr-2 text-orange-500" />
            Loading
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-zinc-200 rounded-3xl p-14 text-center text-zinc-500">
            <Globe className="w-10 h-10 mx-auto mb-4 text-orange-300" strokeWidth={1.5} />
            <p className="text-sm">No domains configured yet</p>
          </div>
        ) : (
          filtered.map((dom: any) => (
            <div
              key={dom.id}
              className="relative bg-white border border-zinc-200 rounded-3xl p-6 transition-colors hover:bg-stone-50"
            >
              <div className="flex gap-1.5 absolute top-5 right-5 z-10">
                <button className="w-6 h-6 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors" aria-label="Notify">
                  <Bell className="w-3 h-3" strokeWidth={1.8} />
                </button>
                <a
                  href={`https://${dom.domain}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-6 h-6 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
                  aria-label="Open"
                >
                  <ArrowUpRight className="w-3 h-3" strokeWidth={1.8} />
                </a>
              </div>
              <div className="flex items-start justify-between flex-wrap gap-4 pr-16">
                <div className="flex-1 min-w-[260px]">
                  <div className="flex items-center gap-3 mb-2 flex-wrap">
                    <Globe className="w-4 h-4 text-orange-500" strokeWidth={1.8} />
                    <h3 className="text-xl text-zinc-900 font-medium">{dom.domain}</h3>
                    <span
                      className={`inline-flex items-center rounded-full px-3 py-1 text-xs ${statusBadge[dom.status] || statusBadge.pending}`}
                    >
                      {dom.status}
                    </span>
                    {dom.ssl_enabled ? (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs">
                        <Shield className="w-2.5 h-2.5" strokeWidth={2} /> SSL
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-3 py-1 rounded-full bg-stone-100 text-zinc-500 border border-zinc-200 text-xs">
                        No SSL
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-5 text-xs text-zinc-500 flex-wrap">
                    <span>
                      <span className="text-zinc-600 mr-1">Server</span>
                      {serverName(dom.server_id)}
                    </span>
                    <span>
                      <span className="text-zinc-600 mr-1">Port</span>
                      <span className="tabular-nums">{dom.target_port}</span>
                    </span>
                    {dom.ssl_email && (
                      <span>
                        <span className="text-zinc-600 mr-1">SSL</span>
                        {dom.ssl_email}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={() =>
                      setNginxModal({ domain: dom.domain, config: dom.nginx_config || '' })
                    }
                    className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-700 hover:text-zinc-900 text-xs transition-colors"
                  >
                    <Code className="w-3 h-3" strokeWidth={1.8} /> Config
                  </button>
                  <button
                    onClick={() => applyNginx(dom.id)}
                    disabled={!!actionLoading[dom.id]}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-white text-xs font-medium transition-colors"
                  >
                    {actionLoading[dom.id] === 'nginx' ? (
                      <Loader className="w-3 h-3 animate-spin" />
                    ) : (
                      <CheckCircle className="w-3 h-3" strokeWidth={2} />
                    )}
                    Apply Nginx
                  </button>
                  <button
                    onClick={() => enableSSL(dom.id)}
                    disabled={!!actionLoading[dom.id] || dom.ssl_enabled}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-700 hover:text-zinc-900 disabled:opacity-40 text-xs transition-colors"
                  >
                    {actionLoading[dom.id] === 'ssl' ? (
                      <Loader className="w-3 h-3 animate-spin" />
                    ) : (
                      <Shield className="w-3 h-3" strokeWidth={1.8} />
                    )}
                    Enable SSL
                  </button>
                  <button
                    onClick={() => del(dom.id)}
                    className="w-8 h-8 rounded-full bg-stone-100 hover:bg-red-100 text-zinc-700 hover:text-red-600 flex items-center justify-center transition-colors"
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={1.8} />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Form Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-lg">
            <div className="flex items-center justify-between p-6 border-b border-zinc-200">
              <h2 className="text-2xl font-semibold heading-italic text-zinc-900">Add Domain</h2>
              <button
                onClick={() => setShowModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-5">
              <div>
                <label className={labelClass}>Server *</label>
                <select
                  className={inputClass}
                  value={form.server_id}
                  onChange={(e) => setForm((p) => ({ ...p, server_id: e.target.value }))}
                >
                  <option value="">Select server…</option>
                  {servers.map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Domain *</label>
                <input
                  className={`${inputClass} font-mono`}
                  value={form.domain}
                  onChange={(e) => setForm((p) => ({ ...p, domain: e.target.value }))}
                  placeholder="example.com"
                />
              </div>
              <div>
                <label className={labelClass}>
                  Target Port *
                  {portSuggestions.length > 0 && (
                    <span className="text-zinc-400 ml-2 normal-case">
                      (running containers below)
                    </span>
                  )}
                </label>
                <input
                  list="port-suggestions"
                  className={inputClass}
                  value={form.target_port}
                  onChange={(e) => setForm((p) => ({ ...p, target_port: e.target.value }))}
                  placeholder="3000"
                />
                <datalist id="port-suggestions">
                  {portSuggestions.map((s, i) => (
                    <option key={i} value={s.port}>
                      {s.label}
                    </option>
                  ))}
                </datalist>
                {portSuggestions.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {portSuggestions.slice(0, 5).map((s, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, target_port: s.port }))}
                        className="px-2.5 py-0.5 rounded-full bg-stone-100 hover:bg-orange-100 border border-zinc-200 hover:border-orange-200 text-zinc-600 hover:text-orange-700 text-[10px] font-mono transition-colors"
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label className={labelClass}>SSL Email (Let&apos;s Encrypt)</label>
                <input
                  type="email"
                  className={inputClass}
                  value={form.ssl_email}
                  onChange={(e) => setForm((p) => ({ ...p, ssl_email: e.target.value }))}
                  placeholder="admin@example.com"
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
                disabled={saving || !form.server_id || !form.domain || !form.target_port}
                className="px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-white text-sm font-medium transition-colors"
              >
                {saving ? 'Adding…' : 'Add Domain'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Nginx Config Modal */}
      {nginxModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-2xl">
            <div className="flex items-center justify-between p-5 border-b border-zinc-200">
              <div>
                <p className="text-xs text-zinc-500 mb-1">Nginx Config</p>
                <h2 className="text-base font-medium text-zinc-900">{nginxModal.domain}</h2>
              </div>
              <button
                onClick={() => setNginxModal(null)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5">
              <pre className="bg-zinc-900 rounded-2xl border border-zinc-800 p-4 text-xs text-orange-300/90 font-mono overflow-auto max-h-96">
                {nginxModal.config || '(no config generated)'}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* Sudo password prompt for apply / SSL */}
      {sudoModal && (() => {
        const dom = domains.find((d: any) => d.id === sudoModal.domainId);
        const server = servers.find((s: any) => s.id === dom?.server_id);
        const isSSL = sudoModal.action === 'ssl';
        const isLoading = actionLoading[sudoModal.domainId];
        const expectedIp = server?.host;
        const dnsMatches =
          dnsCheck && expectedIp ? dnsCheck.a.includes(expectedIp) : null;
        return (
          <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-lg">
              <div className="flex items-center justify-between p-5 border-b border-zinc-200">
                <div>
                  <h2 className="text-2xl font-semibold heading-italic text-zinc-900">
                    {isSSL ? 'Enable SSL' : 'Apply nginx config'}
                  </h2>
                  <p className="text-xs text-zinc-500 mt-1 font-mono">{dom?.domain}</p>
                </div>
                <button
                  onClick={() => setSudoModal(null)}
                  className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4">
                {isSSL && (
                  <div
                    className={`rounded-2xl border p-3 text-xs ${
                      dnsCheck === null
                        ? 'bg-stone-50 border-zinc-200 text-zinc-500'
                        : dnsMatches
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-amber-50 border-amber-200 text-amber-700'
                    }`}
                  >
                    <p className="font-medium mb-1">DNS check</p>
                    {dnsCheck === null ? (
                      <p>Looking up <code>{dom?.domain}</code>…</p>
                    ) : dnsCheck.a.length === 0 ? (
                      <p>
                        <code>{dom?.domain}</code> has no A record yet. Point it to{' '}
                        <code>{expectedIp}</code> at your DNS provider before enabling SSL.
                      </p>
                    ) : dnsMatches ? (
                      <p>
                        <code>{dom?.domain}</code> resolves to <code>{expectedIp}</code> ✓
                      </p>
                    ) : (
                      <p>
                        <code>{dom?.domain}</code> resolves to{' '}
                        <code>{dnsCheck.a.join(', ')}</code> but the server is at{' '}
                        <code>{expectedIp}</code>. Let's Encrypt will fail until DNS matches.
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <label className={labelClass}>
                    Sudo password{' '}
                    <span className="text-zinc-400">(blank if passwordless sudo)</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type={sudoModal.show ? 'text' : 'password'}
                      value={sudoModal.password}
                      onChange={(e) =>
                        setSudoModal((m) => (m ? { ...m, password: e.target.value } : null))
                      }
                      placeholder="••••••••"
                      autoFocus
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => setSudoModal((m) => (m ? { ...m, show: !m.show } : null))}
                      className="px-4 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-600 hover:text-zinc-900 text-xs"
                    >
                      {sudoModal.show ? 'hide' : 'show'}
                    </button>
                  </div>
                </div>

                <button
                  onClick={submitSudoAction}
                  disabled={!!isLoading}
                  className="w-full px-5 py-3 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2"
                >
                  {isLoading ? (
                    <>
                      <Loader className="w-4 h-4 animate-spin" />
                      {isSSL ? 'Issuing certificate (up to 3 min)…' : 'Applying config…'}
                    </>
                  ) : sudoModal.output !== undefined ? (
                    <>{isSSL ? 'Retry SSL' : 'Retry apply'}</>
                  ) : (
                    <>{isSSL ? 'Enable SSL' : 'Apply config'}</>
                  )}
                </button>

                {/* Inline result: success or failure with full output */}
                {(sudoModal.output !== undefined || sudoModal.error) && (
                  <div
                    className={`rounded-2xl border p-4 space-y-3 ${
                      sudoModal.success
                        ? 'bg-emerald-50 border-emerald-200'
                        : 'bg-red-50 border-red-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-sm">
                      {sudoModal.success ? (
                        <>
                          <CheckCircle className="w-4 h-4 text-emerald-600" />
                          <span className="text-emerald-700 font-medium">
                            {isSSL ? 'SSL certificate issued' : 'Config applied'}
                          </span>
                        </>
                      ) : (
                        <>
                          <X className="w-4 h-4 text-red-600" />
                          <span className="text-red-700 font-medium">
                            {isSSL ? 'Could not issue certificate' : 'Could not apply config'}
                          </span>
                        </>
                      )}
                    </div>

                    {!sudoModal.success && (() => {
                      const hint = diagnoseError(sudoModal.output || sudoModal.error || '');
                      return hint ? (
                        <div className="bg-amber-50 rounded-xl p-3 text-xs text-amber-700 border border-amber-200">
                          <span className="text-amber-800 font-medium">Likely cause: </span>
                          {hint}
                        </div>
                      ) : null;
                    })()}

                    {(sudoModal.output || sudoModal.error) && (
                      <pre className="bg-zinc-900 rounded-xl border border-zinc-800 p-3 text-[10px] text-orange-300 font-mono max-h-64 overflow-auto whitespace-pre-wrap break-all">
                        {sudoModal.output || sudoModal.error}
                      </pre>
                    )}

                    {sudoModal.success && (
                      <button
                        onClick={() => setSudoModal(null)}
                        className="w-full px-5 py-2.5 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-900 text-sm transition-colors"
                      >
                        Close
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
