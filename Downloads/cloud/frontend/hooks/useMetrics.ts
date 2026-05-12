'use client';

import { useState, useEffect, useRef } from 'react';
import { useMetricsSocket } from './useSocket';

export interface MetricPoint {
  timestamp: number;
  cpu: number;
  memory: { used: number; total: number; percent: number };
  network: { rx: number; tx: number };
  disk: { used: string; total: string; percent: string };
}

export type MetricHistory = MetricPoint[];

const MAX_POINTS = 60;

export function useMetrics(serverIds: string[]) {
  const [metrics, setMetrics] = useState<Record<string, MetricHistory>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [connected, setConnected] = useState(false);
  const socket = useMetricsSocket();
  const subscribedRef = useRef<string[]>([]);
  const serverIdsKey = serverIds.join(',');

  useEffect(() => {
    if (!socket) return;

    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);

    setConnected(socket.connected);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [socket]);

  useEffect(() => {
    if (!socket || !serverIds.length) return;

    const newIds = serverIds.filter((id) => !subscribedRef.current.includes(id));
    if (newIds.length > 0) {
      const send = () => socket.emit('subscribe', { serverIds: newIds });
      if (socket.connected) send();
      else socket.once('connect', send);
      subscribedRef.current = [...subscribedRef.current, ...newIds];
    }

    const handleMetrics = (data: any) => {
      if (!serverIds.includes(data.serverId)) return;
      setErrors((prev) => {
        if (!prev[data.serverId]) return prev;
        const next = { ...prev };
        delete next[data.serverId];
        return next;
      });
      setMetrics((prev) => {
        const history = prev[data.serverId] || [];
        const newPoint: MetricPoint = {
          timestamp: data.timestamp,
          cpu: data.cpu,
          memory: data.memory || { used: 0, total: 1, percent: 0 },
          network: data.network || { rx: 0, tx: 0 },
          disk: data.disk || { used: '0G', total: '0G', percent: '0%' },
        };
        const updated = [...history, newPoint].slice(-MAX_POINTS);
        return { ...prev, [data.serverId]: updated };
      });
    };

    const handleError = (data: { serverId: string; error: string }) => {
      if (!serverIds.includes(data.serverId)) return;
      setErrors((prev) => ({ ...prev, [data.serverId]: data.error }));
    };

    socket.on('metrics', handleMetrics);
    socket.on('metrics-error', handleError);

    return () => {
      socket.off('metrics', handleMetrics);
      socket.off('metrics-error', handleError);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverIdsKey, socket]);

  useEffect(() => {
    return () => {
      if (socket && subscribedRef.current.length > 0) {
        socket.emit('unsubscribe', { serverIds: subscribedRef.current });
        subscribedRef.current = [];
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { metrics, errors, connected, socket };
}
