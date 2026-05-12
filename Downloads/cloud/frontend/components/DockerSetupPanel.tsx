'use client';

import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  CheckCircle2,
  XCircle,
  Download,
  Trash2,
  AlertTriangle,
  Loader,
  Play,
  RefreshCw,
  X,
  Terminal as TerminalIcon,
} from 'lucide-react';
import { dockerApi } from '../api/client';

function getBackendUrl(): string {
  if (typeof window === 'undefined') return '';
  const envUrl = process.env.NEXT_PUBLIC_BACKEND_URL;
  if (envUrl) return envUrl;
  return `${window.location.protocol}//${window.location.hostname}:3001`;
}

interface Status {
  installed: boolean;
  running: boolean;
  version?: string;
  composeInstalled?: boolean;
  composeVersion?: string;
  error?: string;
}

type Action = 'install' | 'uninstall' | 'start';

interface SetupModalState {
  action: Action;
  sudoPassword: string;
  showPassword: boolean;
  running: boolean;
  output: string;
  done: boolean;
  success: boolean | null;
}

export default function DockerSetupPanel({
  serverId,
  onStatusChange,
  bare = false,
}: {
  serverId: string;
  onStatusChange?: (status: Status) => void;
  /**
   * When true, the panel renders just the inner status row (banner + action
   * buttons) without its own card chrome or vertical margin. Used by the
   * Docker page to nest it inside a combined hero card with the KPI stats.
   */
  bare?: boolean;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState<SetupModalState | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const outputRef = useRef<HTMLPreElement | null>(null);

  const refresh = async () => {
    if (!serverId) return;
    setLoading(true);
    try {
      const r = await dockerApi.setupStatus(serverId);
      setStatus(r.data);
      onStatusChange?.(r.data);
    } catch (e: any) {
      setStatus({
        installed: false,
        running: false,
        error: e?.response?.data?.error || e?.message || 'Failed to fetch status',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverId]);

  useEffect(() => {
    if (modal && outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [modal?.output]);

  const openModal = (action: Action) => {
    setModal({
      action,
      sudoPassword: '',
      showPassword: false,
      running: false,
      output: '',
      done: false,
      success: null,
    });
  };

  const closeModal = () => {
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    setModal(null);
    refresh();
  };

  const startAction = () => {
    if (!modal) return;
    setModal((m) => (m ? { ...m, running: true, output: '', done: false, success: null } : null));

    const socket = io(`${getBackendUrl()}/setup`, { transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('connect', () => {
      const event =
        modal.action === 'install'
          ? 'docker-install'
          : modal.action === 'uninstall'
            ? 'docker-uninstall'
            : 'docker-start';
      socket.emit(event, { serverId, sudoPassword: modal.sudoPassword || undefined });
    });

    socket.on('start', () => {
      setModal((m) => (m ? { ...m, output: m.output + `\n→ Starting ${modal.action}…\n` } : null));
    });

    socket.on('data', (chunk: string) => {
      setModal((m) => (m ? { ...m, output: m.output + chunk } : null));
    });

    socket.on('done', ({ success, code }: { success: boolean; code: number }) => {
      setModal((m) =>
        m
          ? {
              ...m,
              running: false,
              done: true,
              success,
              output: m.output + `\n${success ? '✓' : '✗'} Process exited with code ${code}\n`,
            }
          : null,
      );
      socket.disconnect();
      socketRef.current = null;
      refresh();
    });

    socket.on('error', (msg: string) => {
      setModal((m) =>
        m
          ? {
              ...m,
              running: false,
              done: true,
              success: false,
              output: m.output + `\n✗ ${msg}\n`,
            }
          : null,
      );
      socket.disconnect();
      socketRef.current = null;
      refresh();
    });

    socket.on('connect_error', (err) => {
      setModal((m) =>
        m
          ? {
              ...m,
              running: false,
              done: true,
              success: false,
              output: m.output + `\n✗ Connection error: ${err.message}\n`,
            }
          : null,
      );
    });
  };

  if (!serverId) return null;

  const banner = (() => {
    if (loading && !status) {
      return (
        <div className="flex items-center gap-3 text-sm text-zinc-600">
          <Loader className="w-4 h-4 animate-spin text-orange-500" />
          Checking Docker status…
        </div>
      );
    }

    if (!status) return null;

    if (status.error && !status.installed) {
      return (
        <div className="flex items-start gap-3 text-sm text-red-600">
          <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" strokeWidth={1.8} />
          <div className="flex-1">
            <div className="font-medium text-red-700 mb-0.5">Cannot reach server</div>
            <div className="text-xs text-red-600/80 leading-relaxed">{status.error}</div>
          </div>
        </div>
      );
    }

    if (!status.installed) {
      return (
        <div className="flex items-center gap-3 text-sm">
          <XCircle className="w-5 h-5 text-zinc-500 flex-shrink-0" strokeWidth={1.6} />
          <div className="flex-1">
            <div className="text-zinc-900 font-medium">Docker not installed</div>
            <div className="text-xs text-zinc-500">
              Click install to set up Docker on this server automatically.
            </div>
          </div>
        </div>
      );
    }

    if (!status.running) {
      return (
        <div className="flex items-center gap-3 text-sm">
          <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0" strokeWidth={1.6} />
          <div className="flex-1">
            <div className="text-zinc-900 font-medium">Docker installed but not running</div>
            <div className="text-xs text-zinc-500 font-mono">{status.version}</div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex items-center gap-3 text-sm">
        <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" strokeWidth={1.8} />
        <div className="flex-1">
          <div className="text-zinc-900 font-medium flex items-center gap-2">
            Docker running
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] uppercase tracking-wider">
              healthy
            </span>
          </div>
          <div className="text-xs text-zinc-500 font-mono">
            {status.version}
            {status.composeVersion && (
              <>
                {' · '}
                {status.composeVersion}
              </>
            )}
          </div>
        </div>
      </div>
    );
  })();

  return (
    <>
      <div
        className={
          bare
            ? 'flex items-center gap-4 flex-wrap'
            : 'bg-white rounded-3xl border border-zinc-200 px-6 py-5 mb-5 flex items-center gap-4 flex-wrap'
        }
      >
        <div className="flex-1 min-w-[200px]">{banner}</div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={refresh}
            disabled={loading}
            className="w-9 h-9 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-700 hover:text-zinc-900 flex items-center justify-center transition-colors disabled:opacity-40"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.8} />
          </button>
          {status?.installed && !status.running && (
            <button
              onClick={() => openModal('start')}
              className="flex items-center gap-2 px-4 py-2 rounded-full bg-amber-100 hover:bg-amber-200 border border-amber-200 text-amber-700 text-sm transition-colors"
            >
              <Play className="w-3.5 h-3.5" strokeWidth={2} />
              Start service
            </button>
          )}
          {!status?.installed ? (
            <button
              onClick={() => openModal('install')}
              className="flex items-center gap-2 px-5 py-2 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-medium transition-colors"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={2} />
              Install Docker
            </button>
          ) : (
            <button
              onClick={() => openModal('uninstall')}
              className="flex items-center gap-2 px-4 py-2 rounded-full bg-stone-100 hover:bg-red-100 border border-red-200 text-red-600 text-sm transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.8} />
              Uninstall
            </button>
          )}
        </div>
      </div>

      {modal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-2xl flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between p-5 border-b border-zinc-200 flex-shrink-0">
              <div>
                <h2 className="text-2xl font-semibold heading-italic text-zinc-900 capitalize">
                  {modal.action} Docker
                </h2>
                <div className="text-xs text-zinc-500 mt-1">
                  {modal.action === 'install' && 'Runs the official get.docker.com installer'}
                  {modal.action === 'uninstall' && 'Removes Docker packages and data directories'}
                  {modal.action === 'start' && 'systemctl start docker && systemctl enable docker'}
                </div>
              </div>
              <button
                onClick={closeModal}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-auto">
              {!modal.running && !modal.done && (
                <>
                  <div>
                    <label className="block text-xs text-zinc-600 mb-2">
                      Sudo password{' '}
                      <span className="text-zinc-400">
                        (leave blank if passwordless sudo is configured)
                      </span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        type={modal.showPassword ? 'text' : 'password'}
                        value={modal.sudoPassword}
                        onChange={(e) =>
                          setModal((m) => (m ? { ...m, sudoPassword: e.target.value } : null))
                        }
                        placeholder="••••••••"
                        autoFocus
                        className="flex-1 bg-white rounded-full px-5 py-3 border border-zinc-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-200 text-zinc-900 placeholder:text-zinc-400 outline-none transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setModal((m) => (m ? { ...m, showPassword: !m.showPassword } : null))
                        }
                        className="px-4 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-600 hover:text-zinc-900 text-xs transition-colors"
                      >
                        {modal.showPassword ? 'hide' : 'show'}
                      </button>
                    </div>
                  </div>

                  {modal.action === 'uninstall' && (
                    <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 flex items-start gap-3 text-sm">
                      <AlertTriangle className="w-4 h-4 mt-0.5 text-red-600 flex-shrink-0" />
                      <div className="text-red-700">
                        <div className="font-medium mb-1">This will remove Docker entirely</div>
                        <div className="text-xs text-red-600/80 leading-relaxed">
                          All containers, images, volumes, and data in <code>/var/lib/docker</code>{' '}
                          will be deleted permanently.
                        </div>
                      </div>
                    </div>
                  )}

                  <button
                    onClick={startAction}
                    className="w-full px-5 py-3 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2"
                  >
                    <TerminalIcon className="w-4 h-4" strokeWidth={2} />
                    Run on server
                  </button>
                </>
              )}

              {(modal.running || modal.done) && (
                <>
                  <div className="flex items-center gap-2 text-xs text-zinc-600">
                    {modal.running ? (
                      <>
                        <Loader className="w-3 h-3 animate-spin text-orange-500" />
                        <span>Running… do not close this window</span>
                      </>
                    ) : modal.success ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-600">Completed successfully</span>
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
                    className="bg-zinc-900 rounded-2xl border border-zinc-800 p-4 text-xs text-orange-300 font-mono overflow-auto max-h-[50vh] whitespace-pre-wrap"
                  >
                    {modal.output || '...'}
                  </pre>

                  {modal.done && (
                    <button
                      onClick={closeModal}
                      className="w-full px-5 py-3 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-900 text-sm transition-colors"
                    >
                      Close
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
