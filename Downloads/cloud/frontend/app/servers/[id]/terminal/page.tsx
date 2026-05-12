'use client';

import { useState, useEffect, useRef } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { io, Socket } from 'socket.io-client';
import dynamic from 'next/dynamic';
import { serversApi } from '../../../../api/client';

function getBackendUrl(): string {
  if (typeof window === 'undefined') return '';
  const envUrl = process.env.NEXT_PUBLIC_BACKEND_URL;
  if (envUrl) return envUrl;
  return `${window.location.protocol}//${window.location.hostname}:3001`;
}

const TerminalWidget = dynamic(() => import('../../../../components/TerminalWidget'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full bg-[#0F0F0F] rounded-3xl border border-zinc-200 flex items-center justify-center text-zinc-400 text-sm">
      Loading terminal…
    </div>
  ),
});

export default function TerminalPage() {
  const params = useParams<{ id: string }>();
  const serverId = params?.id;

  const [server, setServer] = useState<any>(null);
  const [connected, setConnected] = useState(false);
  const [key, setKey] = useState(0);
  const socketRef = useRef<Socket | null>(null);
  const [socketReady, setSocketReady] = useState(false);

  useEffect(() => {
    if (!serverId) return;

    serversApi.get(serverId).then((r) => setServer(r.data)).catch(() => {});

    const socket = io(`${getBackendUrl()}/terminal`, {
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
    socketRef.current = socket;
    setSocketReady(true);

    return () => {
      socket.disconnect();
    };
  }, [serverId]);

  const reconnect = () => {
    socketRef.current?.disconnect();
    const socket = io(`${getBackendUrl()}/terminal`, {
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
    socketRef.current = socket;
    setKey((k) => k + 1);
    setConnected(false);
  };

  return (
    <div className="flex flex-col gap-3" style={{ minHeight: 'calc(100vh - 8rem)' }}>
      {/* Toolbar */}
      <div className="bg-white border border-zinc-200 rounded-3xl flex items-center px-5 py-3 gap-4 flex-wrap">
        <Link
          href="/servers"
          className="w-9 h-9 rounded-full bg-stone-100 hover:bg-stone-200 text-zinc-700 hover:text-zinc-900 flex items-center justify-center transition-colors"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={1.8} />
        </Link>
        <div className="flex items-center gap-3">
          <span
            className={`w-2 h-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-red-500'}`}
          />
          <span className="text-base font-medium text-zinc-900">
            {server?.name ?? serverId}
          </span>
          {server && (
            <span className="text-xs text-zinc-500 font-mono tabular-nums">
              {server.username}@{server.host}:{server.port}
            </span>
          )}
        </div>
        <div className="flex-1" />
        <div className="flex items-center gap-2 text-xs text-zinc-600">
          {connected ? (
            <>
              <Wifi className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.8} /> Connected
            </>
          ) : (
            <>
              <WifiOff className="w-3.5 h-3.5 text-red-600" strokeWidth={1.8} /> Disconnected
            </>
          )}
        </div>
        <button
          onClick={reconnect}
          className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-stone-100 hover:bg-stone-200 border border-zinc-200 text-zinc-700 hover:text-zinc-900 text-xs transition-colors"
        >
          <RefreshCw className="w-3 h-3" strokeWidth={1.8} />
          Reconnect
        </button>
      </div>

      {/* Terminal — wrap in the same dark chrome the inline view uses */}
      <div className="flex-1 overflow-hidden rounded-3xl border border-zinc-800 bg-[#0F0F0F] shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
        {serverId && socketReady && socketRef.current && (
          <TerminalWidget
            key={key}
            socket={socketRef.current}
            serverId={serverId}
            onConnected={() => setConnected(true)}
            onDisconnected={() => setConnected(false)}
          />
        )}
      </div>
    </div>
  );
}
