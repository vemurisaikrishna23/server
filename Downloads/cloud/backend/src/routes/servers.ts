import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db/index.js';
import { testConnection, exec, disconnect } from '../services/ssh.service.js';
import { collectMetrics } from '../services/monitoring.service.js';
import { getSystemInfo, clearSystemInfoCache } from '../services/system-info.service.js';

const router = Router();

router.get('/', (req, res) => {
  const servers = db.prepare('SELECT * FROM servers ORDER BY created_at DESC').all() as any[];
  res.json(servers.map(s => ({ ...s, tags: JSON.parse(s.tags || '[]') })));
});

router.post('/', (req, res) => {
  const { name, host, port = 22, username, auth_type = 'password', password, private_key, tags = [] } = req.body;
  if (!name || !host || !username) {
    return res.status(400).json({ error: 'name, host, username are required' });
  }
  const id = uuidv4();
  db.prepare(`INSERT INTO servers (id, name, host, port, username, auth_type, password, private_key, tags)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, name, host, port, username, auth_type, password || null, private_key || null, JSON.stringify(tags));

  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(id) as any;
  res.status(201).json({ ...server, tags: JSON.parse(server.tags || '[]') });
});

router.get('/:id', (req, res) => {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.id) as any;
  if (!server) return res.status(404).json({ error: 'Server not found' });
  res.json({ ...server, tags: JSON.parse(server.tags || '[]') });
});

router.put('/:id', (req, res) => {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.id) as any;
  if (!server) return res.status(404).json({ error: 'Server not found' });

  const { name, host, port, username, auth_type, password, private_key, tags } = req.body;
  db.prepare(`UPDATE servers SET name=?, host=?, port=?, username=?, auth_type=?, password=?, private_key=?, tags=? WHERE id=?`
  ).run(
    name ?? server.name, host ?? server.host, port ?? server.port,
    username ?? server.username, auth_type ?? server.auth_type,
    password !== undefined ? password : server.password,
    private_key !== undefined ? private_key : server.private_key,
    JSON.stringify(tags ?? JSON.parse(server.tags || '[]')),
    req.params.id
  );

  // Disconnect cached connection since creds may have changed
  disconnect(req.params.id);
  clearSystemInfoCache(req.params.id);

  const updated = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.id) as any;
  res.json({ ...updated, tags: JSON.parse(updated.tags || '[]') });
});

router.delete('/:id', (req, res) => {
  const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.id);
  if (!server) return res.status(404).json({ error: 'Server not found' });
  disconnect(req.params.id);
  db.prepare('DELETE FROM servers WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

router.post('/:id/test', async (req, res) => {
  try {
    const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(req.params.id);
    if (!server) return res.status(404).json({ error: 'Server not found' });

    const result = await testConnection(req.params.id);
    const status = result.success ? 'online' : 'offline';
    db.prepare('UPDATE servers SET status = ? WHERE id = ?').run(status, req.params.id);

    res.json({ success: result.success, status, error: result.error });
  } catch (err: any) {
    db.prepare('UPDATE servers SET status = ? WHERE id = ?').run('offline', req.params.id);
    res.json({ success: false, status: 'offline', error: err.message });
  }
});

router.get('/:id/system', async (req, res) => {
  try {
    const info = await getSystemInfo(req.params.id);
    res.json(info);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id/metrics', async (req, res) => {
  try {
    const metrics = await collectMetrics(req.params.id);
    if (!metrics) return res.status(500).json({ error: 'Failed to collect metrics' });
    let uptime = '';
    try {
      const { stdout } = await exec(req.params.id, "uptime -p 2>/dev/null || uptime", 8000);
      uptime = stdout.trim();
    } catch {}
    res.json({ ...metrics, uptime });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
