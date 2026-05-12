'use client';

import { Suspense, useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  RefreshCw, Download, ArrowUpCircle, Loader, Layers,
} from 'lucide-react';
import { serversApi, dockerApi } from '../../../api/client';
import DockerImagePullModal from '../../../components/DockerImagePullModal';
import {
  ServerPills, DockerHero, EngineStatsCard, ImageHeroCard,
  CollapsibleSearch, EmptyState, parseImageSizeMB, formatTotalSize,
} from '../../../components/docker/shell';

function ImagesPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialServer = searchParams?.get('server') || '';

  const [servers, setServers] = useState<any[]>([]);
  const [selectedServer, setSelectedServer] = useState<string>(initialServer);
  const [containers, setContainers] = useState<any[]>([]);
  const [images, setImages] = useState<any[]>([]);
  const [loadingImages, setLoadingImages] = useState(false);
  const [pullModal, setPullModal] = useState<{ image: string } | null>(null);
  const [newImageInput, setNewImageInput] = useState('');
  // State per image ref. `update-available` is new — means we know a newer
  // image exists but haven't pulled yet (the user must click Update).
  const [updateStatus, setUpdateStatus] = useState<
    Record<
      string,
      {
        state: 'checking' | 'up-to-date' | 'update-available' | 'updated' | 'local-only' | 'error';
        message?: string;
      }
    >
  >({});
  const [bulkChecking, setBulkChecking] = useState(false);
  const [bulkSummary, setBulkSummary] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const updateServer = (id: string) => {
    setSelectedServer(id);
    const q = new URLSearchParams();
    if (id) q.set('server', id);
    router.replace(`/docker/images${q.toString() ? '?' + q.toString() : ''}`, { scroll: false });
  };

  useEffect(() => {
    serversApi.list().then((r) => {
      setServers(r.data);
      if (!selectedServer && r.data.length > 0) updateServer(r.data[0].id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadImages = useCallback(async () => {
    if (!selectedServer) return;
    setLoadingImages(true);
    try {
      const r = await dockerApi.listImages(selectedServer);
      setImages(r.data);
    } catch {
      setImages([]);
    } finally {
      setLoadingImages(false);
    }
  }, [selectedServer]);

  // Pull container counts too for the engine card stats.
  const loadContainers = useCallback(async () => {
    if (!selectedServer) return;
    try {
      const r = await dockerApi.listContainers(selectedServer);
      setContainers(r.data);
    } catch {
      setContainers([]);
    }
  }, [selectedServer]);

  useEffect(() => {
    if (selectedServer) {
      loadImages();
      loadContainers();
    }
  }, [selectedServer, loadImages, loadContainers]);

  const imageRef = (img: any): string =>
    img.repository && img.repository !== '<none>' && img.tag && img.tag !== '<none>'
      ? `${img.repository}:${img.tag}`
      : img.id;

  const handlePull = (ref: string) => {
    if (!selectedServer || !ref.trim()) return;
    setPullModal({ image: ref.trim() });
  };

  const handlePullNew = () => {
    if (!newImageInput.trim()) return;
    handlePull(newImageInput.trim());
    setNewImageInput('');
  };

  // Non-destructive: compares digests via `docker manifest inspect`. Reports
  // whether a newer image exists but does NOT pull it.
  const handleCheck = async (ref: string) => {
    if (!selectedServer) return;
    setUpdateStatus((p) => ({ ...p, [ref]: { state: 'checking' } }));
    try {
      const r = await dockerApi.checkImageDigest(selectedServer, ref);
      const { state, error } = r.data as { state: string; error?: string };
      if (state === 'up-to-date') {
        setUpdateStatus((p) => ({ ...p, [ref]: { state: 'up-to-date' } }));
      } else if (state === 'update-available') {
        setUpdateStatus((p) => ({ ...p, [ref]: { state: 'update-available' } }));
      } else if (state === 'local-only') {
        setUpdateStatus((p) => ({ ...p, [ref]: { state: 'local-only' } }));
      } else {
        setUpdateStatus((p) => ({
          ...p,
          [ref]: { state: 'error', message: error || 'Check failed' },
        }));
      }
    } catch (e: any) {
      setUpdateStatus((p) => ({
        ...p,
        [ref]: { state: 'error', message: e?.response?.data?.error || e.message },
      }));
    }
  };

  const handleCheckAll = async () => {
    if (!selectedServer) return;
    setBulkChecking(true);
    setBulkSummary(null);
    const refs = images
      .map((img) => imageRef(img))
      .filter((r) => r.includes(':') && !r.includes('<none>'));
    for (const ref of refs) {
      await handleCheck(ref);
    }
    // Build a summary based on the latest updateStatus we just set
    setUpdateStatus((current) => {
      const updatesAvailable = refs.filter((r) => current[r]?.state === 'update-available').length;
      const upToDate = refs.filter((r) => current[r]?.state === 'up-to-date').length;
      const errors = refs.filter((r) => current[r]?.state === 'error').length;
      const localOnly = refs.filter((r) => current[r]?.state === 'local-only').length;
      const parts: string[] = [];
      if (updatesAvailable > 0) parts.push(`${updatesAvailable} update${updatesAvailable === 1 ? '' : 's'} available`);
      if (upToDate > 0) parts.push(`${upToDate} up to date`);
      if (localOnly > 0) parts.push(`${localOnly} local-only`);
      if (errors > 0) parts.push(`${errors} error${errors === 1 ? '' : 's'}`);
      setBulkSummary(parts.length > 0 ? parts.join(' · ') : 'No registry-backed images to check');
      return current;
    });
    setBulkChecking(false);
  };

  const handleRemoveImage = async (img: any) => {
    if (!selectedServer) return;
    const ref = imageRef(img);
    if (!confirm(`Remove image ${ref}?`)) return;
    try {
      await dockerApi.removeImage(selectedServer, img.id);
      loadImages();
    } catch (e: any) {
      const force = confirm(
        `Could not remove (likely in use). Force remove? Error: ${e?.response?.data?.error || e.message}`,
      );
      if (force) {
        try {
          await dockerApi.removeImage(selectedServer, img.id, true);
          loadImages();
        } catch (e2: any) {
          alert(`Force remove failed: ${e2?.response?.data?.error || e2.message}`);
        }
      }
    }
  };

  // Filter visible images by search query
  const filteredImages = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return images;
    return images.filter(
      (i: any) =>
        (i.repository || '').toLowerCase().includes(q) ||
        (i.tag || '').toLowerCase().includes(q) ||
        (i.id || '').toLowerCase().includes(q),
    );
  }, [images, query]);

  const runningCount = containers.filter((c: any) => c.state === 'running').length;
  const totalImagesSize = useMemo(() => {
    const total = images.reduce((a, img) => a + parseImageSizeMB(img.size), 0);
    return formatTotalSize(total);
  }, [images]);

  return (
    <div>
      <DockerHero
        count={images.length}
        noun="Images"
        serverParam={selectedServer || undefined}
        rightSlot={
          <>
            <CollapsibleSearch value={query} onChange={setQuery} placeholder="Search images…" />
            <button
              onClick={loadImages}
              className="w-10 h-10 rounded-full bg-white hover:bg-stone-50 border border-zinc-200 text-zinc-700 hover:text-zinc-900 flex items-center justify-center transition-colors"
              title="Refresh"
            >
              <RefreshCw className="w-4 h-4" strokeWidth={1.8} />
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

      {/* Pull bar — full-width row to fetch new images + bulk update check */}
      {selectedServer && (
        <div className="bg-white border border-zinc-200 rounded-2xl p-4 mb-4 flex flex-wrap items-center gap-3 shadow-[0_2px_8px_rgba(0,0,0,0.04)]">
          <form
            className="flex-1 min-w-[260px] flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              handlePullNew();
            }}
          >
            <div className="flex-1 relative">
              <Download className="absolute left-4 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-zinc-400" strokeWidth={1.8} />
              <input
                value={newImageInput}
                onChange={(e) => setNewImageInput(e.target.value)}
                placeholder="Pull image (e.g. nginx:1.27, postgres:16-alpine)"
                className="w-full bg-stone-50 rounded-full pl-10 pr-5 py-2.5 border border-zinc-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-200 text-zinc-900 placeholder:text-zinc-400 font-mono text-sm outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!newImageInput.trim() || !selectedServer}
              className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-white text-sm font-medium transition-colors shadow-[0_4px_12px_rgba(255,140,66,0.3)]"
            >
              <Download className="w-3.5 h-3.5" strokeWidth={2} />
              Pull
            </button>
          </form>
          <button
            onClick={handleCheckAll}
            disabled={bulkChecking || images.length === 0}
            className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-700 hover:text-zinc-900 disabled:opacity-40 text-sm transition-colors"
          >
            {bulkChecking ? (
              <Loader className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ArrowUpCircle className="w-3.5 h-3.5" strokeWidth={1.8} />
            )}
            Check all for updates
          </button>
          {bulkSummary && !bulkChecking && (
            <p className="text-[11px] text-zinc-500 w-full">
              <span className="font-semibold text-zinc-700">Summary:</span> {bulkSummary}
              <button
                onClick={() => setBulkSummary(null)}
                className="ml-2 text-zinc-400 hover:text-zinc-900"
                aria-label="Dismiss"
              >
                ×
              </button>
            </p>
          )}
        </div>
      )}

      {!selectedServer ? (
        <EmptyState
          title="Pick a server to inspect images"
          hint="Use the server pills above. Each host has its own image cache."
          icon={<Layers className="w-5 h-5" strokeWidth={1.8} />}
        />
      ) : loadingImages ? (
        <div className="bg-white border border-zinc-200 rounded-3xl p-12 flex items-center justify-center text-zinc-500 text-sm">
          <RefreshCw className="w-4 h-4 animate-spin mr-2 text-orange-500" />
          Loading images…
        </div>
      ) : filteredImages.length === 0 ? (
        <EmptyState
          title="No images"
          hint={
            images.length === 0
              ? 'Pull one above to get started.'
              : 'Nothing matches the current search.'
          }
          icon={<Layers className="w-5 h-5" strokeWidth={1.8} />}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredImages.map((img: any) => {
            const ref = imageRef(img);
            return (
              <ImageHeroCard
                key={img.id}
                image={img}
                updateStatus={updateStatus[ref]}
                onPull={() => handlePull(ref)}
                onCheck={() => handleCheck(ref)}
                onRemove={() => handleRemoveImage(img)}
              />
            );
          })}
        </div>
      )}

      {pullModal && selectedServer && (
        <DockerImagePullModal
          serverId={selectedServer}
          image={pullModal.image}
          onClose={() => setPullModal(null)}
          onComplete={() => {
            loadImages();
            setUpdateStatus((p) => {
              const next = { ...p };
              delete next[pullModal.image];
              return next;
            });
          }}
        />
      )}
    </div>
  );
}

export default function ImagesPage() {
  return (
    <Suspense fallback={<div className="text-zinc-500 text-sm p-6">Loading…</div>}>
      <ImagesPageInner />
    </Suspense>
  );
}
