'use client';

import { Suspense, useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Plus, Play, Trash2, Eye, X, Loader, CheckCircle, AlertCircle, Clock, Wand2,
  Bell, ArrowUpRight,
} from 'lucide-react';
import { serversApi, deploymentsApi } from '../../api/client';
import NewDeploymentModal from '../../components/NewDeploymentModal';

interface EnvVar {
  key: string;
  value: string;
}

interface DeployForm {
  name: string;
  server_id: string;
  repo_url: string;
  branch: string;
  deploy_path: string;
  deploy_script: string;
  env_vars: EnvVar[];
}

const defaultForm: DeployForm = {
  name: '',
  server_id: '',
  repo_url: '',
  branch: 'main',
  deploy_path: '/var/www/app',
  deploy_script: '',
  env_vars: [],
};

const statusIcons: Record<string, React.ReactNode> = {
  idle: <Clock className="w-3 h-3 text-zinc-500" strokeWidth={1.8} />,
  deploying: <Loader className="w-3 h-3 text-orange-500 animate-spin" strokeWidth={1.8} />,
  success: <CheckCircle className="w-3 h-3 text-emerald-600" strokeWidth={1.8} />,
  failed: <AlertCircle className="w-3 h-3 text-red-600" strokeWidth={1.8} />,
};

const statusBadge: Record<string, string> = {
  idle: 'bg-stone-100 text-zinc-500 border border-zinc-200',
  deploying: 'bg-orange-100 text-orange-700 border border-orange-200 animate-pulse',
  success: 'bg-emerald-100 text-emerald-700 border border-emerald-200',
  failed: 'bg-red-100 text-red-700 border border-red-200',
};

const inputClass =
  'w-full bg-white rounded-full px-5 py-3 border border-zinc-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-200 text-zinc-900 placeholder:text-zinc-400 outline-none transition-colors';

const labelClass = 'block text-xs text-zinc-600 mb-2';

const SUB_TABS = ['All', 'Active', 'Idle', 'Failed'];

function DeploymentsContent() {
  const searchParams = useSearchParams();
  const [servers, setServers] = useState<any[]>([]);
  const [deployments, setDeployments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [showWizard, setShowWizard] = useState(false);
  const [form, setForm] = useState<DeployForm>({
    ...defaultForm,
    server_id: searchParams?.get('server') || '',
  });
  const [saving, setSaving] = useState(false);
  const [deploying, setDeploying] = useState<Record<string, boolean>>({});
  const [logsModal, setLogsModal] = useState<{ name: string; output: string } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('All');

  const load = () => {
    setLoading(true);
    deploymentsApi.list().then((r) => setDeployments(r.data)).finally(() => setLoading(false));
  };

  useEffect(() => {
    serversApi.list().then((r) => setServers(r.data));
    load();
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const env_vars = Object.fromEntries(
        form.env_vars.filter((e) => e.key).map((e) => [e.key, e.value]),
      );
      const payload = { ...form, env_vars };
      if (editingId) await deploymentsApi.update(editingId, payload);
      else await deploymentsApi.create(payload);
      setShowModal(false);
      load();
    } catch (e: any) {
      alert(e.response?.data?.error || e.message);
    } finally {
      setSaving(false);
    }
  };

  const deploy = async (id: string) => {
    setDeploying((p) => ({ ...p, [id]: true }));
    try {
      await deploymentsApi.deploy(id);
      load();
    } catch (e: any) {
      alert(e.response?.data?.error || e.message);
    } finally {
      setDeploying((p) => ({ ...p, [id]: false }));
      load();
    }
  };

  const del = async (id: string) => {
    if (!confirm('Delete deployment?')) return;
    await deploymentsApi.delete(id);
    load();
  };

  const openEdit = (dep: any) => {
    const envVars = Object.entries(dep.env_vars || {}).map(([key, value]) => ({
      key,
      value: value as string,
    }));
    setForm({
      name: dep.name,
      server_id: dep.server_id,
      repo_url: dep.repo_url || '',
      branch: dep.branch || 'main',
      deploy_path: dep.deploy_path || '',
      deploy_script: dep.deploy_script || '',
      env_vars: envVars,
    });
    setEditingId(dep.id);
    setShowModal(true);
  };

  const serverName = (id: string) => servers.find((s: any) => s.id === id)?.name || id;

  const addEnvVar = () =>
    setForm((p) => ({ ...p, env_vars: [...p.env_vars, { key: '', value: '' }] }));
  const updateEnvVar = (i: number, field: 'key' | 'value', val: string) =>
    setForm((p) => ({
      ...p,
      env_vars: p.env_vars.map((e, idx) => (idx === i ? { ...e, [field]: val } : e)),
    }));
  const removeEnvVar = (i: number) =>
    setForm((p) => ({ ...p, env_vars: p.env_vars.filter((_, idx) => idx !== i) }));

  const filtered = deployments.filter((d) => {
    if (activeTab === 'Active') return d.status === 'success' || d.status === 'deploying';
    if (activeTab === 'Idle') return d.status === 'idle';
    if (activeTab === 'Failed') return d.status === 'failed';
    return true;
  });

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-6 mb-8">
        <div className="flex flex-wrap items-end gap-8">
          <h1 className="text-3xl font-semibold heading-italic text-zinc-900">Deployments</h1>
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
          <button
            onClick={() => {
              setForm({ ...defaultForm });
              setEditingId(null);
              setShowModal(true);
            }}
            className="text-xs text-zinc-500 hover:text-zinc-900 transition-colors"
            title="Edit raw config — for editing existing deployments without templates"
          >
            advanced
          </button>
          <button
            onClick={() => setShowWizard(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-medium transition-colors"
          >
            <Wand2 className="w-4 h-4" strokeWidth={2} />
            New Deployment
          </button>
        </div>
      </div>

      {showWizard && (
        <NewDeploymentModal
          servers={servers}
          serverHost={servers[0]?.host || ''}
          onClose={() => setShowWizard(false)}
          onComplete={() => {
            load();
          }}
        />
      )}

      <div className="space-y-4">
        {loading ? (
          <div className="flex items-center justify-center h-32 text-zinc-500 text-sm">
            <Loader className="w-4 h-4 animate-spin mr-2 text-orange-500" />
            Loading
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-zinc-200 rounded-3xl p-14 text-center text-zinc-500 text-sm">
            No deployments configured yet
          </div>
        ) : (
          filtered.map((dep: any) => (
            <div
              key={dep.id}
              className="relative bg-white border border-zinc-200 rounded-3xl p-6 transition-colors hover:bg-stone-50"
            >
              <div className="flex gap-1.5 absolute top-5 right-5 z-10">
                <button className="w-6 h-6 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors" aria-label="Notify">
                  <Bell className="w-3 h-3" strokeWidth={1.8} />
                </button>
                <button
                  onClick={() => deploy(dep.id)}
                  className="w-6 h-6 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
                  aria-label="Open"
                >
                  <ArrowUpRight className="w-3 h-3" strokeWidth={1.8} />
                </button>
              </div>
              <div className="flex items-start justify-between flex-wrap gap-4 pr-16">
                <div className="flex-1 min-w-[260px]">
                  <div className="flex items-center gap-3 mb-2 flex-wrap">
                    <h3 className="text-xl text-zinc-900 font-medium">{dep.name}</h3>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${statusBadge[dep.status] || statusBadge.idle}`}
                    >
                      {statusIcons[dep.status]} {dep.status}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-zinc-500">
                    <span>
                      <span className="text-zinc-600 mr-1">Server</span>
                      {serverName(dep.server_id)}
                    </span>
                    {dep.repo_url && (
                      <span>
                        <span className="text-zinc-600 mr-1">Repo</span>
                        <span className="font-mono">{dep.repo_url}</span>
                      </span>
                    )}
                    <span>
                      <span className="text-zinc-600 mr-1">Branch</span>
                      {dep.branch || 'main'}
                    </span>
                    {dep.last_deployed && (
                      <span>
                        <span className="text-zinc-600 mr-1">Deployed</span>
                        {new Date(dep.last_deployed).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={() => deploy(dep.id)}
                    disabled={deploying[dep.id] || dep.status === 'deploying'}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-white text-xs font-medium transition-colors"
                  >
                    {deploying[dep.id] ? (
                      <Loader className="w-3 h-3 animate-spin" />
                    ) : (
                      <Play className="w-3 h-3" strokeWidth={2} />
                    )}
                    Deploy
                  </button>
                  {dep.last_output && (
                    <button
                      onClick={() => setLogsModal({ name: dep.name, output: dep.last_output })}
                      className="flex items-center gap-1 px-3 py-2 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-700 hover:text-zinc-900 text-xs transition-colors"
                    >
                      <Eye className="w-3 h-3" strokeWidth={1.8} /> Logs
                    </button>
                  )}
                  <button
                    onClick={() => openEdit(dep)}
                    className="px-3 py-2 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-700 hover:text-zinc-900 text-xs transition-colors"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => del(dep.id)}
                    className="w-8 h-8 rounded-full bg-stone-100 hover:bg-red-100 text-zinc-700 hover:text-red-600 flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.8} />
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
          <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between p-6 border-b border-zinc-200">
              <h2 className="text-2xl font-semibold heading-italic text-zinc-900">
                {editingId ? 'Edit Deployment' : 'New Deployment'}
              </h2>
              <button
                onClick={() => setShowModal(false)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Name *</label>
                  <input
                    className={inputClass}
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="My App"
                  />
                </div>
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
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Repository URL</label>
                  <input
                    className={`${inputClass} font-mono`}
                    value={form.repo_url}
                    onChange={(e) => setForm((p) => ({ ...p, repo_url: e.target.value }))}
                    placeholder="https://github.com/user/repo"
                  />
                </div>
                <div>
                  <label className={labelClass}>Branch</label>
                  <input
                    className={inputClass}
                    value={form.branch}
                    onChange={(e) => setForm((p) => ({ ...p, branch: e.target.value }))}
                    placeholder="main"
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>Deploy Path</label>
                <input
                  className={`${inputClass} font-mono`}
                  value={form.deploy_path}
                  onChange={(e) => setForm((p) => ({ ...p, deploy_path: e.target.value }))}
                  placeholder="/var/www/app"
                />
              </div>
              <div>
                <label className={labelClass}>Deploy Script</label>
                <textarea
                  className={`${inputClass} font-mono text-xs resize-none rounded-2xl`}
                  rows={4}
                  value={form.deploy_script}
                  onChange={(e) => setForm((p) => ({ ...p, deploy_script: e.target.value }))}
                  placeholder="npm install && npm run build && pm2 restart app"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className={labelClass}>Environment Variables</label>
                  <button
                    onClick={addEnvVar}
                    className="text-xs text-orange-600 hover:text-orange-500 transition-colors"
                  >
                    + Add
                  </button>
                </div>
                <div className="space-y-2">
                  {form.env_vars.map((env, i) => (
                    <div key={i} className="flex gap-2">
                      <input
                        className={`${inputClass} font-mono text-xs flex-1 py-2`}
                        value={env.key}
                        onChange={(e) => updateEnvVar(i, 'key', e.target.value)}
                        placeholder="KEY"
                      />
                      <input
                        className={`${inputClass} font-mono text-xs flex-1 py-2`}
                        value={env.value}
                        onChange={(e) => updateEnvVar(i, 'value', e.target.value)}
                        placeholder="value"
                      />
                      <button
                        onClick={() => removeEnvVar(i)}
                        className="w-8 h-8 rounded-full bg-stone-100 hover:bg-red-100 text-zinc-600 hover:text-red-600 flex items-center justify-center transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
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
                disabled={saving || !form.name || !form.server_id}
                className="px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-white text-sm font-medium transition-colors"
              >
                {saving ? 'Saving…' : editingId ? 'Update' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Logs Modal */}
      {logsModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-3xl flex flex-col max-h-[80vh]">
            <div className="flex items-center justify-between p-5 border-b border-zinc-200">
              <div>
                <p className="text-xs text-zinc-500 mb-1">Deployment Log</p>
                <h2 className="text-base font-medium text-zinc-900">{logsModal.name}</h2>
              </div>
              <button
                onClick={() => setLogsModal(null)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-5">
              <pre className="text-xs text-orange-300 font-mono whitespace-pre-wrap bg-zinc-900 rounded-2xl p-4">
                {logsModal.output || '(no output)'}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function DeploymentsPage() {
  return (
    <Suspense fallback={<div className="text-zinc-500 text-sm p-6">Loading…</div>}>
      <DeploymentsContent />
    </Suspense>
  );
}
