import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db/index.js';
import * as nginxService from '../services/nginx.service.js';
import { getNginxStatus } from '../services/nginx-setup.service.js';

const router = Router();

router.get('/', (req, res) => {
  res.json(db.prepare('SELECT * FROM domains ORDER BY created_at DESC').all());
});

router.post('/', (req, res) => {
  const { server_id, domain, target_port, ssl_email } = req.body;
  if (!server_id || !domain || !target_port) {
    return res.status(400).json({ error: 'server_id, domain, target_port are required' });
  }

  const id = uuidv4();
  const nginxConfig = nginxService.generateNginxConfig({ domain, targetPort: target_port });
  db.prepare(`INSERT INTO domains (id, server_id, domain, target_port, ssl_email, nginx_config) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, server_id, domain, target_port, ssl_email || null, nginxConfig);

  res.status(201).json(db.prepare('SELECT * FROM domains WHERE id = ?').get(id));
});

router.put('/:id', (req, res) => {
  const dom = db.prepare('SELECT * FROM domains WHERE id = ?').get(req.params.id) as any;
  if (!dom) return res.status(404).json({ error: 'Domain not found' });

  const { domain, target_port, ssl_email, ssl_enabled } = req.body;
  const newDomain = domain ?? dom.domain;
  const newPort = target_port ?? dom.target_port;
  const newSslEnabled = ssl_enabled !== undefined ? ssl_enabled : dom.ssl_enabled;

  const nginxConfig = nginxService.generateNginxConfig({
    domain: newDomain,
    targetPort: newPort,
    sslEnabled: !!newSslEnabled,
  });

  db.prepare(`UPDATE domains SET domain=?, target_port=?, ssl_email=?, ssl_enabled=?, nginx_config=? WHERE id=?`
  ).run(newDomain, newPort, ssl_email ?? dom.ssl_email, newSslEnabled, nginxConfig, req.params.id);

  res.json(db.prepare('SELECT * FROM domains WHERE id = ?').get(req.params.id));
});

router.delete('/:id', (req, res) => {
  if (!db.prepare('SELECT * FROM domains WHERE id = ?').get(req.params.id)) {
    return res.status(404).json({ error: 'Domain not found' });
  }
  db.prepare('DELETE FROM domains WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

router.post('/:id/nginx/apply', async (req, res) => {
  const dom = db.prepare('SELECT * FROM domains WHERE id = ?').get(req.params.id) as any;
  if (!dom) return res.status(404).json({ error: 'Domain not found' });
  const { sudoPassword } = req.body as { sudoPassword?: string };

  try {
    const result = await nginxService.applyNginxConfig(
      dom.server_id,
      dom.domain,
      dom.nginx_config,
      sudoPassword,
    );
    if (result.success) {
      db.prepare("UPDATE domains SET status = 'applied' WHERE id = ?").run(req.params.id);
    }
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/ssl/enable', async (req, res) => {
  const dom = db.prepare('SELECT * FROM domains WHERE id = ?').get(req.params.id) as any;
  if (!dom) return res.status(404).json({ error: 'Domain not found' });
  if (!dom.ssl_email) return res.status(400).json({ error: 'SSL email required' });
  const { sudoPassword } = req.body as { sudoPassword?: string };

  try {
    const result = await nginxService.enableSSL(
      dom.server_id,
      dom.domain,
      dom.ssl_email,
      sudoPassword,
    );
    if (result.success) {
      const newConfig = nginxService.generateNginxConfig({
        domain: dom.domain,
        targetPort: dom.target_port,
        sslEnabled: true,
      });
      db.prepare("UPDATE domains SET ssl_enabled = 1, nginx_config = ? WHERE id = ?").run(
        newConfig,
        req.params.id,
      );
    }
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id/setup/status', async (req, res) => {
  const dom = db.prepare('SELECT * FROM domains WHERE id = ?').get(req.params.id) as any;
  if (!dom) return res.status(404).json({ error: 'Domain not found' });
  try {
    const status = await getNginxStatus(dom.server_id);
    res.json(status);
  } catch (err: any) {
    res.json({ nginxInstalled: false, nginxRunning: false, certbotInstalled: false, error: err.message });
  }
});

// Server-level nginx status (used by the setup panel, before any domain exists)
router.get('/_/setup/status/:serverId', async (req, res) => {
  try {
    const status = await getNginxStatus(req.params.serverId);
    res.json(status);
  } catch (err: any) {
    res.json({ nginxInstalled: false, nginxRunning: false, certbotInstalled: false, error: err.message });
  }
});

// DNS lookup: tell the user whether their domain currently points to this server
router.get('/_/dns/:domain', async (req, res) => {
  const dnsModule = await import('dns').then((m) => m.promises);
  const domain = req.params.domain;
  if (!/^[a-zA-Z0-9.-]+$/.test(domain)) return res.status(400).json({ error: 'Invalid domain' });
  try {
    const [a, aaaa] = await Promise.allSettled([
      dnsModule.resolve4(domain),
      dnsModule.resolve6(domain),
    ]);
    res.json({
      a: a.status === 'fulfilled' ? a.value : [],
      aaaa: aaaa.status === 'fulfilled' ? aaaa.value : [],
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id/ssl/status', async (req, res) => {
  const dom = db.prepare('SELECT * FROM domains WHERE id = ?').get(req.params.id) as any;
  if (!dom) return res.status(404).json({ error: 'Domain not found' });

  try {
    const status = await nginxService.getSSLStatus(dom.server_id, dom.domain);
    res.json(status);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
