import { Client, ConnectConfig } from 'ssh2';
import db from '../db/index.js';

interface ServerRecord {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  auth_type: string;
  password?: string;
  private_key?: string;
}

interface SSHConnection {
  client: Client;
  serverId: string;
  lastUsed: number;
}

const connectionPool = new Map<string, SSHConnection>();

export function getServerConfig(serverId: string): ServerRecord | null {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(serverId) as ServerRecord | undefined;
  return server || null;
}

export async function getConnection(serverId: string): Promise<Client> {
  const existing = connectionPool.get(serverId);
  if (existing) {
    existing.lastUsed = Date.now();
    return existing.client;
  }

  const server = getServerConfig(serverId);
  if (!server) throw new Error(`Server ${serverId} not found`);

  return createConnection(server);
}

export async function createConnection(server: ServerRecord): Promise<Client> {
  return new Promise((resolve, reject) => {
    const client = new Client();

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

    client.on('ready', () => {
      connectionPool.set(server.id, {
        client,
        serverId: server.id,
        lastUsed: Date.now(),
      });
      resolve(client);
    });

    client.on('error', (err) => {
      connectionPool.delete(server.id);
      reject(err);
    });

    client.on('close', () => {
      connectionPool.delete(server.id);
    });

    client.connect(config);
  });
}

export async function exec(serverId: string, command: string, timeout = 30000): Promise<{ stdout: string; stderr: string; code: number }> {
  const client = await getConnection(serverId);

  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    let timer: NodeJS.Timeout;

    client.exec(command, (err, stream) => {
      if (err) return reject(err);

      timer = setTimeout(() => {
        stream.destroy();
        reject(new Error(`Command timed out after ${timeout}ms`));
      }, timeout);

      stream.on('close', (code: number) => {
        clearTimeout(timer);
        resolve({ stdout, stderr, code });
      });

      stream.on('data', (data: Buffer) => {
        stdout += data.toString();
      });

      stream.stderr.on('data', (data: Buffer) => {
        stderr += data.toString();
      });
    });
  });
}

export async function execStream(
  serverId: string,
  command: string,
  onData: (data: string) => void,
  onClose: (code: number) => void
): Promise<void> {
  const client = await getConnection(serverId);

  return new Promise((resolve, reject) => {
    client.exec(command, (err, stream) => {
      if (err) return reject(err);

      stream.on('close', (code: number) => {
        onClose(code);
        resolve();
      });

      stream.on('data', (data: Buffer) => {
        onData(data.toString());
      });

      stream.stderr.on('data', (data: Buffer) => {
        onData(data.toString());
      });
    });
  });
}

export function disconnect(serverId: string): void {
  const conn = connectionPool.get(serverId);
  if (conn) {
    try {
      conn.client.end();
    } catch {}
    connectionPool.delete(serverId);
  }
}

export async function testConnection(serverId: string): Promise<{ success: boolean; error?: string }> {
  try {
    disconnect(serverId);
    const server = getServerConfig(serverId);
    if (!server) return { success: false, error: 'Server not found' };
    await createConnection(server);
    return { success: true };
  } catch (err: any) {
    let message = err?.message || 'Connection failed';
    if (err?.code === 'ECONNREFUSED') {
      message = `Connection refused at ${err.address}:${err.port}. Is SSH running on the host? On macOS enable: System Settings → General → Sharing → Remote Login.`;
    } else if (err?.code === 'ETIMEDOUT' || /timeout/i.test(message)) {
      message = 'Connection timed out. Check the host, port, and firewall.';
    } else if (err?.code === 'ENOTFOUND') {
      message = `Host not found: ${err.hostname}`;
    } else if (/All configured authentication methods failed/i.test(message)) {
      message = 'Authentication failed. Check username and password/key.';
    }
    return { success: false, error: message };
  }
}

// Cleanup stale connections every 5 minutes
setInterval(() => {
  const now = Date.now();
  const STALE_TIMEOUT = 10 * 60 * 1000; // 10 minutes

  for (const [id, conn] of connectionPool.entries()) {
    if (now - conn.lastUsed > STALE_TIMEOUT) {
      try { conn.client.end(); } catch {}
      connectionPool.delete(id);
    }
  }
}, 5 * 60 * 1000);
