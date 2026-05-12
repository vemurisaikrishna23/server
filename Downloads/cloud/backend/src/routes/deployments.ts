import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import db from '../db/index.js';
import { execStream } from '../services/ssh.service.js';
import { buildDeployCommand } from '../services/deployment.service.js';

const router = Router();

router.get('/', (req, res) => {
  const deployments = db.prepare('SELECT * FROM deployments ORDER BY created_at DESC').all();
  res.json(deployments.map((d: any) => ({ ...d, env_vars: JSON.parse(d.env_vars || '{}') })));
});

router.post('/', (req, res) => {
  const { server_id, name, repo_url, branch = 'main', deploy_path, deploy_script, env_vars = {} } = req.body;
  if (!server_id || !name) return res.status(400).json({ error: 'server_id and name are required' });

  const id = uuidv4();
  db.prepare(`INSERT INTO deployments (id, server_id, name, repo_url, branch, deploy_path, deploy_script, env_vars)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, server_id, name, repo_url || null, branch, deploy_path || null, deploy_script || null, JSON.stringify(env_vars));

  const dep = db.prepare('SELECT * FROM deployments WHERE id = ?').get(id) as any;
  res.status(201).json({ ...dep, env_vars: JSON.parse(dep.env_vars || '{}') });
});

router.put('/:id', (req, res) => {
  const dep = db.prepare('SELECT * FROM deployments WHERE id = ?').get(req.params.id) as any;
  if (!dep) return res.status(404).json({ error: 'Deployment not found' });

  const { name, repo_url, branch, deploy_path, deploy_script, env_vars } = req.body;
  db.prepare(`UPDATE deployments SET name=?, repo_url=?, branch=?, deploy_path=?, deploy_script=?, env_vars=? WHERE id=?`
  ).run(
    name ?? dep.name, repo_url ?? dep.repo_url, branch ?? dep.branch,
    deploy_path ?? dep.deploy_path, deploy_script ?? dep.deploy_script,
    JSON.stringify(env_vars ?? JSON.parse(dep.env_vars || '{}')),
    req.params.id
  );

  const updated = db.prepare('SELECT * FROM deployments WHERE id = ?').get(req.params.id) as any;
  res.json({ ...updated, env_vars: JSON.parse(updated.env_vars || '{}') });
});

router.delete('/:id', (req, res) => {
  const dep = db.prepare('SELECT * FROM deployments WHERE id = ?').get(req.params.id);
  if (!dep) return res.status(404).json({ error: 'Deployment not found' });
  db.prepare('DELETE FROM deployments WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

router.post('/:id/deploy', async (req, res) => {
  const dep = db.prepare('SELECT * FROM deployments WHERE id = ?').get(req.params.id) as any;
  if (!dep) return res.status(404).json({ error: 'Deployment not found' });

  db.prepare('UPDATE deployments SET status = ? WHERE id = ?').run('deploying', req.params.id);

  let output = '';
  const command = buildDeployCommand(dep);

  try {
    await execStream(
      dep.server_id,
      command,
      (data) => { output += data; },
      (code) => {
        const status = code === 0 ? 'success' : 'failed';
        db.prepare('UPDATE deployments SET status=?, last_deployed=CURRENT_TIMESTAMP, last_output=? WHERE id=?')
          .run(status, output.slice(-10000), dep.id);
      }
    );
    res.json({ success: true, output });
  } catch (err: any) {
    db.prepare('UPDATE deployments SET status=?, last_output=? WHERE id=?')
      .run('failed', err.message, req.params.id);
    res.status(500).json({ error: err.message, output });
  }
});

router.get('/:id/status', (req, res) => {
  const dep = db.prepare('SELECT id, status, last_deployed, last_output FROM deployments WHERE id = ?').get(req.params.id);
  if (!dep) return res.status(404).json({ error: 'Deployment not found' });
  res.json(dep);
});

export default router;
