'use client';

import { Suspense, useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  RefreshCw, X, Plus, Container as ContainerIcon,
} from 'lucide-react';
import { serversApi, dockerApi } from '../../api/client';
import DockerImagePullModal from '../../components/DockerImagePullModal';
import RunContainerModal from '../../components/RunContainerModal';
import BindContainerModal from '../../components/BindContainerModal';
import {
  ServerPills, DockerHero, EngineStatsCard, ContainerHeroCard,
  CollapsibleSearch, EmptyState, parseImageSizeMB, formatTotalSize,
} from '../../components/docker/shell';

function ContainersPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialServer = searchParams?.get('server') || '';

  const [servers, setServers] = useState<any[]>([]);
  const [selectedServer, setSelectedServer] = useState<string>(initialServer);
  const [containers, setContainers] = useState<any[]>([]);
  const [images, setImages] = useState<any[]>([]);
  const [loadingContainers, setLoadingContainers] = useState(false);
  const [logsModal, setLogsModal] = useState<{ id: string; name: string; logs: string } | null>(null);
  const [bindingRules, setBindingRules] = useState<any[]>([]);
  const [linkContainer, setLinkContainer] = useState<any | null>(null);
  const [showRunModal, setShowRunModal] = useState(false);
  const [stateFilter, setStateFilter] = useState<'all' | 'running' | 'stopped'>('all');
  const [query, setQuery] = useState('');

  // Sync selectedServer → URL so navigating to /docker/images keeps the host.
  const updateServer = (id: string) => {
    setSelectedServer(id);
    const q = new URLSearchParams();
    if (id) q.set('server', id);
    router.replace(`/docker${q.toString() ? '?' + q.toString() : ''}`, { scroll: false });
  };

  // Load servers list once
  useEffect(() => {
    serversApi.list().then((r) => {
      setServers(r.data);
      if (!selectedServer && r.data.length > 0) updateServer(r.data[0].id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadContainers = useCallback(async () => {
    if (!selectedServer) return;
    setLoadingContainers(true);
    try {
      const r = await dockerApi.listContainers(selectedServer);
      setContainers(r.data);
    } catch {
      setContainers([]);
    } finally {
      setLoadingContainers(false);
    }
  }, [selectedServer]);

  // Images are loaded here too so the engine card can show their count + total size.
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

  useEffect(() => {
    if (!selectedServer) return;
    dockerApi.bindingRules(selectedServer).then((r) => setBindingRules(r.data)).catch(() => setBindingRules([]));
  }, [selectedServer]);

  const linkableMap = useMemo(() => {
    const out: Record<string, boolean> = {};
    for (const c of containers) {
      for (const rule of bindingRules) {
        try {
          if (new RegExp(rule.sourceImagePattern, 'i').test(c.image)) {
            out[c.name] = true;
            break;
          }
        } catch {}
      }
    }
    return out;
  }, [containers, bindingRules]);

  const handleStart = async (id: string) => {
    await dockerApi.startContainer(selectedServer, id);
    loadContainers();
  };
  const handleStop = async (id: string) => {
    await dockerApi.stopContainer(selectedServer, id);
    loadContainers();
  };
  const handleRemove = async (id: string) => {
    if (!confirm('Remove container?')) return;
    await dockerApi.removeContainer(selectedServer, id);
    loadContainers();
  };
  const handleLogs = async (id: string) => {
    const container = containers.find((c: any) => c.id === id);
    try {
      const r = await dockerApi.getContainerLogs(selectedServer, id);
      setLogsModal({ id, name: container?.name || id, logs: r.data.logs });
    } catch (e: any) {
      setLogsModal({ id, name: container?.name || id, logs: e.message });
    }
  };

  const runningCount = containers.filter((c: any) => c.state === 'running').length;
  const stoppedCount = containers.length - runningCount;

  const filteredContainers = useMemo(() => {
    let out = containers;
    if (stateFilter === 'running') out = out.filter((c: any) => c.state === 'running');
    if (stateFilter === 'stopped') out = out.filter((c: any) => c.state !== 'running');
    const q = query.trim().toLowerCase();
    if (q) {
      out = out.filter(
        (c: any) =>
          (c.name || '').toLowerCase().includes(q) ||
          (c.image || '').toLowerCase().includes(q) ||
          (c.id || '').toLowerCase().includes(q),
      );
    }
    return out;
  }, [containers, stateFilter, query]);

  const totalImagesSize = useMemo(() => {
    const total = images.reduce((a, img) => a + parseImageSizeMB(img.size), 0);
    return formatTotalSize(total);
  }, [images]);

  return (
    <div>
      <DockerHero
        count={containers.length}
        noun="Containers"
        serverParam={selectedServer || undefined}
        rightSlot={
          <>
            <CollapsibleSearch value={query} onChange={setQuery} placeholder="Search containers…" />
            <button
              onClick={loadContainers}
              className="w-10 h-10 rounded-full bg-white hover:bg-stone-50 border border-zinc-200 text-zinc-700 hover:text-zinc-900 flex items-center justify-center transition-colors"
              title="Refresh"
            >
              <RefreshCw className="w-4 h-4" strokeWidth={1.8} />
            </button>
            <button
              onClick={() => setShowRunModal(true)}
              disabled={!selectedServer}
              className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-white text-sm font-medium transition-colors shadow-[0_4px_12px_rgba(255,140,66,0.3)]"
            >
              <Plus className="w-4 h-4" strokeWidth={2.4} />
              Run Container
            </button>
          </>
        }
      />

      <ServerPills servers={servers} selectedId={selectedServer} onSelect={updateServer} />

      <EngineStatsCard
        serverId={selectedServer}
        containersTotal={containers.length}
        containersRunning={runningCount}
        imagesCount={images.length}
        imagesSize={totalImagesSize}
      />

      {/* Sub-tabs — All / Running / Stopped */}
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        {[
          { v: 'all' as const, label: 'All', count: containers.length },
          { v: 'running' as const, label: 'Running', count: runningCount },
          { v: 'stopped' as const, label: 'Stopped', count: stoppedCount },
        ].map((t) => {
          const isActive = stateFilter === t.v;
          return (
            <button
              key={t.v}
              onClick={() => setStateFilter(t.v)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors flex items-center gap-1.5 ${
                isActive
                  ? 'bg-zinc-900 text-white'
                  : 'bg-white border border-zinc-200 text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {t.label}
              <span className={`tabular-nums text-[10px] ${isActive ? 'text-white/70' : 'text-zinc-400'}`}>
                {t.count}
              </span>
            </button>
          );
        })}
      </div>

      {!selectedServer ? (
        <EmptyState
          title="Pick a server to inspect Docker"
          hint="Use the server pills above. Each host has its own Docker engine."
        />
      ) : loadingContainers ? (
        <div className="bg-white border border-zinc-200 rounded-3xl p-12 flex items-center justify-center text-zinc-500 text-sm">
          <RefreshCw className="w-4 h-4 animate-spin mr-2 text-orange-500" />
          Loading containers…
        </div>
      ) : filteredContainers.length === 0 ? (
        <EmptyState
          title="No containers"
          hint={
            containers.length === 0
              ? 'Pull an image and click Run Container to spin up your first.'
              : 'Nothing matches the current filter.'
          }
          icon={<ContainerIcon className="w-5 h-5" strokeWidth={1.8} />}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredContainers.map((c: any) => (
            <ContainerHeroCard
              key={c.id}
              container={c}
              linkable={!!linkableMap[c.name]}
              onStart={() => handleStart(c.id)}
              onStop={() => handleStop(c.id)}
              onRemove={() => handleRemove(c.id)}
              onLogs={() => handleLogs(c.id)}
              onLink={() => setLinkContainer(c)}
            />
          ))}
        </div>
      )}

      {/* ── Modals ── */}
      {linkContainer && selectedServer && (
        <BindContainerModal
          serverId={selectedServer}
          source={linkContainer}
          allContainers={containers}
          onClose={() => setLinkContainer(null)}
          onComplete={() => {
            loadContainers();
            setLinkContainer(null);
          }}
        />
      )}

      {showRunModal && selectedServer && (
        <RunContainerModal
          serverId={selectedServer}
          serverHost={servers.find((s: any) => s.id === selectedServer)?.host || 'localhost'}
          availableImages={images
            .filter((i: any) => i.repository !== '<none>' && i.tag !== '<none>')
            .map((i: any) => `${i.repository}:${i.tag}`)}
          onClose={() => setShowRunModal(false)}
          onComplete={loadContainers}
        />
      )}

      {logsModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-3xl flex flex-col max-h-[80vh]">
            <div className="flex items-center justify-between p-5 border-b border-zinc-200 flex-shrink-0">
              <div>
                <p className="text-xs text-zinc-500 mb-1">Container Logs</p>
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
              <pre className="text-xs text-zinc-700 font-mono whitespace-pre-wrap bg-zinc-900 rounded-2xl p-4 text-orange-300/90">
                {logsModal.logs || '(no output)'}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function DockerPage() {
  return (
    <Suspense fallback={<div className="text-zinc-500 text-sm p-6">Loading…</div>}>
      <ContainersPageInner />
    </Suspense>
  );
}
