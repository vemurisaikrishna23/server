import { Router, Request, Response } from 'express';
import db from '../db/index.js';
import {
  getFirewallStatus,
  addFirewallRule,
  removeFirewallRule,
  enableFirewall,
  disableFirewall,
  checkPortReachable,
} from '../services/firewall.service.js';

interface Params {
  serverId: string;
  ruleNumber?: string;
}

const router = Router({ mergeParams: true });

// Use POST for status so the sudo password can be sent in the body
router.post('/status', async (req: Request<Params>, res: Response) => {
  try {
    const { sudoPassword } = req.body as { sudoPassword?: string };
    const status = await getFirewallStatus(req.params.serverId, sudoPassword);
    res.json(status);
  } catch (err: any) {
    res.json({ installed: false, active: false, rules: [], error: err.message });
  }
});

router.post('/rules', async (req: Request<Params>, res: Response) => {
  try {
    const { sudoPassword, action, port, protocol, from } = req.body as any;
    const result = await addFirewallRule(req.params.serverId, sudoPassword, {
      action,
      port: parseInt(port),
      protocol,
      from,
    });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/rules/:ruleNumber/delete', async (req: Request<Params>, res: Response) => {
  try {
    const { sudoPassword } = req.body as { sudoPassword?: string };
    const result = await removeFirewallRule(
      req.params.serverId,
      sudoPassword,
      parseInt(req.params.ruleNumber!),
    );
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/enable', async (req: Request<Params>, res: Response) => {
  try {
    const { sudoPassword } = req.body as { sudoPassword?: string };
    const result = await enableFirewall(req.params.serverId, sudoPassword);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/disable', async (req: Request<Params>, res: Response) => {
  try {
    const { sudoPassword } = req.body as { sudoPassword?: string };
    const result = await disableFirewall(req.params.serverId, sudoPassword);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// Check whether a port on this server is reachable from the public internet
// (i.e., from this backend's network perspective).
router.get('/reachable/:port', async (req: Request<Params & { port: string }>, res: Response) => {
  try {
    const server = db
      .prepare('SELECT host FROM servers WHERE id = ?')
      .get(req.params.serverId) as { host: string } | undefined;
    if (!server) return res.status(404).json({ error: 'Server not found' });
    const port = parseInt(req.params.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return res.status(400).json({ error: 'Invalid port' });
    }
    const result = await checkPortReachable(server.host, port);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
