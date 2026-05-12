'use client';

import { Suspense, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Play, Power, FileCode, Terminal, RefreshCw, Folder, Loader,
  Upload, FileText, X, KeyRound, EyeOff, Eye, RotateCcw, ChevronDown,
} from 'lucide-react';
import { serversApi, dockerApi } from '../../../api/client';
import {
  ServerPills, DockerHero, EngineStatsCard,
  EmptyState, parseImageSizeMB, formatTotalSize,
} from '../../../components/docker/shell';

const DEFAULT_COMPOSE = `version: "3.8"
services:
  app:
    image: nginx
    ports:
      - "80:80"
`;

function ComposePageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialServer = searchParams?.get('server') || '';

  const [servers, setServers] = useState<any[]>([]);
  const [selectedServer, setSelectedServer] = useState<string>(initialServer);
  const [containers, setContainers] = useState<any[]>([]);
  const [images, setImages] = useState<any[]>([]);

  const [composePath, setComposePath] = useState('/opt/compose');
  const [composeContent, setComposeContent] = useState(DEFAULT_COMPOSE);
  // Optional .env file written alongside docker-compose.yml. Used for
  // variable substitution (${VAR} in the compose YAML).
  const [envContent, setEnvContent] = useState('');
  const [envMeta, setEnvMeta] = useState<{ name: string; size: number } | null>(null);
  const [envShowValues, setEnvShowValues] = useState(false);
  const [activeTab, setActiveTab] = useState<'yaml' | 'env'>('yaml');
  const envFileInputRef = useRef<HTMLInputElement>(null);
  const [composeOutput, setComposeOutput] = useState('');
  const [composeLoading, setComposeLoading] = useState(false);
  const [lastAction, setLastAction] = useState<'up' | 'down' | 'restart' | null>(null);
  // Restart popover + options
  const [restartOpen, setRestartOpen] = useState(false);
  const [restartTimeoutSec, setRestartTimeoutSec] = useState<number>(10);
  const [restartNoDeps, setRestartNoDeps] = useState(false);
  const [restartScope, setRestartScope] = useState<'all' | 'one'>('all');
  const [restartService, setRestartService] = useState('');

  const updateServer = (id: string) => {
    setSelectedServer(id);
    const q = new URLSearchParams();
    if (id) q.set('server', id);
    router.replace(`/docker/compose${q.toString() ? '?' + q.toString() : ''}`, { scroll: false });
  };

  useEffect(() => {
    serversApi.list().then((r) => {
      setServers(r.data);
      if (!selectedServer && r.data.length > 0) updateServer(r.data[0].id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadContainers = useCallback(async () => {
    if (!selectedServer) return;
    try {
      const r = await dockerApi.listContainers(selectedServer);
      setContainers(r.data);
    } catch {
      setContainers([]);
    }
  }, [selectedServer]);

  const loadImages = useCallback(async () => {
    if (!selectedServer) return;
    try {
      const r = await dockerApi.listImages(selectedServer);
      setImages(r.data);
    } catch {
      setImages([]);
    }
  }, [selectedServer]);

  useEffect(() => {
    if (selectedServer) {
      loadContainers();
      loadImages();
    }
  }, [selectedServer, loadContainers, loadImages]);

  const composeUp = async () => {
    setComposeLoading(true);
    setLastAction('up');
    setComposeOutput('');
    try {
      const r = await dockerApi.composeUp(
        selectedServer,
        composePath,
        composeContent,
        envContent.trim() ? envContent : undefined,
      );
      setComposeOutput(r.data.output);
      loadContainers();
    } catch (e: any) {
      setComposeOutput(e.response?.data?.error || e.message);
    } finally {
      setComposeLoading(false);
    }
  };

  const composeRestart = async () => {
    setComposeLoading(true);
    setLastAction('restart');
    setComposeOutput('');
    setRestartOpen(false);
    try {
      const r = await dockerApi.composeRestart(selectedServer, composePath, {
        timeoutSec: restartTimeoutSec,
        noDeps: restartNoDeps,
        services:
          restartScope === 'one' && restartService.trim() ? [restartService.trim()] : undefined,
      });
      setComposeOutput(r.data.output);
      loadContainers();
    } catch (e: any) {
      setComposeOutput(e.response?.data?.error || e.message);
    } finally {
      setComposeLoading(false);
    }
  };

  const composeDown = async () => {
    setComposeLoading(true);
    setLastAction('down');
    try {
      const r = await dockerApi.composeDown(selectedServer, composePath);
      setComposeOutput(r.data.output);
      loadContainers();
    } catch (e: any) {
      setComposeOutput(e.response?.data?.error || e.message);
    } finally {
      setComposeLoading(false);
    }
  };

  // Service names from the YAML — used by the restart popover so the user can
  // pick which service to restart. Naïve regex parser; good enough for typical
  // compose files where service keys live two spaces under `services:`.
  const serviceNames = useMemo(() => {
    const lines = composeContent.split('\n');
    const out: string[] = [];
    let inServices = false;
    let baseIndent = -1;
    for (const line of lines) {
      if (/^services\s*:\s*$/i.test(line)) {
        inServices = true;
        baseIndent = -1;
        continue;
      }
      if (!inServices) continue;
      if (/^\S/.test(line)) {
        // Top-level key — out of `services:` block
        inServices = false;
        continue;
      }
      const m = line.match(/^(\s+)([A-Za-z0-9._-]+)\s*:\s*$/);
      if (!m) continue;
      const indent = m[1].length;
      if (baseIndent === -1) baseIndent = indent;
      if (indent === baseIndent) out.push(m[2]);
    }
    return out;
  }, [composeContent]);

  const serviceCount = serviceNames.length;

  // Count valid KEY=value lines in the env content, ignoring comments + blanks.
  const envKeyCount = useMemo(() => {
    return envContent
      .split('\n')
      .filter((l) => /^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(l.trim()))
      .length;
  }, [envContent]);

  const readEnvFile = (file: File) => {
    if (file.size > 64 * 1024) {
      alert('That .env file looks too large (>64 KB).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result ?? '');
      // Strip BOM + normalise CRLF
      const cleaned = raw.replace(/^﻿/, '').replace(/\r\n/g, '\n');
      setEnvContent(cleaned);
      setEnvMeta({ name: file.name, size: file.size });
      setActiveTab('env');
    };
    reader.readAsText(file);
  };

  const onEnvFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) readEnvFile(file);
    e.target.value = '';
  };

  // For masked display: replace value chars with • but keep KEY= and structure
  const renderMaskedEnv = (s: string): string =>
    s.split('\n')
      .map((line) => {
        if (!line.trim() || line.trim().startsWith('#')) return line;
        const idx = line.indexOf('=');
        if (idx === -1) return line;
        const key = line.slice(0, idx + 1);
        const val = line.slice(idx + 1);
        if (!val) return line;
        return key + '•'.repeat(Math.min(val.length, 32));
      })
      .join('\n');

  const runningCount = containers.filter((c: any) => c.state === 'running').length;
  const totalImagesSize = useMemo(() => {
    const total = images.reduce((a, img) => a + parseImageSizeMB(img.size), 0);
    return formatTotalSize(total);
  }, [images]);

  return (
    <div>
      <DockerHero
        count={serviceCount}
        noun="Services"
        serverParam={selectedServer || undefined}
        rightSlot={null}
      />

      <ServerPills servers={servers} selectedId={selectedServer} onSelect={updateServer} />

      <EngineStatsCard
        serverId={selectedServer}
        containersTotal={containers.length}
        containersRunning={runningCount}
        imagesCount={images.length}
        imagesSize={totalImagesSize}
      />

      {!selectedServer ? (
        <EmptyState
          title="Pick a server to run Compose"
          hint="Use the server pills above. The Compose file is sent to the host's filesystem."
          icon={<FileCode className="w-5 h-5" strokeWidth={1.8} />}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_minmax(0,520px)] gap-4">
          {/* ── Editor card ── */}
          <div className="relative bg-white border border-zinc-200 rounded-3xl overflow-hidden shadow-[0_2px_16px_rgba(0,0,0,0.04)]">
            <div className="pointer-events-none absolute inset-0 rounded-3xl overflow-hidden">
              <div className="absolute -top-12 -right-12 w-44 h-44 rounded-full bg-orange-200/40 blur-3xl" />
            </div>

            {/* Header */}
            <div className="relative flex items-center gap-3 px-5 py-4 border-b border-zinc-100">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 flex items-center justify-center text-white shadow-[0_4px_12px_rgba(255,140,66,0.3)] flex-shrink-0">
                <FileCode className="w-4 h-4" strokeWidth={2} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[10px] uppercase tracking-[0.18em] font-semibold text-orange-600">
                  docker-compose.yml
                </p>
                <p className="text-sm text-zinc-700 font-medium">
                  Edit · {serviceCount} service{serviceCount === 1 ? '' : 's'} declared
                </p>
              </div>
            </div>

            {/* Path input */}
            <div className="relative px-5 pt-4">
              <label className="block text-[10px] text-zinc-500 uppercase tracking-wider mb-1.5">
                Compose directory (on server)
              </label>
              <div className="relative">
                <Folder className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400" strokeWidth={1.8} />
                <input
                  className="w-full bg-stone-50 rounded-xl pl-10 pr-4 py-2.5 border border-zinc-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-200 text-zinc-900 placeholder:text-zinc-400 font-mono text-sm outline-none"
                  value={composePath}
                  onChange={(e) => setComposePath(e.target.value)}
                />
              </div>
            </div>

            {/* ── Tabbed editor — YAML / .env in one dark window ── */}
            <div className="relative px-5 pt-4 pb-5">
              <label className="block text-[10px] text-zinc-500 uppercase tracking-wider mb-1.5">
                {activeTab === 'yaml' ? 'YAML' : '.env'}
              </label>
              <div className="relative rounded-2xl border border-zinc-200 overflow-hidden bg-[#0F0F0F]">
                {/* Title bar — traffic lights + active file path */}
                <div className="flex items-center gap-1.5 px-3 py-2 border-b border-zinc-800/70">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#FF5F57]" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[#FEBC2E]" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[#28C840]" />
                  <span className="ml-3 text-[10px] text-zinc-400 font-mono truncate">
                    {composePath}/{activeTab === 'yaml' ? 'docker-compose.yml' : '.env'}
                  </span>
                  {activeTab === 'env' && envMeta && (
                    <span className="ml-auto inline-flex items-center gap-1 text-[10px] text-emerald-300/80 font-mono">
                      <FileText className="w-2.5 h-2.5" strokeWidth={1.8} />
                      {envMeta.name} · {envMeta.size}B
                    </span>
                  )}
                </div>

                {/* Tab strip — Chrome / iTerm style */}
                <div className="flex items-center gap-px px-2 pt-1.5 border-b border-zinc-800/70 bg-[#0F0F0F]">
                  <EditorTab
                    active={activeTab === 'yaml'}
                    onClick={() => setActiveTab('yaml')}
                    icon={<FileCode className="w-3 h-3 text-orange-400" strokeWidth={2} />}
                    label="docker-compose.yml"
                    badge={`${serviceCount} svc`}
                    badgeTone={serviceCount > 0 ? 'orange' : 'idle'}
                  />
                  <EditorTab
                    active={activeTab === 'env'}
                    onClick={() => setActiveTab('env')}
                    icon={<KeyRound className="w-3 h-3 text-emerald-400" strokeWidth={2} />}
                    label=".env"
                    badge={envKeyCount > 0 ? `${envKeyCount} var${envKeyCount === 1 ? '' : 's'}` : 'empty'}
                    badgeTone={envKeyCount > 0 ? 'emerald' : 'idle'}
                  />

                  {/* Right-side actions — context-sensitive to the active tab */}
                  <div className="ml-auto flex items-center gap-1 pr-1 pb-1.5">
                    {activeTab === 'env' && envContent && (
                      <button
                        type="button"
                        onClick={() => setEnvShowValues((v) => !v)}
                        className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                        title={envShowValues ? 'Hide values' : 'Show values'}
                      >
                        {envShowValues ? (
                          <><EyeOff className="w-2.5 h-2.5" strokeWidth={1.8} />Mask</>
                        ) : (
                          <><Eye className="w-2.5 h-2.5" strokeWidth={1.8} />Reveal</>
                        )}
                      </button>
                    )}
                    {activeTab === 'env' && (
                      <button
                        type="button"
                        onClick={() => envFileInputRef.current?.click()}
                        className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] text-orange-400 hover:text-orange-300 hover:bg-zinc-800 transition-colors"
                      >
                        <Upload className="w-2.5 h-2.5" strokeWidth={2.2} />
                        Upload
                      </button>
                    )}
                    {activeTab === 'env' && envContent && (
                      <button
                        type="button"
                        onClick={() => { setEnvContent(''); setEnvMeta(null); }}
                        className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] text-zinc-500 hover:text-white hover:bg-zinc-800 transition-colors"
                        title="Clear .env"
                      >
                        <X className="w-2.5 h-2.5" strokeWidth={2} />
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {/* Editor body — one textarea per tab, swap by active */}
                {activeTab === 'yaml' ? (
                  <textarea
                    className="w-full bg-[#0F0F0F] text-orange-100 placeholder:text-zinc-500 font-mono text-xs leading-relaxed resize-none outline-none p-4"
                    rows={16}
                    spellCheck={false}
                    value={composeContent}
                    onChange={(e) => setComposeContent(e.target.value)}
                  />
                ) : (
                  <textarea
                    className="w-full bg-[#0F0F0F] text-emerald-100 placeholder:text-zinc-500 font-mono text-xs leading-relaxed resize-none outline-none p-4"
                    rows={16}
                    spellCheck={false}
                    value={envShowValues || !envContent ? envContent : renderMaskedEnv(envContent)}
                    onChange={(e) => {
                      // Only commit edits when values are revealed, otherwise the
                      // user would be typing into masked output and corrupt secrets.
                      if (envShowValues || !envContent) setEnvContent(e.target.value);
                    }}
                    readOnly={!envShowValues && envContent.length > 0}
                    placeholder={'# KEY=value pairs — referenced as ${KEY} in docker-compose.yml\nDB_PASSWORD=changeme\nPOSTGRES_USER=app\n'}
                  />
                )}
              </div>

              {/* Hidden file input — triggered by Upload */}
              <input
                ref={envFileInputRef}
                type="file"
                accept=".env,.txt,text/plain"
                onChange={onEnvFilePicked}
                className="hidden"
              />
            </div>

            {/* Actions */}
            <div className="relative px-5 pb-5 flex flex-wrap items-center gap-3">
              <button
                onClick={composeUp}
                disabled={composeLoading || !selectedServer}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-white text-sm font-medium transition-colors shadow-[0_4px_12px_rgba(255,140,66,0.3)]"
              >
                {composeLoading && lastAction === 'up' ? (
                  <Loader className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" strokeWidth={2.4} />
                )}
                docker compose up -d
              </button>
              {/* Restart — split button: left half runs with current options,
                  right half opens the options popover. */}
              <div className="relative inline-flex">
                <button
                  onClick={composeRestart}
                  disabled={composeLoading || !selectedServer}
                  className="flex items-center gap-2 pl-5 pr-3 py-2.5 rounded-l-full bg-stone-100 hover:bg-amber-100 border border-amber-200 text-amber-700 disabled:opacity-40 text-sm transition-colors"
                  title={`docker compose restart -t ${restartTimeoutSec}${restartNoDeps ? ' --no-deps' : ''}${restartScope === 'one' && restartService ? ' ' + restartService : ''}`}
                >
                  {composeLoading && lastAction === 'restart' ? (
                    <Loader className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" strokeWidth={2} />
                  )}
                  Restart
                  {restartScope === 'one' && restartService && (
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-md bg-amber-200/60 text-amber-800">
                      {restartService}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setRestartOpen((v) => !v)}
                  disabled={composeLoading || !selectedServer}
                  aria-label="Restart options"
                  aria-expanded={restartOpen}
                  className="flex items-center justify-center pl-1.5 pr-3 py-2.5 rounded-r-full bg-stone-100 hover:bg-amber-100 border border-l-0 border-amber-200 text-amber-700 disabled:opacity-40 transition-colors"
                >
                  <ChevronDown className={`w-3 h-3 transition-transform ${restartOpen ? 'rotate-180' : ''}`} strokeWidth={2.4} />
                </button>

                {restartOpen && (
                  <>
                    <div className="fixed inset-0 z-20" onClick={() => setRestartOpen(false)} />
                    <div className="absolute right-0 top-full mt-2 z-30 w-72 bg-white rounded-2xl border border-zinc-200 shadow-[0_12px_32px_rgba(0,0,0,0.1)] p-3 space-y-3">
                      {/* Scope */}
                      <div>
                        <p className="text-[10px] text-zinc-500 uppercase tracking-wider mb-1.5">
                          Scope
                        </p>
                        <div className="inline-flex items-center rounded-full bg-stone-100 border border-zinc-200 p-0.5 w-full">
                          <button
                            type="button"
                            onClick={() => setRestartScope('all')}
                            className={`flex-1 text-xs px-2.5 py-1 rounded-full transition-colors ${
                              restartScope === 'all'
                                ? 'bg-white text-zinc-900 shadow-sm font-medium'
                                : 'text-zinc-600 hover:text-zinc-900'
                            }`}
                          >
                            All services
                          </button>
                          <button
                            type="button"
                            onClick={() => setRestartScope('one')}
                            className={`flex-1 text-xs px-2.5 py-1 rounded-full transition-colors ${
                              restartScope === 'one'
                                ? 'bg-white text-zinc-900 shadow-sm font-medium'
                                : 'text-zinc-600 hover:text-zinc-900'
                            }`}
                          >
                            One service
                          </button>
                        </div>
                        {restartScope === 'one' && (
                          <div className="mt-2">
                            {serviceNames.length > 0 ? (
                              <select
                                value={restartService}
                                onChange={(e) => setRestartService(e.target.value)}
                                className="w-full bg-stone-50 rounded-lg px-2.5 py-1.5 border border-zinc-200 text-xs font-mono text-zinc-900 outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-200"
                              >
                                <option value="">Pick a service…</option>
                                {serviceNames.map((n) => (
                                  <option key={n} value={n}>{n}</option>
                                ))}
                              </select>
                            ) : (
                              <input
                                value={restartService}
                                onChange={(e) => setRestartService(e.target.value)}
                                placeholder="service name"
                                className="w-full bg-stone-50 rounded-lg px-2.5 py-1.5 border border-zinc-200 text-xs font-mono text-zinc-900 outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-200"
                              />
                            )}
                          </div>
                        )}
                      </div>

                      {/* Timeout */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <p className="text-[10px] text-zinc-500 uppercase tracking-wider">
                            Shutdown grace
                          </p>
                          <span className="text-[10px] text-zinc-700 font-mono tabular-nums">
                            {restartTimeoutSec}s
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={120}
                          step={5}
                          value={restartTimeoutSec}
                          onChange={(e) => setRestartTimeoutSec(parseInt(e.target.value, 10))}
                          className="w-full accent-orange-500"
                        />
                        <p className="text-[10px] text-zinc-400 mt-0.5">
                          How long containers get to shut down before SIGKILL.
                        </p>
                      </div>

                      {/* No-deps toggle */}
                      <label className="flex items-start gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={restartNoDeps}
                          onChange={(e) => setRestartNoDeps(e.target.checked)}
                          className="mt-0.5 accent-orange-500"
                        />
                        <div className="min-w-0">
                          <p className="text-xs text-zinc-900 font-medium">--no-deps</p>
                          <p className="text-[10px] text-zinc-500">
                            Don't restart linked services (e.g. db when restarting web).
                          </p>
                        </div>
                      </label>

                      {/* Preview of the resolved command */}
                      <div className="pt-2 border-t border-zinc-100">
                        <p className="text-[10px] text-zinc-400 uppercase tracking-wider mb-1">
                          Resolves to
                        </p>
                        <code className="block text-[10px] text-zinc-700 font-mono break-all bg-stone-50 rounded-md px-2 py-1.5">
                          docker compose restart -t {restartTimeoutSec}
                          {restartNoDeps && ' --no-deps'}
                          {restartScope === 'one' && restartService && ` ${restartService}`}
                        </code>
                      </div>

                      <button
                        onClick={composeRestart}
                        disabled={composeLoading || !selectedServer || (restartScope === 'one' && !restartService)}
                        className="w-full flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-white text-xs font-medium transition-colors shadow-[0_4px_12px_rgba(245,158,11,0.3)]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" strokeWidth={2.2} />
                        Restart now
                      </button>
                    </div>
                  </>
                )}
              </div>

              <button
                onClick={composeDown}
                disabled={composeLoading || !selectedServer}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-stone-100 hover:bg-red-100 border border-red-200 text-red-600 disabled:opacity-40 text-sm transition-colors"
              >
                {composeLoading && lastAction === 'down' ? (
                  <Loader className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Power className="w-3.5 h-3.5" strokeWidth={2} />
                )}
                docker compose down
              </button>
              <div className="flex-1" />
              <button
                onClick={() => setComposeContent(DEFAULT_COMPOSE)}
                className="text-xs text-zinc-500 hover:text-zinc-900 transition-colors"
              >
                Reset to template
              </button>
            </div>
          </div>

          {/* ── Output console card ── */}
          <div className="relative bg-[#0F0F0F] border border-zinc-800 rounded-3xl overflow-hidden shadow-[0_8px_24px_rgba(0,0,0,0.18)] flex flex-col min-h-[420px]">
            <div className="flex items-center gap-2 px-4 py-2.5 border-b border-zinc-800/70 bg-gradient-to-b from-[#1A1A1A] to-[#0F0F0F]">
              <Terminal className="w-3.5 h-3.5 text-zinc-400" strokeWidth={2} />
              <span className="text-[10px] uppercase tracking-[0.18em] text-zinc-400 font-medium">
                Output
              </span>
              {composeLoading && (
                <span className="inline-flex items-center gap-1 text-[10px] text-orange-300 ml-2">
                  <Loader className="w-3 h-3 animate-spin" />
                  {lastAction === 'down' ? 'tearing down…' : 'launching…'}
                </span>
              )}
              <div className="flex-1" />
              {composeOutput && (
                <button
                  onClick={() => setComposeOutput('')}
                  className="text-[10px] text-zinc-500 hover:text-zinc-200 transition-colors"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex-1 overflow-auto p-4">
              {composeOutput ? (
                <pre className="text-xs text-orange-200/90 font-mono whitespace-pre-wrap leading-relaxed">
                  {composeOutput}
                </pre>
              ) : (
                <p className="text-xs text-zinc-500 font-mono">
                  $ <span className="text-zinc-600">waiting for command…</span>
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ComposePage() {
  return (
    <Suspense fallback={<div className="text-zinc-500 text-sm p-6">Loading…</div>}>
      <ComposePageInner />
    </Suspense>
  );
}

/* ─── EditorTab — pill tab for the YAML / .env switcher ─── */
function EditorTab({
  active,
  onClick,
  icon,
  label,
  badge,
  badgeTone,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  badge?: string;
  badgeTone?: 'orange' | 'emerald' | 'idle';
}) {
  const badgeCls =
    badgeTone === 'orange'
      ? 'bg-orange-500/20 text-orange-300 border-orange-400/30'
      : badgeTone === 'emerald'
        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30'
        : 'bg-zinc-800 text-zinc-500 border-zinc-700';
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative flex items-center gap-2 pl-3 pr-2.5 py-1.5 text-[11px] rounded-t-md select-none transition-colors ${
        active
          ? 'bg-[#1A1A1A] text-white border-t border-x border-zinc-800'
          : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
      }`}
    >
      {icon}
      <span className="font-mono">{label}</span>
      {badge && (
        <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] uppercase tracking-wider border ${badgeCls}`}>
          {badge}
        </span>
      )}
      {active && (
        <span className="absolute left-0 right-0 -bottom-px h-px bg-[#1A1A1A]" />
      )}
    </button>
  );
}
