import { Server as SocketServer, Namespace } from 'socket.io';
import { Client, ConnectConfig } from 'ssh2';
import { getServerConfig } from '../services/ssh.service.js';

export function setupTerminalWS(io: SocketServer): void {
  const terminal: Namespace = io.of('/terminal');

  terminal.on('connection', (socket) => {
    let sshClient: Client | null = null;
    let shellStream: any = null;

    socket.on('connect-ssh', ({ serverId, cols = 80, rows = 24 }: { serverId: string; cols: number; rows: number }) => {
      const server = getServerConfig(serverId);
      if (!server) {
        socket.emit('error', 'Server not found');
        return;
      }

      sshClient = new Client();

      const config: ConnectConfig = {
        host: server.host,
        port: server.port,
        username: server.username,
        readyTimeout: 15000,
      };

      if (server.auth_type === 'key' && server.private_key) {
        config.privateKey = server.private_key;
      } else if (server.password) {
        config.password = server.password;
      }

      sshClient.on('ready', () => {
        sshClient!.shell({ term: 'xterm-256color', cols, rows }, (err, stream) => {
          if (err) {
            socket.emit('error', err.message);
            return;
          }

          shellStream = stream;
          socket.emit('data', '\r\n*** Connected to ' + server.name + ' ***\r\n');

          stream.on('data', (data: Buffer) => {
            socket.emit('data', data.toString('utf8'));
          });

          stream.stderr.on('data', (data: Buffer) => {
            socket.emit('data', data.toString('utf8'));
          });

          stream.on('close', () => {
            socket.emit('data', '\r\n*** Connection closed ***\r\n');
            socket.emit('disconnected');
            shellStream = null;
          });
        });
      });

      sshClient.on('error', (err) => {
        socket.emit('error', err.message);
      });

      sshClient.on('close', () => {
        socket.emit('disconnected');
        sshClient = null;
        shellStream = null;
      });

      sshClient.connect(config);
    });

    socket.on('data', (data: string) => {
      if (shellStream) {
        shellStream.write(data);
      }
    });

    socket.on('resize', ({ cols, rows }: { cols: number; rows: number }) => {
      if (shellStream) {
        shellStream.setWindow(rows, cols, 0, 0);
      }
    });

    socket.on('disconnect', () => {
      if (shellStream) {
        try { shellStream.end(); } catch {}
        shellStream = null;
      }
      if (sshClient) {
        try { sshClient.end(); } catch {}
        sshClient = null;
      }
    });
  });
}
