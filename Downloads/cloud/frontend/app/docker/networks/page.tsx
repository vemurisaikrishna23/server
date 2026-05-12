'use client';

import { Suspense, useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  RefreshCw, Plus, Network as NetworkIcon, X, Link2,
} from 'lucide-react';
import { serversApi, dockerApi } from '../../../api/client';
import {
  ServerPills, DockerHero, EngineStatsCard, NetworkHeroCard,
  CollapsibleSearch, EmptyState, parseImageSizeMB, formatTotalSize,
  type NetworkRow,
} from '../../../components/docker/shell';

function NetworksPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialServer = searchParams?.get('server') || '';

  const [servers, setServers] = useState<any[]>([]);
  const [selectedServer, setSelectedServer] = useState<string>(initialServer);
  const [containers, setContainers] = useState<any[]>([]);
  const [images, setImages] = useState<any[]>([]);
  const [networks, setNetworks] = useState<NetworkRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');

  // Create-network state
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDriver, setNewDriver] = useState<'bridge' | 'overlay'>('bridge');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Connect-container modal state — { network: 'web' }
  const [connectFor, setConnectFor] = useState<NetworkRow | null>(null);
  const [connectContainer, setConnectContainer] = useState('');

  const updateServer = (id: string) => {
    setSelectedServer(id);
    const q = new URLSearchParams();
    if (id) q.set('server', id);
    router.replace(`/docker/networks${q.toString() ? '?' + q.toString() : ''}`, { scroll: false });
  };

  useEffect(() => {
    serversApi.list().then((r) => {
      setServers(r.data);
      if (!selectedServer && r.data.length > 0) updateServer(r.data[0].id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Group: which containers attach to each network (filled after we load both)
  const enrichNetworks = useCallback(
    (nets: NetworkRow[], containers: any[]): NetworkRow[] => {
      // Compose container.networks if present, fall back to inspect later.
      return nets.map((n) => {
        const attached = containers
          .filter((c: any) =>
            Array.isArray(c.networks)
              ? c.networks.includes(n.name)
              : typeof c.networks === 'string'
                ? c.networks.split(',').map((s: string) => s.trim()).includes(n.name)
                : false,
          )
          .map((c: any) => c.name);
        return { ...n, containers: attached };
      });
    },
    [],
  );

  const loadAll = useCallback(async () => {
    if (!selectedServer) return;
    setLoading(true);
    try {
      const [n, c, i] = await Promise.all([
        dockerApi.listNetworks(selectedServer),
        dockerApi.listContainers(selectedServer),
        dockerApi.listImages(selectedServer).catch(() => ({ data: [] })),
      ]);
      setContainers(c.data);
      setImages(i.data);
      setNetworks(enrichNetworks(n.data, c.data));
    } catch {
      setNetworks([]);
    } finally {
      setLoading(false);
    }
  }, [selectedServer, enrichNetworks]);

  useEffect(() => {
    if (selectedServer) loadAll();
  }, [selectedServer, loadAll]);

  const createNetwork = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    setCreateError(null);
    try {
      await dockerApi.createNetwork(selectedServer, newName.trim(), newDriver);
      setShowCreate(false);
      setNewName('');
      setNewDriver('bridge');
      loadAll();
    } catch (e: any) {
      setCreateError(e.response?.data?.error || e.message || 'Failed to create');
    } finally {
      setCreating(false);
    }
  };

  const removeNetwork = async (n: NetworkRow) => {
    if (!confirm(`Remove network "${n.name}"? Containers using it must be disconnected first.`)) return;
    try {
      await dockerApi.removeNetwork(selectedServer, n.name);
      loadAll();
    } catch (e: any) {
      alert(e.response?.data?.error || e.message || 'Remove failed');
    }
  };

  const disconnectContainer = async (network: NetworkRow, container: string) => {
    if (!confirm(`Disconnect ${container} from ${network.name}?`)) return;
    try {
      await dockerApi.disconnectNetwork(selectedServer, network.name, container);
      loadAll();
    } catch (e: any) {
      alert(e.response?.data?.error || e.message || 'Disconnect failed');
    }
  };

  const connectContainerToNetwork = async () => {
    if (!connectFor || !connectContainer) return;
    try {
      await dockerApi.connectNetwork(selectedServer, connectFor.name, connectContainer);
      setConnectFor(null);
      setConnectContainer('');
      loadAll();
    } catch (e: any) {
      alert(e.response?.data?.error || e.message || 'Connect failed');
    }
  };

  const filteredNetworks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return networks;
    return networks.filter(
      (n) =>
        n.name.toLowerCase().includes(q) ||
        n.driver.toLowerCase().includes(q) ||
        n.id.toLowerCase().includes(q),
    );
  }, [networks, query]);

  const runningCount = containers.filter((c: any) => c.state === 'running').length;
  const totalImagesSize = useMemo(() => {
    const total = images.reduce((a, img) => a + parseImageSizeMB(img.size), 0);
    return formatTotalSize(total);
  }, [images]);

  // Containers not yet attached to the focused network — used to populate the
  // connect picker so the user can't connect a container that's already on it.
  const availableContainersForConnect = useMemo(() => {
    if (!connectFor) return [];
    return containers.filter((c: any) => !(connectFor.containers ?? []).includes(c.name));
  }, [containers, connectFor]);

  return (
    <div>
      <DockerHero
        count={networks.length}
        noun="Networks"
        serverParam={selectedServer || undefined}
        rightSlot={
          <>
            <CollapsibleSearch value={query} onChange={setQuery} placeholder="Search networks…" />
            <button
              onClick={loadAll}
              className="w-10 h-10 rounded-full bg-white hover:bg-stone-50 border border-zinc-200 text-zinc-700 hover:text-zinc-900 flex items-center justify-center transition-colors"
              title="Refresh"
            >
              <RefreshCw className="w-4 h-4" strokeWidth={1.8} />
            </button>
            <button
              onClick={() => setShowCreate(true)}
              disabled={!selectedServer}
              className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-white text-sm font-medium transition-colors shadow-[0_4px_12px_rgba(255,140,66,0.3)]"
            >
              <Plus className="w-4 h-4" strokeWidth={2.4} />
              Create network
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

      {!selectedServer ? (
        <EmptyState
          title="Pick a server to inspect networks"
          hint="Use the server pills above. Each host has its own Docker engine."
          icon={<NetworkIcon className="w-5 h-5" strokeWidth={1.8} />}
        />
      ) : loading ? (
        <div className="bg-white border border-zinc-200 rounded-3xl p-12 flex items-center justify-center text-zinc-500 text-sm">
          <RefreshCw className="w-4 h-4 animate-spin mr-2 text-orange-500" />
          Loading networks…
        </div>
      ) : filteredNetworks.length === 0 ? (
        <EmptyState
          title="No networks"
          hint={
            networks.length === 0
              ? 'Click Create network to add one.'
              : 'Nothing matches the current search.'
          }
          icon={<NetworkIcon className="w-5 h-5" strokeWidth={1.8} />}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredNetworks.map((n) => (
            <NetworkHeroCard
              key={n.id}
              network={n}
              onConnect={() => {
                setConnectFor(n);
                setConnectContainer('');
              }}
              onDisconnect={(c) => disconnectContainer(n, c)}
              onRemove={() => removeNetwork(n)}
            />
          ))}
        </div>
      )}

      {/* ── Create network modal ── */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-md shadow-[0_20px_60px_rgba(0,0,0,0.18)]">
            <div className="flex items-center justify-between p-5 border-b border-zinc-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 flex items-center justify-center text-white shadow-[0_4px_12px_rgba(255,140,66,0.3)]">
                  <NetworkIcon className="w-4 h-4" strokeWidth={2} />
                </div>
                <div>
                  <p className="text-[10px] text-orange-600 uppercase tracking-[0.18em] font-semibold">
                    Create network
                  </p>
                  <p className="text-sm font-semibold text-zinc-900">New Docker network</p>
                </div>
              </div>
              <button
                onClick={() => setShowCreate(false)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" strokeWidth={1.8} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-[10px] text-zinc-500 uppercase tracking-wider mb-1.5">
                  Name
                </label>
                <input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') createNetwork(); }}
                  placeholder="e.g. wordpress-net"
                  autoFocus
                  className="w-full bg-stone-50 rounded-xl px-3.5 py-2.5 border border-zinc-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-200 text-sm font-mono text-zinc-900 outline-none transition-colors"
                />
              </div>
              <div>
                <label className="block text-[10px] text-zinc-500 uppercase tracking-wider mb-1.5">
                  Driver
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['bridge', 'overlay'] as const).map((d) => {
                    const active = newDriver === d;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setNewDriver(d)}
                        className={`text-left rounded-xl border px-3 py-2.5 transition-all ${
                          active
                            ? 'border-orange-400 bg-orange-50/40 shadow-[0_4px_12px_rgba(255,140,66,0.12)]'
                            : 'border-zinc-200 hover:border-zinc-300 bg-white'
                        }`}
                      >
                        <p className={`text-xs font-semibold ${active ? 'text-zinc-900' : 'text-zinc-700'}`}>
                          {d}
                        </p>
                        <p className="text-[10px] text-zinc-500 mt-0.5">
                          {d === 'bridge' ? 'Default · single-host' : 'Multi-host · swarm'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
              {createError && (
                <p className="text-[10px] text-red-600 bg-red-50 border border-red-100 rounded-lg px-2.5 py-1.5">
                  {createError}
                </p>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 px-5 pb-5">
              <button
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-700 text-xs transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={createNetwork}
                disabled={!newName.trim() || creating}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-orange-500 hover:bg-orange-400 disabled:opacity-40 text-white text-xs font-medium transition-colors shadow-[0_4px_12px_rgba(255,140,66,0.3)]"
              >
                {creating ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" strokeWidth={2.4} />}
                Create
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Connect container modal ── */}
      {connectFor && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl border border-zinc-200 w-full max-w-md shadow-[0_20px_60px_rgba(0,0,0,0.18)]">
            <div className="flex items-center justify-between p-5 border-b border-zinc-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-400 to-blue-600 flex items-center justify-center text-white shadow-[0_4px_12px_rgba(59,130,246,0.3)]">
                  <Link2 className="w-4 h-4" strokeWidth={2} />
                </div>
                <div>
                  <p className="text-[10px] text-blue-600 uppercase tracking-[0.18em] font-semibold">
                    Connect to
                  </p>
                  <p className="text-sm font-semibold text-zinc-900 font-mono">{connectFor.name}</p>
                </div>
              </div>
              <button
                onClick={() => setConnectFor(null)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-600 hover:text-zinc-900 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" strokeWidth={1.8} />
              </button>
            </div>
            <div className="p-5">
              {availableContainersForConnect.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center py-6">
                  Every container is already attached to this network.
                </p>
              ) : (
                <>
                  <label className="block text-[10px] text-zinc-500 uppercase tracking-wider mb-1.5">
                    Container
                  </label>
                  <select
                    value={connectContainer}
                    onChange={(e) => setConnectContainer(e.target.value)}
                    className="w-full bg-stone-50 rounded-xl px-3.5 py-2.5 border border-zinc-200 focus:border-orange-500 focus:ring-1 focus:ring-orange-200 text-sm font-mono text-zinc-900 outline-none transition-colors"
                  >
                    <option value="">Pick a container…</option>
                    {availableContainersForConnect.map((c: any) => (
                      <option key={c.id} value={c.name}>
                        {c.name} <span className="text-zinc-400">— {c.image}</span>
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 px-5 pb-5">
              <button
                onClick={() => setConnectFor(null)}
                className="px-4 py-2 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-700 text-xs transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={connectContainerToNetwork}
                disabled={!connectContainer}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-medium transition-colors"
              >
                <Link2 className="w-3 h-3" strokeWidth={2} />
                Connect
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function NetworksPage() {
  return (
    <Suspense fallback={<div className="text-zinc-500 text-sm p-6">Loading…</div>}>
      <NetworksPageInner />
    </Suspense>
  );
}
