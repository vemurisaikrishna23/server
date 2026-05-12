'use client';

import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  X, ChevronLeft, Play, Sparkles, Loader, CheckCircle2, XCircle,
  ExternalLink, Copy, GitBranch, Rocket, Wand2, RefreshCw,
} from 'lucide-react';
import {
  DEPLOY_TEMPLATES,
  DeploymentTemplate,
  defaultName,
  suggestDeployPath,
} from './deploymentTemplates';
import { deploymentsApi } from '../api/client';

function getBackendUrl(): string {
  if (typeof window === 'undefined') return '';
  const envUrl = process.env.NEXT_PUBLIC_BACKEND_URL;
  if (envUrl) return envUrl;
  return `${window.location.protocol}//${window.location.hostname}:3001`;
}

type Step = 'pick' | 'configure' | 'deploying' | 'success' | 'failed';

const labelCls = 'block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5';
const inputCls =
  'w-full bg-white rounded-2xl px-4 py-2.5 border border-zinc-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-200 text-zinc-900 placeholder:text-zinc-400 outline-none text-sm font-mono';

interface FormState {
  server_id: string;
  name: string;
  repo_url: string;
  branch: string;
  deploy_path: string;
  fieldValues: Record<string, string>;
  envVars: Array<{ key: string; value: string }>;
}

export default function NewDeploymentModal({
  servers,
  serverHost,
  onClose,
  onComplete,
}: {
  servers: any[];
  serverHost: string;
  onClose: () => void;
  onComplete?: () => void;
}) {
  const [step, setStep] = useState<Step>('pick');
  const [template, setTemplate] = useState<DeploymentTemplate | null>(null);
  const [form, setForm] = useState<FormState>({
    server_id: servers[0]?.id || '',
    name: '',
    repo_url: '',
    branch: 'main',
    deploy_path: '',
    fieldValues: {},
    envVars: [],
  });
  const [saving, setSaving] = useState(false);
  const [output, setOutput] = useState('');
  const [deploymentId, setDeploymentId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const outputRef = useRef<HTMLPreElement>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight;
  }, [output]);

  useEffect(() => () => {
    socketRef.current?.disconnect();
  }, []);

  const pickTemplate = (t: DeploymentTemplate) => {
    setTemplate(t);
    const name = defaultName(t);
    const initialFields: Record<string, string> = {};
    for (const f of t.fields) {
      if (f.default) initialFields[f.key] = f.default;
    }
    if (!initialFields.name && t.fields.find((f) => f.key === 'name')) {
      initialFields.name = name;
    }
    setForm((f) => ({
      ...f,
      name,
      repo_url: t.exampleRepo || '',
      branch: t.exampleBranch || 'main',
      deploy_path: suggestDeployPath(name),
      fieldValues: initialFields,
      envVars: [],
    }));
    setStep('configure');
  };

  const useExample = () => {
    if (!template?.exampleRepo) return;
    setForm((f) => ({
      ...f,
      repo_url: template.exampleRepo!,
      branch: template.exampleBranch || 'main',
      fieldValues: {
        ...f.fieldValues,
        subdir: template.exampleSubdir || f.fieldValues.subdir || '',
      },
    }));
  };

  const setField = (key: string, value: string) =>
    setForm((f) => ({ ...f, fieldValues: { ...f.fieldValues, [key]: value } }));

  const updateName = (name: string) => {
    setForm((f) => ({
      ...f,
      name,
      deploy_path: suggestDeployPath(name),
      fieldValues: { ...f.fieldValues, name },
    }));
  };

  const addEnv = () => setForm((f) => ({ ...f, envVars: [...f.envVars, { key: '', value: '' }] }));
  const updateEnv = (i: number, patch: Partial<{ key: string; value: string }>) =>
    setForm((f) => ({
      ...f,
      envVars: f.envVars.map((e, idx) => (idx === i ? { ...e, ...patch } : e)),
    }));
  const removeEnv = (i: number) =>
    setForm((f) => ({ ...f, envVars: f.envVars.filter((_, idx) => idx !== i) }));

  // Save + immediately deploy with live stream
  const deploy = async () => {
    if (!template) return;
    setSaving(true);
    setError(null);
    try {
      const script = template.buildScript(form.fieldValues);
      const envObj: Record<string, string> = {};
      for (const e of form.envVars) {
        if (e.key.trim()) envObj[e.key.trim()] = e.value;
      }
      const payload = {
        server_id: form.server_id,
        name: form.name,
        repo_url: form.repo_url || null,
        branch: form.branch || 'main',
        deploy_path: form.deploy_path || null,
        deploy_script: script,
        env_vars: envObj,
      };
      const r = await deploymentsApi.create(payload);
      const id = r.data.id;
      setDeploymentId(id);
      setStep('deploying');
      setOutput('');

      // Stream deploy
      const socket = io(`${getBackendUrl()}/setup`, { transports: ['websocket', 'polling'] });
      socketRef.current = socket;
      socket.on('connect', () => {
        socket.emit('deployment-run', { deploymentId: id });
      });
      socket.on('start', () => setOutput((o) => o + `→ Starting deployment ${form.name}…\n\n`));
      socket.on('data', (chunk: string) => setOutput((o) => o + chunk));
      socket.on('done', ({ success }: { success: boolean }) => {
        setStep(success ? 'success' : 'failed');
        socket.disconnect();
        onComplete?.();
      });
      socket.on('error', (msg: string) => {
        setOutput((o) => o + `\n✗ ${msg}\n`);
        setStep('failed');
        setError(msg);
        socket.disconnect();
      });
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || 'Failed');
      setStep('failed');
    } finally {
      setSaving(false);
    }
  };

  const copy = (text: string) => navigator.clipboard.writeText(text).catch(() => {});

  // Extract a likely URL from output to show on success
  const inferredUrl = (() => {
    const m = output.match(/https?:\/\/[^\s'"<>)]+/);
    if (m) return m[0].replace(/[).]$/, '');
    const portField = template?.fields.find((f) => f.type === 'port');
    const port = portField ? form.fieldValues[portField.key] : '';
    if (serverHost && port) return `http://${serverHost}:${port}`;
    return undefined;
  })();

  // ───── Render ─────

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-3xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-zinc-200 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {step === 'configure' && (
              <button
                onClick={() => setStep('pick')}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors flex-shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <h2 className="text-2xl font-semibold heading-italic text-zinc-900 truncate">
                {step === 'pick' && 'Deploy from repo'}
                {step === 'configure' && template?.name}
                {step === 'deploying' && `Deploying ${form.name}…`}
                {step === 'success' && '✓ Deployed'}
                {step === 'failed' && 'Deploy failed'}
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5 truncate">
                {step === 'pick' && 'Pick a template — pre-filled with a public sample repo you can try without your own code'}
                {step === 'configure' && template?.tagline}
                {step === 'deploying' && 'Cloning, building, starting…'}
                {step === 'success' && form.deploy_path}
                {step === 'failed' && (error || 'See output below')}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors flex-shrink-0 ml-3"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto">
          {/* Pick a template */}
          {step === 'pick' && (
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {DEPLOY_TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  onClick={() => pickTemplate(t)}
                  className={`relative text-left rounded-2xl border border-zinc-200 hover:border-orange-300 bg-gradient-to-br ${t.accent} bg-stone-50 p-4 transition-all group min-h-[140px]`}
                >
                  <div className="text-3xl mb-2">{t.emoji}</div>
                  <p className="text-zinc-900 font-medium text-sm">{t.name}</p>
                  <p className="text-zinc-600 text-xs mt-0.5 line-clamp-2">{t.tagline}</p>
                  {t.exampleRepo && (
                    <p className="text-[10px] text-orange-600 mt-2 flex items-center gap-1">
                      <Sparkles className="w-2.5 h-2.5" />
                      Has try-me example
                    </p>
                  )}
                  <div className="absolute top-3 right-3 w-6 h-6 rounded-full bg-white/60 group-hover:bg-orange-500 group-hover:text-white text-zinc-600 flex items-center justify-center transition-colors">
                    <Play className="w-3 h-3" strokeWidth={2} />
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Configure */}
          {step === 'configure' && template && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                deploy();
              }}
              className="p-5 space-y-4"
            >
              {/* Template summary */}
              <div className="bg-stone-50 rounded-2xl p-4 flex items-center gap-3 border border-zinc-200">
                <div className="text-3xl">{template.emoji}</div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-zinc-900 font-medium">{template.name}</p>
                  <p className="text-xs text-zinc-500">{template.tagline}</p>
                </div>
                {template.exampleRepo && (
                  <button
                    type="button"
                    onClick={useExample}
                    className="px-3 py-1.5 rounded-full bg-orange-100 hover:bg-orange-200 border border-orange-200 text-orange-700 text-xs flex items-center gap-1.5 transition-colors flex-shrink-0"
                    title="Pre-fill with a public example repo"
                  >
                    <Wand2 className="w-3 h-3" /> Try-me example
                  </button>
                )}
              </div>

              {template.exampleNote && form.repo_url === template.exampleRepo && (
                <p className="text-[11px] text-orange-600 -mt-2 pl-1">
                  ↑ {template.exampleNote}
                </p>
              )}

              {/* Common fields */}
              <div>
                <label className={labelCls}>Deploy name *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => updateName(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>Server *</label>
                <select
                  required
                  value={form.server_id}
                  onChange={(e) => setForm((f) => ({ ...f, server_id: e.target.value }))}
                  className={inputCls + ' font-sans'}
                >
                  <option value="">— pick a server —</option>
                  {servers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.host}) {s.status === 'online' ? '· online' : '· offline'}
                    </option>
                  ))}
                </select>
              </div>

              {template.id !== 'custom' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelCls}>Repo URL</label>
                      <input
                        value={form.repo_url}
                        onChange={(e) => setForm((f) => ({ ...f, repo_url: e.target.value }))}
                        placeholder="https://github.com/user/repo.git"
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Branch</label>
                      <input
                        value={form.branch}
                        onChange={(e) => setForm((f) => ({ ...f, branch: e.target.value }))}
                        placeholder="main"
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={labelCls}>Deploy path on server</label>
                    <input
                      value={form.deploy_path}
                      onChange={(e) => setForm((f) => ({ ...f, deploy_path: e.target.value }))}
                      placeholder="/opt/cloudpanel/my-app"
                      className={inputCls}
                    />
                  </div>
                </>
              )}

              {/* Template-specific fields */}
              {template.fields
                .filter((f) => f.key !== 'name')
                .map((field) => (
                  <div key={field.key}>
                    <label className={labelCls}>
                      {field.label}
                      {field.required && <span className="text-red-600 ml-0.5">*</span>}
                    </label>
                    {field.key === 'script' ? (
                      <textarea
                        required={field.required}
                        value={form.fieldValues[field.key] ?? ''}
                        onChange={(e) => setField(field.key, e.target.value)}
                        rows={8}
                        placeholder={field.hint}
                        className={inputCls + ' resize-y'}
                      />
                    ) : (
                      <input
                        required={field.required}
                        type={field.type === 'port' ? 'number' : 'text'}
                        value={form.fieldValues[field.key] ?? ''}
                        onChange={(e) => setField(field.key, e.target.value)}
                        placeholder={field.hint}
                        className={inputCls}
                      />
                    )}
                    {field.hint && field.key !== 'script' && (
                      <p className="text-[10px] text-zinc-500 mt-1">{field.hint}</p>
                    )}
                  </div>
                ))}

              {/* Env vars */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className={`${labelCls} mb-0`}>Environment variables</label>
                  <button
                    type="button"
                    onClick={addEnv}
                    className="text-xs text-orange-600 hover:text-orange-500"
                  >
                    + Add
                  </button>
                </div>
                {form.envVars.length === 0 ? (
                  <p className="text-[11px] text-zinc-400 italic">None</p>
                ) : (
                  <div className="space-y-2">
                    {form.envVars.map((e, i) => (
                      <div key={i} className="flex gap-2">
                        <input
                          value={e.key}
                          onChange={(ev) => updateEnv(i, { key: ev.target.value })}
                          placeholder="KEY"
                          className={inputCls + ' flex-1 uppercase'}
                        />
                        <span className="text-zinc-500 self-center">=</span>
                        <input
                          value={e.value}
                          onChange={(ev) => updateEnv(i, { value: ev.target.value })}
                          placeholder="value"
                          className={inputCls + ' flex-1'}
                        />
                        <button
                          type="button"
                          onClick={() => removeEnv(i)}
                          className="w-9 h-9 rounded-full bg-stone-100 hover:bg-red-100 text-zinc-600 hover:text-red-600 flex items-center justify-center"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Generated script preview */}
              {template.id !== 'custom' && (
                <details className="bg-stone-50 rounded-2xl border border-zinc-200">
                  <summary className="cursor-pointer text-xs text-zinc-600 hover:text-zinc-900 px-4 py-3">
                    ▸ Preview generated deploy script
                  </summary>
                  <pre className="px-4 pb-4 text-[10px] text-zinc-700 font-mono overflow-auto max-h-40 whitespace-pre-wrap">
                    {template.buildScript(form.fieldValues)}
                  </pre>
                </details>
              )}

              {error && (
                <div className="bg-red-50 border border-red-200 rounded-2xl p-3 text-xs text-red-700 break-all">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={saving || !form.server_id || !form.name}
                className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-white text-sm font-medium transition-colors"
              >
                {saving ? (
                  <>
                    <Loader className="w-4 h-4 animate-spin" />
                    Starting deploy…
                  </>
                ) : (
                  <>
                    <Rocket className="w-4 h-4" strokeWidth={2} />
                    Deploy
                  </>
                )}
              </button>
            </form>
          )}

          {/* Deploying — live stream */}
          {(step === 'deploying' || step === 'failed' || step === 'success') && (
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-2 text-xs">
                {step === 'deploying' ? (
                  <>
                    <Loader className="w-3.5 h-3.5 animate-spin text-orange-500" />
                    <span className="text-zinc-700">Streaming output from the server</span>
                  </>
                ) : step === 'success' ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-600">Deploy completed</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-3.5 h-3.5 text-red-600" />
                    <span className="text-red-600">Deploy failed — see output below</span>
                  </>
                )}
              </div>

              <pre
                ref={outputRef}
                className="bg-zinc-900 rounded-2xl border border-zinc-800 p-4 text-[11px] text-orange-300 font-mono overflow-auto max-h-[55vh] whitespace-pre-wrap break-all"
              >
                {output || '...'}
              </pre>

              {step === 'success' && inferredUrl && (
                <div className="bg-gradient-to-br from-emerald-50 to-transparent border border-emerald-200 rounded-2xl p-4 space-y-3">
                  <p className="text-[10px] uppercase tracking-wider text-emerald-700">Your app</p>
                  <div className="flex items-center gap-2">
                    <a
                      href={inferredUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 px-3 py-2 rounded-xl bg-white hover:bg-stone-50 text-orange-600 hover:text-orange-500 text-sm font-mono truncate flex items-center justify-between gap-2 transition-colors border border-zinc-200"
                    >
                      <span className="truncate">{inferredUrl}</span>
                      <ExternalLink className="w-3.5 h-3.5 flex-shrink-0" />
                    </a>
                    <button
                      onClick={() => copy(inferredUrl)}
                      className="w-9 h-9 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-[10px] text-zinc-500">
                    Next step: point a domain at this server in the Domains tab and run "Apply nginx config" → "Enable SSL".
                  </p>
                </div>
              )}

              {(step === 'success' || step === 'failed') && (
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setStep('pick');
                      setTemplate(null);
                      setOutput('');
                      setDeploymentId(null);
                      setError(null);
                    }}
                    className="flex-1 px-5 py-3 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-900 text-sm transition-colors"
                  >
                    Deploy another
                  </button>
                  <button
                    onClick={onClose}
                    className="flex-1 px-5 py-3 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-medium transition-colors"
                  >
                    Done
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
