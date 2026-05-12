'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Loader, RefreshCw, ExternalLink, Rocket, AlertTriangle, Copy, CheckCircle2,
  Eye, EyeOff, Maximize2, Minimize2,
} from 'lucide-react';
import { dockerApi } from '../api/client';
import RunContainerModal from './RunContainerModal';

interface CSContainer {
  id: string;
  name: string;
  image: string;
  state: string;
  ports: string;
  env?: Record<string, string>;
}

// Find a code-server container in a list returned from /docker/containers
function findCodeServer(list: any[]): CSContainer | null {
  return (
    list.find(
      (c: any) =>
        /codercom\/code-server|linuxserver\/code-server|gitpod\/openvscode-server/i.test(c.image),
    ) || null
  );
}

// Pull the host port out of "0.0.0.0:8443->8080/tcp, [::]:8443->8080/tcp"
function extractHostPort(portsStr: string): string | null {
  const m = portsStr?.match(/(?:0\.0\.0\.0|\[::\]|[\d.]+):(\d+)->/);
  return m ? m[1] : null;
}

export default function VSCodeEmbed({
  serverId,
  serverHost,
}: {
  serverId: string;
  serverHost: string;
}) {
  const [container, setContainer] = useState<CSContainer | null>(null);
  const [password, setPassword] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [showRunModal, setShowRunModal] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [copied, setCopied] = useState(false);
  const [iframeReady, setIframeReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const detect = useCallback(async () => {
    if (!serverId) return;
    setLoading(true);
    try {
      const r = await dockerApi.listContainers(serverId);
      const cs = findCodeServer(r.data);
      setContainer(cs);
      if (cs) {
        try {
          const env = await dockerApi.inspectEnv(serverId, cs.name);
          setPassword(env.data?.PASSWORD || '');
        } catch {
          setPassword('');
        }
      }
    } finally {
      setLoading(false);
    }
  }, [serverId]);

  useEffect(() => {
    detect();
  }, [detect]);

  const port = container ? extractHostPort(container.ports) : null;
  const url = port && serverHost ? `http://${serverHost}:${port}/` : null;

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-sm text-zinc-500 gap-3">
        <Loader className="w-6 h-6 animate-spin text-orange-500" />
        <p>Looking for code-server on this server…</p>
      </div>
    );
  }

  // ─── Not deployed yet ───
  if (!container) {
    return (
      <>
        <div className="h-full flex flex-col items-center justify-center text-center p-10 gap-5">
          <div className="text-5xl">💻</div>
          <div>
            <h3 className="text-2xl font-semibold heading-italic text-zinc-900">
              No VS Code on this server yet
            </h3>
            <p className="text-sm text-zinc-500 mt-2 max-w-md">
              Launch a code-server container — full VS Code in your browser with extensions,
              integrated terminal, Git, and Docker access. Persistent settings, restart on reboot.
            </p>
          </div>
          <button
            onClick={() => setShowRunModal(true)}
            className="flex items-center gap-2 px-6 py-3 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-medium transition-colors"
          >
            <Rocket className="w-4 h-4" strokeWidth={2} />
            Launch VS Code
          </button>
          <p className="text-[10px] text-zinc-400 max-w-sm">
            Mounts <code className="text-zinc-500">/opt</code> as the workspace and the Docker
            socket so you can manage other containers from VS Code's terminal.
          </p>
        </div>

        {showRunModal && (
          <RunContainerModal
            serverId={serverId}
            serverHost={serverHost}
            availableImages={[]}
            onClose={() => setShowRunModal(false)}
            onComplete={() => {
              setShowRunModal(false);
              setTimeout(detect, 1500); // give Docker a moment to register the new container
            }}
          />
        )}
      </>
    );
  }

  // ─── Container exists but not running ───
  if (container.state !== 'running') {
    return (
      <div className="h-full flex flex-col items-center justify-center text-center p-10 gap-4">
        <AlertTriangle className="w-10 h-10 text-amber-500" strokeWidth={1.5} />
        <div>
          <h3 className="text-lg text-zinc-900 font-medium">
            code-server is installed but {container.state}
          </h3>
          <p className="text-xs text-zinc-500 mt-1 font-mono">{container.name}</p>
        </div>
        <button
          onClick={async () => {
            await dockerApi.startContainer(serverId, container.name);
            setTimeout(detect, 1000);
          }}
          className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-400 text-white text-sm font-medium"
        >
          Start container
        </button>
      </div>
    );
  }

  // ─── Running — embed ───
  return (
    <div
      className={
        fullscreen
          ? 'fixed inset-0 z-50 bg-[#F4F4F0] flex flex-col p-3'
          : 'h-full flex flex-col'
      }
    >
      {/* Toolbar */}
      <div className="px-4 py-2 bg-stone-50 border-b border-zinc-200 flex items-center gap-2 flex-wrap rounded-t-3xl">
        <div className="flex items-center gap-2 text-xs flex-1 min-w-0">
          <CheckCircle2 className="w-3 h-3 text-emerald-600 flex-shrink-0" />
          <span className="text-zinc-700 font-mono truncate">{container.name}</span>
          <span className="text-zinc-400 text-[10px] hidden sm:inline">·</span>
          <a
            href={url || '#'}
            target="_blank"
            rel="noopener noreferrer"
            className="text-orange-600 hover:text-orange-500 font-mono truncate flex items-center gap-1"
          >
            <span className="truncate">{url}</span>
            <ExternalLink className="w-3 h-3 flex-shrink-0" />
          </a>
        </div>

        {password && (
          <div className="flex items-center gap-1.5 bg-white rounded-full px-3 py-1 border border-zinc-200">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500">pw</span>
            <span className="text-xs text-zinc-900 font-mono">
              {showPassword ? password : '••••••••'}
            </span>
            <button
              onClick={() => setShowPassword(!showPassword)}
              className="text-zinc-500 hover:text-zinc-900"
            >
              {showPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            </button>
            <button
              onClick={() => copy(password)}
              className="text-zinc-500 hover:text-zinc-900"
              title="Copy password"
            >
              {copied ? (
                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
            </button>
          </div>
        )}

        <button
          onClick={detect}
          className="w-7 h-7 rounded-full bg-white hover:bg-stone-200 text-zinc-700 flex items-center justify-center border border-zinc-200"
          title="Reconnect"
        >
          <RefreshCw className="w-3 h-3" />
        </button>
        <button
          onClick={() => setFullscreen(!fullscreen)}
          className="w-7 h-7 rounded-full bg-white hover:bg-stone-200 text-zinc-700 flex items-center justify-center border border-zinc-200"
          title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        >
          {fullscreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
        </button>
      </div>

      {/* Embed area */}
      <div className="flex-1 relative bg-[#1E1E1E] overflow-hidden rounded-b-3xl">
        {!iframeReady && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm text-zinc-300 z-10 pointer-events-none">
            <Loader className="w-6 h-6 animate-spin text-orange-400" />
            <p>Connecting to VS Code…</p>
            <p className="text-[10px] text-zinc-500 max-w-sm text-center">
              First-time load takes ~10s while VS Code initializes. If this never appears, your
              browser may be blocking the iframe — use the {url} link above to open in a new tab.
            </p>
          </div>
        )}
        {url && (
          <iframe
            ref={iframeRef}
            src={url}
            title="VS Code"
            className="w-full h-full border-0"
            onLoad={() => setIframeReady(true)}
            allow="clipboard-read; clipboard-write; cross-origin-isolated"
          />
        )}
      </div>
    </div>
  );
}
