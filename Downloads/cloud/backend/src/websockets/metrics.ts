import { Server as SocketServer, Namespace } from 'socket.io';
import { subscribe, unsubscribe } from '../services/monitoring.service.js';

export function setupMetricsWS(io: SocketServer): void {
  const metrics: Namespace = io.of('/metrics');

  metrics.on('connection', (socket) => {
    socket.on('subscribe', ({ serverIds }: { serverIds: string[] }) => {
      if (Array.isArray(serverIds) && serverIds.length > 0) {
        socket.join(serverIds);
        subscribe(socket.id, serverIds);
      }
    });

    socket.on('unsubscribe', ({ serverIds }: { serverIds: string[] }) => {
      if (Array.isArray(serverIds)) {
        socket.leave(serverIds[0]);
        unsubscribe(socket.id, serverIds);
      }
    });

    socket.on('disconnect', () => {
      unsubscribe(socket.id);
    });
  });
}
