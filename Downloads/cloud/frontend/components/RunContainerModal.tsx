'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  X, Search, ChevronLeft, Plus, Trash2, Sparkles, RefreshCw, Eye, EyeOff, Copy,
  CheckCircle2, XCircle, Loader, Play, ExternalLink, Wand2, Link2,
} from 'lucide-react';
import {
  TEMPLATES,
  CATEGORIES,
  Template,
  TemplateField,
  Category,
  generatePassword,
  defaultContainerName,
  renderConnection,
} from './containerTemplates';
import { dockerApi } from '../api/client';

const SHARED_NETWORK = 'cloudpanel-net';

function getBackendUrl(): string {
  if (typeof window === 'undefined') return '';
  const envUrl = process.env.NEXT_PUBLIC_BACKEND_URL;
  if (envUrl) return envUrl;
  return `${window.location.protocol}//${window.location.hostname}:3001`;
}

type Step = 'catalog' | 'configure' | 'custom' | 'deploying' | 'success' | 'failed';

interface PortRow {
  host: string;
  container: string;
  protocol?: 'tcp' | 'udp';
}
interface EnvRow {
  key: string;
  value: string;
}
interface VolRow {
  host: string;
  container: string;
  readonly?: boolean;
}

interface CustomForm {
  image: string;
  name: string;
  ports: PortRow[];
  env: EnvRow[];
  volumes: VolRow[];
  restart: 'no' | 'on-failure' | 'unless-stopped' | 'always';
  command: string;
  autoRemove: boolean;
}

const initialCustom: CustomForm = {
  image: '',
  name: '',
  ports: [],
  env: [],
  volumes: [],
  restart: 'unless-stopped',
  command: '',
  autoRemove: false,
};

const labelCls = 'block text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5';
const inputCls =
  'w-full bg-white rounded-2xl px-4 py-2.5 border border-zinc-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-200 text-zinc-900 placeholder:text-zinc-400 outline-none text-sm font-mono transition-colors';

export default function RunContainerModal({
  serverId,
  serverHost,
  availableImages,
  onClose,
  onComplete,
}: {
  serverId: string;
  serverHost: string;
  availableImages: string[];
  onClose: () => void;
  onComplete?: () => void;
}) {
  const [step, setStep] = useState<Step>('catalog');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<Category | 'all'>('all');

  // Configure state (template-based)
  const [template, setTemplate] = useState<Template | null>(null);
  const [containerName, setContainerName] = useState('');
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [revealPasswords, setRevealPasswords] = useState<Record<string, boolean>>({});

  // Linking state (for templates with a `link` config)
  const [linkCandidates, setLinkCandidates] = useState<any[]>([]);
  const [linkedContainerName, setLinkedContainerName] = useState<string>('');
  const [linkLoading, setLinkLoading] = useState(false);

  // Custom state
  const [custom, setCustom] = useState<CustomForm>(initialCustom);

  // Deploy state
  const [output, setOutput] = useState('');
  const [containerId, setContainerId] = useState<string | null>(null);
  const [deployError, setDeployError] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<string | null>(null);
  const outputRef = useRef<HTMLPreElement>(null);
  const socketRef = useRef<Socket | null>(null);

  // Filtered templates
  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return TEMPLATES.filter((t) => {
      if (category !== 'all' && t.category !== category) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.tagline.toLowerCase().includes(q) ||
        t.image.toLowerCase().includes(q)
      );
    });
  }, [search, category]);

  // Auto-scroll terminal output
  useEffect(() => {
    if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight;
  }, [output]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  const pickTemplate = async (t: Template) => {
    setTemplate(t);
    const name = defaultContainerName(t);
    setContainerName(name);
    const vals: Record<string, string> = {};
    for (const f of t.fields) {
      if (f.default !== undefined) vals[f.key] = f.default;
      if (f.generate && !vals[f.key]) vals[f.key] = generatePassword(20);
    }
    for (const e of t.env ?? []) {
      if (!(e.key in vals)) vals[e.key] = e.value ?? '';
    }
    t.ports.forEach((p, i) => {
      if (!(`__port__${i}` in vals)) vals[`__port__${i}`] = p.host;
    });
    setFieldValues(vals);
    setRevealPasswords({});
    setShowAdvanced(false);
    setLinkedContainerName('');
    setLinkCandidates([]);
    setStep('configure');

    // If this template supports linking, fetch matching containers
    if (t.link) {
      setLinkLoading(true);
      try {
        const r = await fetch(`/api/servers/${serverId}/docker/containers`);
        const all = await r.json();
        const re = new RegExp(t.link.imagePattern, 'i');
        const candidates = (Array.isArray(all) ? all : []).filter((c: any) =>
          re.test(c.image || ''),
        );
        setLinkCandidates(candidates);
      } catch {
        setLinkCandidates([]);
      } finally {
        setLinkLoading(false);
      }
    }
  };

  const applyLink = async (targetContainerName: string) => {
    if (!template?.link || !targetContainerName) {
      setLinkedContainerName('');
      return;
    }
    setLinkedContainerName(targetContainerName);
    setLinkLoading(true);
    try {
      // Pull the target container's env vars
      const r = await dockerApi.inspectEnv(serverId, targetContainerName);
      const env = r.data as Record<string, string>;

      // Auto-fill DB host = "<target_name>:<target_port>"
      const patch: Record<string, string> = {
        [template.link.hostKey]: `${targetContainerName}:${template.link.targetPort}`,
      };
      // Pull credentials
      for (const map of template.link.credMappings ?? []) {
        for (const srcKey of map.from) {
          if (env[srcKey]) {
            patch[map.to] = env[srcKey];
            break;
          }
        }
      }
      setFieldValues((v) => ({ ...v, ...patch }));
    } catch (err) {
      // Non-fatal — user can still fill manually
      console.error(err);
    } finally {
      setLinkLoading(false);
    }
  };

  const updateField = (key: string, value: string) => {
    setFieldValues((v) => ({ ...v, [key]: value }));
  };
  const regenerate = (key: string) => updateField(key, generatePassword(20));

  // Build run options from template + form values
  const buildOptsFromTemplate = (): any => {
    if (!template) return null;
    const ports = template.ports.map((p, i) => ({
      host: fieldValues[`__port__${i}`] || p.host,
      container: p.container,
      protocol: p.protocol,
    }));
    const env = (template.env ?? []).map((e) => ({
      key: e.key,
      value: fieldValues[e.key] ?? e.value ?? '',
    }));
    const volumes = (template.volumes ?? []).map((v) => ({
      host: v.host.replace(/\{name\}/g, containerName),
      container: v.container,
      readonly: v.readonly,
    }));
    const opts: any = {
      image: template.image,
      name: containerName.trim() || undefined,
      ports,
      env,
      volumes,
      restart: template.restart,
      command: template.command,
    };
    // If this deploy is linked to another container, join the shared network
    if (linkedContainerName) opts.network = SHARED_NETWORK;
    return opts;
  };

  // Before starting the deploy, ensure the shared network exists and the target
  // container is joined to it. This is what makes WordPress ↔ MySQL actually work.
  const prepareLinking = async (): Promise<string | null> => {
    if (!template?.link || !linkedContainerName) return null;
    try {
      await dockerApi.ensureNetwork(serverId, SHARED_NETWORK);
      // Best-effort: connect target. Ignore "already exists" errors.
      try {
        await dockerApi.connectNetwork(serverId, SHARED_NETWORK, linkedContainerName);
      } catch (err: any) {
        const msg = err?.response?.data?.error || '';
        if (!/already exists/i.test(msg)) {
          // Non-fatal: surface as a warning but continue
          return `Warning: could not connect ${linkedContainerName} to ${SHARED_NETWORK}: ${msg}`;
        }
      }
      return null;
    } catch (err: any) {
      return `Network setup failed: ${err?.response?.data?.error || err?.message}`;
    }
  };

  const buildOptsFromCustom = (): any => ({
    image: custom.image.trim(),
    name: custom.name.trim() || undefined,
    ports: custom.ports.filter((p) => p.host && p.container),
    env: custom.env.filter((e) => e.key.trim()),
    volumes: custom.volumes.filter((v) => v.host && v.container),
    restart: custom.restart,
    command: custom.command.trim() || undefined,
    autoRemove: custom.autoRemove,
  });

  const startDeploy = async (opts: any) => {
    if (!opts.image) return;
    setStep('deploying');
    setOutput('');
    setContainerId(null);
    setDeployError(null);

    // Prep: ensure shared network + connect linked container
    if (linkedContainerName) {
      setOutput(
        (o) =>
          o +
          `→ Ensuring shared network "${SHARED_NETWORK}" and connecting ${linkedContainerName}…\n`,
      );
      const warn = await prepareLinking();
      if (warn) {
        setOutput((o) => o + `${warn}\n`);
      } else {
        setOutput((o) => o + `✓ Network ready\n\n`);
      }
    }

    const socket = io(`${getBackendUrl()}/setup`, {
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('docker-container-run', { serverId, opts });
    });
    socket.on('start', () => {
      setOutput((o) => o + `→ Pulling ${opts.image} and starting container…\n`);
    });
    socket.on('data', (chunk: string) => {
      setOutput((o) => o + chunk);
    });
    socket.on('done', (msg: { success: boolean; containerId?: string }) => {
      if (msg.success && msg.containerId) {
        setContainerId(msg.containerId);
        setStep('success');
        onComplete?.();
      } else {
        setDeployError('Container failed to start. See output below.');
        setStep('failed');
      }
      socket.disconnect();
    });
    socket.on('error', (msg: string) => {
      setOutput((o) => o + `\n✗ ${msg}\n`);
      setDeployError(msg);
      setStep('failed');
      socket.disconnect();
    });
    socket.on('connect_error', (err) => {
      setDeployError(`Connection error: ${err.message}`);
      setStep('failed');
    });
  };

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyState(key);
      setTimeout(() => setCopyState(null), 1500);
    } catch {}
  };

  // ---- RENDER ----

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-3xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* ── HEADER ─────────────────────────────────── */}
        <div className="flex items-center justify-between p-5 border-b border-zinc-200 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {(step === 'configure' || step === 'custom') && (
              <button
                onClick={() => setStep('catalog')}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors flex-shrink-0"
                aria-label="Back"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <h2 className="text-2xl font-semibold heading-italic text-zinc-900 truncate">
                {step === 'catalog' && 'Deploy a Service'}
                {step === 'configure' && template?.name}
                {step === 'custom' && 'Custom Container'}
                {step === 'deploying' && 'Deploying…'}
                {step === 'success' && '✓ Running'}
                {step === 'failed' && 'Deploy failed'}
              </h2>
              <p className="text-xs text-zinc-500 mt-0.5 truncate">
                {step === 'catalog' && 'Pick a template or build from scratch'}
                {step === 'configure' && template?.tagline}
                {step === 'custom' && 'Full docker run configuration'}
                {step === 'deploying' && 'Streaming output from the server'}
                {step === 'success' && `${containerId?.slice(0, 12)}…`}
                {step === 'failed' && deployError}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors flex-shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* ── BODY ───────────────────────────────────── */}
        <div className="flex-1 overflow-auto">
          {step === 'catalog' && (
            <div>
              {/* Search + categories */}
              <div className="p-5 pb-4 sticky top-0 bg-white z-10 border-b border-zinc-200">
                <div className="relative mb-3">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search apps and services…"
                    className="w-full bg-white rounded-full pl-11 pr-4 py-2.5 border border-zinc-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-200 text-zinc-900 placeholder:text-zinc-400 text-sm outline-none"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setCategory(c.id)}
                      className={`px-3 py-1 rounded-full text-xs transition-colors ${
                        category === c.id
                          ? 'bg-orange-500 text-white font-medium'
                          : 'bg-stone-100 text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Grid */}
              <div className="p-5 grid grid-cols-2 md:grid-cols-3 gap-3">
                {filtered.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => pickTemplate(t)}
                    className={`relative text-left rounded-2xl border border-zinc-200 hover:border-orange-300 bg-gradient-to-br ${t.accent} bg-stone-50 p-4 transition-all group min-h-[120px]`}
                  >
                    <div className="text-3xl mb-2">{t.emoji}</div>
                    <p className="text-zinc-900 font-medium text-sm">{t.name}</p>
                    <p className="text-zinc-600 text-xs mt-0.5 line-clamp-2">{t.tagline}</p>
                    <p className="text-zinc-400 text-[10px] font-mono mt-2 truncate">{t.image}</p>
                    <div className="absolute top-3 right-3 w-6 h-6 rounded-full bg-white/60 group-hover:bg-orange-500 group-hover:text-white text-zinc-600 flex items-center justify-center transition-colors">
                      <Play className="w-3 h-3" strokeWidth={2} />
                    </div>
                  </button>
                ))}
                {filtered.length === 0 && (
                  <div className="col-span-full text-center py-10 text-sm text-zinc-500">
                    No templates match — try the custom builder below.
                  </div>
                )}
              </div>

              {/* Custom escape hatch */}
              <div className="p-5 pt-0">
                <button
                  onClick={() => {
                    setCustom(initialCustom);
                    setStep('custom');
                  }}
                  className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-700 hover:text-zinc-900 text-sm transition-colors"
                >
                  <Wand2 className="w-4 h-4" />
                  Configure from scratch (advanced)
                </button>
              </div>
            </div>
          )}

          {step === 'configure' && template && (
            <ConfigureStep
              template={template}
              containerName={containerName}
              setContainerName={setContainerName}
              fieldValues={fieldValues}
              updateField={updateField}
              regenerate={regenerate}
              revealPasswords={revealPasswords}
              setRevealPasswords={setRevealPasswords}
              showAdvanced={showAdvanced}
              setShowAdvanced={setShowAdvanced}
              linkCandidates={linkCandidates}
              linkedContainerName={linkedContainerName}
              linkLoading={linkLoading}
              onLink={applyLink}
              onDeploy={() => startDeploy(buildOptsFromTemplate())}
            />
          )}

          {step === 'custom' && (
            <CustomStep
              custom={custom}
              setCustom={setCustom}
              availableImages={availableImages}
              onDeploy={() => startDeploy(buildOptsFromCustom())}
            />
          )}

          {(step === 'deploying' || step === 'failed') && (
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-2 text-xs">
                {step === 'deploying' ? (
                  <>
                    <Loader className="w-3.5 h-3.5 animate-spin text-orange-500" />
                    <span className="text-zinc-700">Streaming output from the server</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-3.5 h-3.5 text-red-600" />
                    <span className="text-red-600">{deployError || 'Failed'}</span>
                  </>
                )}
              </div>
              <pre
                ref={outputRef}
                className="bg-zinc-900 rounded-2xl border border-zinc-800 p-4 text-[11px] text-orange-300 font-mono overflow-auto max-h-[55vh] whitespace-pre-wrap break-all"
              >
                {output || '...'}
              </pre>
              {step === 'failed' && (
                <button
                  onClick={() => setStep('catalog')}
                  className="w-full px-5 py-3 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-900 text-sm transition-colors"
                >
                  Try again
                </button>
              )}
            </div>
          )}

          {step === 'success' && template && (
            <SuccessStep
              template={template}
              containerName={containerName}
              fieldValues={fieldValues}
              containerId={containerId!}
              host={serverHost}
              copyState={copyState}
              onCopy={copy}
              onDeployAnother={() => {
                setStep('catalog');
                setTemplate(null);
                setOutput('');
                setContainerId(null);
              }}
              onClose={onClose}
              output={output}
            />
          )}

          {step === 'success' && !template && (
            // Success from custom mode
            <div className="p-5 space-y-4">
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 text-sm">
                <div className="flex items-center gap-2 text-emerald-700 mb-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span className="font-medium">Container running</span>
                </div>
                <div className="font-mono text-xs text-zinc-600 break-all">{containerId}</div>
              </div>
              <button
                onClick={onClose}
                className="w-full px-5 py-3 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-medium transition-colors"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ─────────────── Configure step (template-driven) ─────────────── */

function ConfigureStep({
  template,
  containerName,
  setContainerName,
  fieldValues,
  updateField,
  regenerate,
  revealPasswords,
  setRevealPasswords,
  showAdvanced,
  setShowAdvanced,
  linkCandidates,
  linkedContainerName,
  linkLoading,
  onLink,
  onDeploy,
}: {
  template: Template;
  containerName: string;
  setContainerName: (s: string) => void;
  fieldValues: Record<string, string>;
  updateField: (k: string, v: string) => void;
  regenerate: (k: string) => void;
  revealPasswords: Record<string, boolean>;
  setRevealPasswords: (fn: any) => void;
  showAdvanced: boolean;
  setShowAdvanced: (b: boolean) => void;
  linkCandidates: any[];
  linkedContainerName: string;
  linkLoading: boolean;
  onLink: (name: string) => void;
  onDeploy: () => void;
}) {
  const required = template.fields.filter((f) => f.required);
  const allRequiredFilled =
    containerName.trim().length > 0 &&
    required.every((f) => (fieldValues[f.key] ?? '').trim().length > 0);

  const previewVolumes = (template.volumes ?? []).map((v) => ({
    ...v,
    host: v.host.replace(/\{name\}/g, containerName),
  }));

  return (
    <div className="p-5 space-y-4">
      <div className="bg-stone-50 rounded-2xl p-4 flex items-center gap-3 border border-zinc-200">
        <div className="text-3xl">{template.emoji}</div>
        <div className="flex-1 min-w-0">
          <p className="text-sm text-zinc-900 font-medium">{template.name}</p>
          <p className="text-xs text-zinc-500 font-mono truncate">{template.image}</p>
        </div>
        {template.docsUrl && (
          <a
            href={template.docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-orange-600 hover:text-orange-500 flex items-center gap-1"
          >
            docs <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>

      {/* Link picker — appears for templates with a link config */}
      {template.link && (
        <div className="bg-gradient-to-br from-orange-50 to-transparent border border-orange-200 rounded-2xl p-4">
          <label className={`${labelCls} flex items-center gap-1.5`}>
            <Link2 className="w-3 h-3 text-orange-500" />
            {template.link.label}
          </label>
          {linkLoading && linkCandidates.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-zinc-500 py-2">
              <Loader className="w-3 h-3 animate-spin" /> Looking for compatible containers…
            </div>
          ) : linkCandidates.length === 0 ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-700">
              <p className="font-medium mb-1">No matching containers found</p>
              <p className="text-amber-600">
                Deploy a MySQL or MariaDB container first, then come back here. They&apos;ll be
                joined on a shared network automatically.
              </p>
            </div>
          ) : (
            <>
              <select
                value={linkedContainerName}
                onChange={(e) => onLink(e.target.value)}
                className="w-full bg-white rounded-2xl px-4 py-2.5 border border-zinc-200 focus:border-orange-500 text-zinc-900 text-sm outline-none font-mono"
              >
                <option value="">— Don't link, fill manually —</option>
                {linkCandidates.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name} ({c.image}) — {c.state}
                  </option>
                ))}
              </select>
              {linkedContainerName ? (
                <div className="mt-2 flex items-start gap-2 text-[11px] text-emerald-700">
                  <CheckCircle2 className="w-3 h-3 mt-0.5 flex-shrink-0" />
                  <span>
                    Will join {linkedContainerName} on network <code>cloudpanel-net</code> and
                    auto-fill credentials below.
                  </span>
                </div>
              ) : (
                <p className="mt-2 text-[10px] text-zinc-500">{template.link.hint}</p>
              )}
            </>
          )}
        </div>
      )}

      {/* Fields */}
      {template.fields.map((f) => (
        <ConfigField
          key={f.key}
          field={f}
          value={f.key === '__name__' ? containerName : fieldValues[f.key] ?? ''}
          onChange={(v) => (f.key === '__name__' ? setContainerName(v) : updateField(f.key, v))}
          onRegenerate={() => regenerate(f.key)}
          onShuffleName={() => setContainerName(defaultContainerName(template))}
          isRevealed={revealPasswords[f.key]}
          toggleReveal={() =>
            setRevealPasswords((p: any) => ({ ...p, [f.key]: !p[f.key] }))
          }
        />
      ))}

      {/* Advanced preview */}
      {(previewVolumes.length > 0 || template.command) && (
        <div>
          <button
            onClick={() => setShowAdvanced(!showAdvanced)}
            className="text-xs text-zinc-600 hover:text-zinc-900 flex items-center gap-1"
          >
            {showAdvanced ? '▾' : '▸'} Advanced (volumes, command)
          </button>
          {showAdvanced && (
            <div className="mt-3 space-y-2 text-xs">
              {previewVolumes.length > 0 && (
                <div>
                  <p className="text-zinc-600 uppercase tracking-wider text-[10px] mb-1">Volumes</p>
                  {previewVolumes.map((v, i) => (
                    <p key={i} className="font-mono text-zinc-700 truncate">
                      {v.host} <span className="text-zinc-400">→</span> {v.container}
                      {v.readonly && <span className="text-zinc-400"> (ro)</span>}
                    </p>
                  ))}
                </div>
              )}
              {template.command && (
                <div>
                  <p className="text-zinc-600 uppercase tracking-wider text-[10px] mb-1">Command</p>
                  <p className="font-mono text-zinc-700 break-all">{template.command}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <button
        onClick={onDeploy}
        disabled={!allRequiredFilled}
        className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-medium transition-colors mt-2"
      >
        <Play className="w-4 h-4" strokeWidth={2} />
        Deploy {template.name}
      </button>
    </div>
  );
}

/* ─────────────── Field renderer ─────────────── */

function ConfigField({
  field,
  value,
  onChange,
  onRegenerate,
  onShuffleName,
  isRevealed,
  toggleReveal,
}: {
  field: TemplateField;
  value: string;
  onChange: (v: string) => void;
  onRegenerate: () => void;
  onShuffleName: () => void;
  isRevealed?: boolean;
  toggleReveal: () => void;
}) {
  const isName = field.key === '__name__';
  const isPort = field.type === 'port';
  const isPassword = field.type === 'password';

  return (
    <div>
      <label className={labelCls}>
        {field.label}
        {field.required && <span className="text-red-600 ml-0.5">*</span>}
      </label>
      <div className="flex items-center gap-2">
        <input
          type={isPassword && !isRevealed ? 'password' : 'text'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.hint || ''}
          className={inputCls}
          {...(isPort ? { inputMode: 'numeric' as const, pattern: '\\d{1,5}' } : {})}
        />
        {isName && (
          <button
            type="button"
            onClick={onShuffleName}
            className="w-10 h-10 flex-shrink-0 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
            title="Generate random name"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.8} />
          </button>
        )}
        {isPassword && (
          <>
            <button
              type="button"
              onClick={toggleReveal}
              className="w-10 h-10 flex-shrink-0 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
              title={isRevealed ? 'Hide' : 'Show'}
            >
              {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            </button>
            {field.generate && (
              <button
                type="button"
                onClick={onRegenerate}
                className="px-3 h-10 flex-shrink-0 rounded-full bg-orange-100 hover:bg-orange-200 border border-orange-200 text-orange-700 text-xs flex items-center gap-1 transition-colors"
                title="Generate secure password"
              >
                <Sparkles className="w-3 h-3" /> generate
              </button>
            )}
          </>
        )}
      </div>
      {field.hint && !isPassword && (
        <p className="text-[10px] text-zinc-500 mt-1">{field.hint}</p>
      )}
    </div>
  );
}

/* ─────────────── Success step ─────────────── */

function SuccessStep({
  template,
  containerName,
  fieldValues,
  containerId,
  host,
  copyState,
  onCopy,
  onDeployAnother,
  onClose,
  output,
}: {
  template: Template;
  containerName: string;
  fieldValues: Record<string, string>;
  containerId: string;
  host: string;
  copyState: string | null;
  onCopy: (text: string, key: string) => void;
  onDeployAnother: () => void;
  onClose: () => void;
  output: string;
}) {
  const conn = renderConnection(template, fieldValues, host, containerName);
  const [showOutput, setShowOutput] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  return (
    <div className="p-5 space-y-4">
      <div className="bg-gradient-to-br from-emerald-50 to-transparent border border-emerald-200 rounded-2xl p-5">
        <div className="flex items-center gap-3 mb-3">
          <div className="text-3xl">{template.emoji}</div>
          <div className="flex-1 min-w-0">
            <p className="text-sm text-emerald-700 font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              {containerName} is running
            </p>
            <p className="text-xs text-zinc-500 font-mono mt-0.5">{template.image}</p>
          </div>
        </div>

        {conn.webUrl && (
          <a
            href={conn.webUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-2 px-4 py-3 rounded-2xl bg-white hover:bg-stone-50 border border-orange-200 text-orange-600 hover:text-orange-500 text-sm transition-colors group"
          >
            <span className="font-mono truncate">{conn.webUrl}</span>
            <ExternalLink className="w-4 h-4 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
          </a>
        )}

        {conn.url && (
          <div className="mt-2 flex items-center gap-2 px-4 py-3 rounded-2xl bg-white border border-zinc-200">
            <code className="flex-1 text-[11px] text-zinc-700 font-mono break-all">
              {revealed['url']
                ? conn.url
                : conn.url.replace(/:([^:@/]{4,})@/, ':••••••••@')}
            </code>
            <button
              onClick={() => setRevealed((r) => ({ ...r, url: !r.url }))}
              className="text-zinc-600 hover:text-zinc-900 transition-colors"
              title="Reveal password"
            >
              {revealed['url'] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
            <button
              onClick={() => onCopy(conn.url!, 'url')}
              className="text-zinc-600 hover:text-zinc-900 transition-colors"
              title="Copy connection string"
            >
              {copyState === 'url' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
            </button>
          </div>
        )}
      </div>

      {conn.lines.length > 0 && (
        <div className="bg-stone-50 rounded-2xl p-4 border border-zinc-200 space-y-2">
          <p className="text-[10px] uppercase tracking-wider text-zinc-500 mb-1">
            Connection details
          </p>
          {conn.lines.map((line, i) => (
            <div key={i} className="flex items-center justify-between gap-3 py-1 border-b border-zinc-200 last:border-0">
              <span className="text-xs text-zinc-600">{line.label}</span>
              <div className="flex items-center gap-2 min-w-0">
                <code className="text-xs text-zinc-900 font-mono truncate">
                  {line.secret && !revealed[`l${i}`] ? '••••••••••••' : line.value}
                </code>
                {line.secret && (
                  <button
                    onClick={() => setRevealed((r) => ({ ...r, [`l${i}`]: !r[`l${i}`] }))}
                    className="text-zinc-500 hover:text-zinc-900 transition-colors"
                  >
                    {revealed[`l${i}`] ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  </button>
                )}
                <button
                  onClick={() => onCopy(line.value, `l${i}`)}
                  className="text-zinc-500 hover:text-zinc-900 transition-colors"
                >
                  {copyState === `l${i}` ? (
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <details>
        <summary className="text-xs text-zinc-500 hover:text-zinc-900 cursor-pointer">
          View deploy log
        </summary>
        <pre className="mt-2 bg-zinc-900 rounded-2xl border border-zinc-800 p-3 text-[10px] text-orange-300 font-mono max-h-48 overflow-auto whitespace-pre-wrap break-all">
          {output}
        </pre>
      </details>

      <div className="flex gap-2 pt-2">
        <button
          onClick={onDeployAnother}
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
    </div>
  );
}

/* ─────────────── Custom step (advanced) ─────────────── */

function CustomStep({
  custom,
  setCustom,
  availableImages,
  onDeploy,
}: {
  custom: CustomForm;
  setCustom: (fn: any) => void;
  availableImages: string[];
  onDeploy: () => void;
}) {
  const set = <K extends keyof CustomForm>(k: K, v: CustomForm[K]) =>
    setCustom((c: CustomForm) => ({ ...c, [k]: v }));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onDeploy();
      }}
      className="p-5 space-y-4"
    >
      <div>
        <label className={labelCls}>Image *</label>
        <input
          list="docker-images"
          required
          value={custom.image}
          onChange={(e) => set('image', e.target.value)}
          placeholder="e.g. nginx:latest, postgres:16-alpine, ghcr.io/org/img:1.2"
          className={inputCls}
        />
        <datalist id="docker-images">
          {availableImages.map((img) => (
            <option key={img} value={img} />
          ))}
        </datalist>
      </div>

      <div>
        <label className={labelCls}>Container name</label>
        <input
          value={custom.name}
          onChange={(e) => set('name', e.target.value)}
          placeholder="auto-generated if blank"
          className={inputCls}
        />
      </div>

      <DynamicRows
        title="Port mappings"
        rows={custom.ports}
        onAdd={() => set('ports', [...custom.ports, { host: '', container: '', protocol: 'tcp' as const }])}
        onUpdate={(i, patch) =>
          set(
            'ports',
            custom.ports.map((p, idx) => (idx === i ? { ...p, ...patch } : p)),
          )
        }
        onRemove={(i) => set('ports', custom.ports.filter((_, idx) => idx !== i))}
        render={(p, onUpdate) => (
          <>
            <input
              value={p.host}
              onChange={(e) => onUpdate({ host: e.target.value })}
              placeholder="host"
              className={`${inputCls} flex-1`}
            />
            <span className="text-zinc-500">:</span>
            <input
              value={p.container}
              onChange={(e) => onUpdate({ container: e.target.value })}
              placeholder="container"
              className={`${inputCls} flex-1`}
            />
            <select
              value={p.protocol ?? 'tcp'}
              onChange={(e) => onUpdate({ protocol: e.target.value as 'tcp' | 'udp' })}
              className="bg-white rounded-full px-3 py-2 border border-zinc-200 text-xs text-zinc-700 outline-none"
            >
              <option value="tcp">tcp</option>
              <option value="udp">udp</option>
            </select>
          </>
        )}
      />

      <DynamicRows
        title="Environment variables"
        rows={custom.env}
        onAdd={() => set('env', [...custom.env, { key: '', value: '' }])}
        onUpdate={(i, patch) =>
          set(
            'env',
            custom.env.map((p, idx) => (idx === i ? { ...p, ...patch } : p)),
          )
        }
        onRemove={(i) => set('env', custom.env.filter((_, idx) => idx !== i))}
        render={(e, onUpdate) => (
          <>
            <input
              value={e.key}
              onChange={(ev) => onUpdate({ key: ev.target.value })}
              placeholder="KEY"
              className={`${inputCls} flex-1 uppercase`}
            />
            <span className="text-zinc-500">=</span>
            <input
              value={e.value}
              onChange={(ev) => onUpdate({ value: ev.target.value })}
              placeholder="value"
              className={`${inputCls} flex-1`}
            />
          </>
        )}
      />

      <DynamicRows
        title="Volume mounts"
        rows={custom.volumes}
        onAdd={() =>
          set('volumes', [...custom.volumes, { host: '', container: '', readonly: false }])
        }
        onUpdate={(i, patch) =>
          set(
            'volumes',
            custom.volumes.map((p, idx) => (idx === i ? { ...p, ...patch } : p)),
          )
        }
        onRemove={(i) => set('volumes', custom.volumes.filter((_, idx) => idx !== i))}
        render={(v, onUpdate) => (
          <>
            <input
              value={v.host}
              onChange={(e) => onUpdate({ host: e.target.value })}
              placeholder="/host/path"
              className={`${inputCls} flex-1`}
            />
            <span className="text-zinc-500">:</span>
            <input
              value={v.container}
              onChange={(e) => onUpdate({ container: e.target.value })}
              placeholder="/container/path"
              className={`${inputCls} flex-1`}
            />
            <label className="flex items-center gap-1 text-[10px] text-zinc-600 cursor-pointer">
              <input
                type="checkbox"
                checked={!!v.readonly}
                onChange={(e) => onUpdate({ readonly: e.target.checked })}
                className="accent-orange-500"
              />
              ro
            </label>
          </>
        )}
      />

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={labelCls}>Restart policy</label>
          <select
            value={custom.restart}
            onChange={(e) => set('restart', e.target.value as any)}
            className="w-full bg-white rounded-2xl px-4 py-2.5 border border-zinc-200 focus:border-orange-500 text-zinc-900 text-sm outline-none"
          >
            <option value="no">no</option>
            <option value="on-failure">on-failure</option>
            <option value="unless-stopped">unless-stopped</option>
            <option value="always">always</option>
          </select>
        </div>
        <div className="flex items-end pb-2">
          <label className="flex items-center gap-2 text-xs text-zinc-700 cursor-pointer">
            <input
              type="checkbox"
              checked={custom.autoRemove}
              onChange={(e) => set('autoRemove', e.target.checked)}
              className="accent-orange-500"
            />
            <code>--rm</code> on exit
          </label>
        </div>
      </div>

      <div>
        <label className={labelCls}>Command override (optional)</label>
        <input
          value={custom.command}
          onChange={(e) => set('command', e.target.value)}
          placeholder='e.g. "node server.js" — runs via sh -c'
          className={inputCls}
        />
      </div>

      <button
        type="submit"
        disabled={!custom.image.trim()}
        className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-white text-sm font-medium transition-colors mt-2"
      >
        <Play className="w-4 h-4" strokeWidth={2} />
        Run Container
      </button>
    </form>
  );
}

function DynamicRows<T>({
  title,
  rows,
  onAdd,
  onUpdate,
  onRemove,
  render,
}: {
  title: string;
  rows: T[];
  onAdd: () => void;
  onUpdate: (i: number, patch: Partial<T>) => void;
  onRemove: (i: number) => void;
  render: (row: T, onUpdate: (patch: Partial<T>) => void) => React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label className={`${labelCls} mb-0`}>{title}</label>
        <button
          type="button"
          onClick={onAdd}
          className="flex items-center gap-1 text-xs text-orange-600 hover:text-orange-500"
        >
          <Plus className="w-3 h-3" /> Add
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="text-[11px] text-zinc-400 italic">None</p>
      ) : (
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              {render(r, (patch) => onUpdate(i, patch))}
              <button
                type="button"
                onClick={() => onRemove(i)}
                className="w-7 h-7 rounded-full bg-stone-100 hover:bg-red-100 text-zinc-600 hover:text-red-600 flex items-center justify-center"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
