import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';
import db from '../db/index.js';
import { runPipeline } from '../services/cicd.service.js';

const router = Router();

router.get('/', (req, res) => {
  const pipelines = db.prepare('SELECT * FROM pipelines ORDER BY created_at DESC').all();
  res.json(pipelines.map((p: any) => ({ ...p, steps: JSON.parse(p.steps || '[]') })));
});

router.post('/', (req, res) => {
  const { name, server_id, trigger_type = 'manual', steps = [], work_dir } = req.body;
  if (!name || !server_id) return res.status(400).json({ error: 'name and server_id are required' });

  const id = uuidv4();
  const webhookSecret = uuidv4();
  db.prepare(`INSERT INTO pipelines (id, name, server_id, trigger_type, webhook_secret, steps) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, name, server_id, trigger_type, webhookSecret, JSON.stringify(steps));

  const pipeline = db.prepare('SELECT * FROM pipelines WHERE id = ?').get(id) as any;
  res.status(201).json({ ...pipeline, steps: JSON.parse(pipeline.steps || '[]') });
});

router.put('/:id', (req, res) => {
  const pipeline = db.prepare('SELECT * FROM pipelines WHERE id = ?').get(req.params.id) as any;
  if (!pipeline) return res.status(404).json({ error: 'Pipeline not found' });

  const { name, trigger_type, steps } = req.body;
  db.prepare(`UPDATE pipelines SET name=?, trigger_type=?, steps=? WHERE id=?`
  ).run(
    name ?? pipeline.name,
    trigger_type ?? pipeline.trigger_type,
    JSON.stringify(steps ?? JSON.parse(pipeline.steps || '[]')),
    req.params.id
  );

  const updated = db.prepare('SELECT * FROM pipelines WHERE id = ?').get(req.params.id) as any;
  res.json({ ...updated, steps: JSON.parse(updated.steps || '[]') });
});

router.delete('/:id', (req, res) => {
  if (!db.prepare('SELECT * FROM pipelines WHERE id = ?').get(req.params.id)) {
    return res.status(404).json({ error: 'Pipeline not found' });
  }
  db.prepare('DELETE FROM pipelines WHERE id = ?').run(req.params.id);
  db.prepare('DELETE FROM pipeline_runs WHERE pipeline_id = ?').run(req.params.id);
  res.json({ success: true });
});

router.post('/:id/run', async (req, res) => {
  const pipeline = db.prepare('SELECT * FROM pipelines WHERE id = ?').get(req.params.id);
  if (!pipeline) return res.status(404).json({ error: 'Pipeline not found' });

  try {
    // Run async — respond immediately with run ID
    const runId = uuidv4();
    db.prepare(`INSERT INTO pipeline_runs (id, pipeline_id, status, output, started_at) VALUES (?, ?, 'running', '', CURRENT_TIMESTAMP)`).run(runId, req.params.id);
    db.prepare(`UPDATE pipelines SET status = 'running', last_run = CURRENT_TIMESTAMP WHERE id = ?`).run(req.params.id);

    // Fire and forget
    runPipeline(req.params.id).catch(console.error);

    res.json({ runId, status: 'running' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id/runs', (req, res) => {
  const runs = db.prepare('SELECT * FROM pipeline_runs WHERE pipeline_id = ? ORDER BY started_at DESC LIMIT 50').all(req.params.id);
  res.json(runs);
});

// Webhook trigger
router.post('/webhook/:pipelineId', async (req, res) => {
  const pipeline = db.prepare('SELECT * FROM pipelines WHERE id = ?').get(req.params.pipelineId) as any;
  if (!pipeline) return res.status(404).json({ error: 'Pipeline not found' });

  // Verify secret if set
  const signature = req.headers['x-hub-signature-256'] as string;
  if (pipeline.webhook_secret && signature) {
    const expected = 'sha256=' + crypto.createHmac('sha256', pipeline.webhook_secret).update(JSON.stringify(req.body)).digest('hex');
    if (signature !== expected) {
      return res.status(401).json({ error: 'Invalid signature' });
    }
  }

  runPipeline(req.params.pipelineId).catch(console.error);
  res.json({ success: true, message: 'Pipeline triggered' });
});

export default router;
