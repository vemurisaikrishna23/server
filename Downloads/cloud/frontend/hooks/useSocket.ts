'use client';

import { useRef } from 'react';
import { io, Socket } from 'socket.io-client';

// Socket.io WebSocket upgrades don't reliably pass through Next.js dev rewrites,
// so connect directly to the backend. In production, set NEXT_PUBLIC_BACKEND_URL.
function getBackendUrl(): string {
  if (typeof window === 'undefined') return '';
  const envUrl = process.env.NEXT_PUBLIC_BACKEND_URL;
  if (envUrl) return envUrl;
  // Default: same host as the page, port 3001
  return `${window.location.protocol}//${window.location.hostname}:3001`;
}

let metricsSocket: Socket | null = null;

export function useMetricsSocket(): Socket | null {
  if (typeof window === 'undefined') {
    return null;
  }
  if (!metricsSocket) {
    metricsSocket = io(`${getBackendUrl()}/metrics`, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
    });
  }
  return metricsSocket;
}

export function useTerminalSocket(): Socket {
  const socketRef = useRef<Socket | null>(null);

  if (!socketRef.current && typeof window !== 'undefined') {
    socketRef.current = io(`${getBackendUrl()}/terminal`, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    });
  }

  return socketRef.current!;
}
