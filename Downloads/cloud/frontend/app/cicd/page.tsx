'use client';

import { useState, useEffect } from 'react';
import { Plus, X, Loader, GripVertical, Trash2 } from 'lucide-react';
import { serversApi, cicdApi } from '../../api/client';
import PipelineCard from '../../components/PipelineCard';

const STEP_TYPES = [
  { value: 'git_pull', label: 'Git Pull' },
  { value: 'npm_install', label: 'NPM Install' },
  { value: 'npm_build', label: 'NPM Build' },
  { value: 'run_command', label: 'Run Command' },
  { value: 'docker_build', label: 'Docker Build' },
  { value: 'docker_push', label: 'Docker Push' },
  { value: 'restart_service', label: 'Restart Service' },
  { value: 'notify', label: 'Notify' },
];

interface Step {
  id: string;
  type: string;
  config: Record<string, string>;
}

interface PipelineForm {
  name: string;
  server_id: string;
  trigger_type: string;
  steps: Step[];
}

const defaultForm: PipelineForm = {
  name: '',
  server_id: '',
  trigger_type: 'manual',
  steps: [],
};

const inputClass =
  'w-full bg-white rounded-full px-5 py-3 border border-zinc-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-200 text-zinc-900 placeholder:text-zinc-400 outline-none transition-colors';

const labelClass = 'block text-xs text-zinc-600 mb-2';

const SUB_TABS = ['All', 'Running', 'Idle', 'Failed'];

function StepConfigFields({
  step,
  onChange,
}: {
  step: Step;
  onChange: (config: Record<string, string>) => void;
}) {
  const cfg = step.config || {};
  const update = (key: string, val: string) => onChange({ ...cfg, [key]: val });

  const stepInputClass =
    'mt-2 w-full bg-white rounded-full border border-zinc-200 px-3 py-2 text-xs text-zinc-900 font-mono focus:border-orange-500 focus:ring-1 focus:ring-orange-200 outline-none';

  switch (step.type) {
    case 'git_pull':
      return (
        <input
          className={stepInputClass}
          value={cfg.branch || 'main'}
          onChange={(e) => update('branch', e.target.value)}
          placeholder="branch (default: main)"
        />
      );
    case 'run_command':
      return (
        <input
          className={stepInputClass}
          value={cfg.command || ''}
          onChange={(e) => update('command', e.target.value)}
          placeholder="command to run"
        />
      );
    case 'docker_build':
    case 'docker_push':
      return (
        <input
          className={stepInputClass}
          value={cfg.tag || ''}
          onChange={(e) => update('tag', e.target.value)}
          placeholder="image:tag"
        />
      );
    case 'restart_service':
      return (
        <input
          className={stepInputClass}
          value={cfg.service || ''}
          onChange={(e) => update('service', e.target.value)}
          placeholder="service name"
        />
      );
    case 'notify':
      return (
        <input
          className={stepInputClass}
          value={cfg.message || ''}
          onChange={(e) => update('message', e.target.value)}
          placeholder="notification message"
        />
      );
    default:
      return null;
  }
}

export default function CICDPage() {
  const [servers, setServers] = useState<any[]>([]);
  const [pipelines, setPipelines] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<PipelineForm>(defaultForm);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [runsModal, setRunsModal] = useState<{ id: string; name: string } | null>(null);
  const [runs, setRuns] = useState<any[]>([]);
  const [runLogModal, setRunLogModal] = useState<{ id: string; output: string } | null>(null);
  const [activeTab, setActiveTab] = useState('All');

  const load = () => {
    setLoading(true);
    cicdApi.list().then((r) => setPipelines(r.data)).finally(() => setLoading(false));
  };

  useEffect(() => {
    serversApi.list().then((r) => setServers(r.data));
    load();
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      if (editingId) await cicdApi.update(editingId, form);
      else await cicdApi.create(form);
      setShowModal(false);
      load();
    } catch (e: any) {
      alert(e.response?.data?.error || e.message);
    } finally {
      setSaving(false);
    }
  };

  const runPipeline = async (id: string) => {
    try {
      await cicdApi.run(id);
      setTimeout(load, 1000);
    } catch (e: any) {
      alert(e.response?.data?.error || e.message);
    }
  };

  const del = async (id: string) => {
    if (!confirm('Delete pipeline?')) return;
    await cicdApi.delete(id);
    load();
  };

  const viewRuns = async (id: string) => {
    const pipeline = pipelines.find((p: any) => p.id === id);
    setRunsModal({ id, name: pipeline?.name || id });
    const r = await cicdApi.runs(id);
    setRuns(r.data);
  };

  const addStep = (type: string) => {
    const step: Step = {
      id: Math.random().toString(36).slice(2),
      type,
      config: {},
    };
    setForm((p) => ({ ...p, steps: [...p.steps, step] }));
  };

  const removeStep = (id: string) =>
    setForm((p) => ({ ...p, steps: p.steps.filter((s) => s.id !== id) }));
  const updateStepConfig = (id: string, config: Record<string, string>) =>
    setForm((p) => ({ ...p, steps: p.steps.map((s) => (s.id === id ? { ...s, config } : s)) }));

  const serverName = (id: string) => servers.find((s: any) => s.id === id)?.name || id;

  const statusColors: Record<string, string> = {
    idle: 'text-zinc-500',
    running: 'text-orange-500',
    success: 'text-emerald-600',
    failed: 'text-red-600',
  };

  const filtered = pipelines.filter((p) => {
    if (activeTab === 'Running') return p.status === 'running';
    if (activeTab === 'Idle') return p.status === 'idle';
    if (activeTab === 'Failed') return p.status === 'failed';
    return true;
  });

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-6 mb-8">
        <div className="flex flex-wrap items-end gap-8">
          <h1 className="text-3xl font-semibold heading-italic text-zinc-900">CI / CD</h1>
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
        <button
          onClick={() => {
            setForm(defaultForm);
            setEditingId(null);
            setShowModal(true);
          }}
          className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-medium transition-colors"
        >
          <Plus className="w-4 h-4" strokeWidth={2} />
          New Pipeline
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-32 text-zinc-500 text-sm">
          <Loader className="w-4 h-4 animate-spin mr-2 text-orange-500" />
          Loading
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-zinc-200 rounded-3xl p-14 text-center text-zinc-500 text-sm">
          No pipelines yet. Create one to get started.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((p: any) => (
            <PipelineCard
              key={p.id}
              pipeline={p}
              serverName={serverName(p.server_id)}
              onRun={runPipeline}
              onDelete={del}
              onViewRuns={viewRuns}
            />
          ))}
        </div>
      )}

      {/* Pipeline Form Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between p-6 border-b border-zinc-200">
              <h2 className="text-2xl font-semibold heading-italic text-zinc-900">
                {editingId ? 'Edit Pipeline' : 'New Pipeline'}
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
                  <label className={labelClass}>Pipeline Name *</label>
                  <input
                    className={inputClass}
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Deploy API"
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
              <div>
                <label className={labelClass}>Trigger Type</label>
                <select
                  className={inputClass}
                  value={form.trigger_type}
                  onChange={(e) => setForm((p) => ({ ...p, trigger_type: e.target.value }))}
                >
                  <option value="manual">Manual</option>
                  <option value="webhook">Webhook</option>
                  <option value="schedule">Schedule</option>
                </select>
              </div>

              {/* Step Builder */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <label className="text-xs text-zinc-600">Pipeline Steps</label>
                  <select
                    className="bg-stone-50 rounded-full border border-zinc-200 px-3 py-2 text-xs text-zinc-900 focus:border-orange-500 outline-none"
                    onChange={(e) => {
                      if (e.target.value) {
                        addStep(e.target.value);
                        e.target.value = '';
                      }
                    }}
                    defaultValue=""
                  >
                    <option value="">+ Add Step</option>
                    {STEP_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                {form.steps.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-zinc-300 p-5 text-center text-xs text-zinc-500">
                    No steps added. Use the dropdown above to add steps.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {form.steps.map((step, i) => (
                      <div key={step.id} className="bg-stone-50 rounded-2xl p-3 border border-zinc-200">
                        <div className="flex items-center gap-2">
                          <GripVertical className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.8} />
                          <span className="text-xs text-orange-600 w-6 text-center tabular-nums">
                            {String(i + 1).padStart(2, '0')}
                          </span>
                          <span className="text-sm text-zinc-900 flex-1">
                            {STEP_TYPES.find((t) => t.value === step.type)?.label || step.type}
                          </span>
                          <button
                            onClick={() => removeStep(step.id)}
                            className="text-zinc-500 hover:text-red-600 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.8} />
                          </button>
                        </div>
                        <StepConfigFields
                          step={step}
                          onChange={(config) => updateStepConfig(step.id, config)}
                        />
                      </div>
                    ))}
                  </div>
                )}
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
                {saving ? 'Saving…' : editingId ? 'Update Pipeline' : 'Create Pipeline'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Run History Modal */}
      {runsModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-2xl max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between p-5 border-b border-zinc-200">
              <div>
                <p className="text-xs text-zinc-500 mb-1">Run History</p>
                <h2 className="text-base font-medium text-zinc-900">{runsModal.name}</h2>
              </div>
              <button
                onClick={() => setRunsModal(null)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto">
              {runs.length === 0 ? (
                <div className="flex items-center justify-center h-24 text-zinc-500 text-sm">
                  No runs yet
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-stone-50 text-zinc-600 text-xs uppercase tracking-wider border-b border-zinc-200">
                      <th className="text-left py-3 px-5 font-medium">Status</th>
                      <th className="text-left py-3 px-5 font-medium">Started</th>
                      <th className="text-left py-3 px-5 font-medium">Finished</th>
                      <th className="text-right py-3 px-5 font-medium">Logs</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((run: any) => {
                      const duration = run.finished_at
                        ? Math.round(
                            (new Date(run.finished_at).getTime() -
                              new Date(run.started_at).getTime()) /
                              1000,
                          )
                        : null;
                      return (
                        <tr
                          key={run.id}
                          className="border-t border-zinc-100 hover:bg-stone-50 transition-colors"
                        >
                          <td className="py-3 px-5">
                            <span
                              className={`text-xs uppercase tracking-wider ${statusColors[run.status] || 'text-zinc-600'}`}
                            >
                              {run.status}
                            </span>
                          </td>
                          <td className="py-3 px-5 text-zinc-600">
                            {new Date(run.started_at).toLocaleString()}
                          </td>
                          <td className="py-3 px-5 text-zinc-600 tabular-nums">
                            {run.finished_at ? `${duration}s` : 'running…'}
                          </td>
                          <td className="py-3 px-5 text-right">
                            <button
                              onClick={() =>
                                setRunLogModal({ id: run.id, output: run.output || '' })
                              }
                              className="text-xs text-orange-600 hover:text-orange-500 transition-colors"
                            >
                              View
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Run Log Modal */}
      {runLogModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-3xl flex flex-col max-h-[80vh]">
            <div className="flex items-center justify-between p-5 border-b border-zinc-200">
              <div>
                <p className="text-xs text-zinc-500 mb-1">Output</p>
                <h2 className="text-base font-medium text-zinc-900">Run Log</h2>
              </div>
              <button
                onClick={() => setRunLogModal(null)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-5">
              <pre className="text-xs text-orange-300 font-mono whitespace-pre-wrap bg-zinc-900 rounded-2xl p-4">
                {runLogModal.output || '(no output)'}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
