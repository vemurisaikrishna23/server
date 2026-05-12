import { Router } from 'express';
import db from '../db/index.js';
import { listContainers } from '../services/docker.service.js';

const router = Router();

// Aggregate container counts across all online servers (parallel SSH with per-server timeout)
router.get('/containers', async (_req, res) => {
  const servers = db
    .prepare("SELECT id, name, status FROM servers WHERE status = 'online'")
    .all() as Array<{ id: string; name: string; status: string }>;

  const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T> =>
    Promise.race([
      p,
      new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
    ]);

  const results = await Promise.allSettled(
    servers.map(async (s) => {
      try {
        const containers = await withTimeout(listContainers(s.id), 5000);
        const running = containers.filter((c) => c.state === 'running').length;
        const stopped = containers.length - running;
        return { id: s.id, name: s.name, total: containers.length, running, stopped, error: false };
      } catch (err: any) {
        return {
          id: s.id,
          name: s.name,
          total: 0,
          running: 0,
          stopped: 0,
          error: true,
          errorMsg: err?.message,
        };
      }
    }),
  );

  const byServer = results
    .map((r) => (r.status === 'fulfilled' ? r.value : null))
    .filter(Boolean) as any[];
  const total = byServer.reduce((acc, s) => acc + s.total, 0);
  const running = byServer.reduce((acc, s) => acc + s.running, 0);
  const stopped = byServer.reduce((acc, s) => acc + s.stopped, 0);

  res.json({ total, running, stopped, byServer });
});

// Pipeline runs grouped by day (last N days)
router.get('/pipeline-runs', (req, res) => {
  const days = Math.max(1, Math.min(30, parseInt(req.query.days as string) || 7));
  const sinceMs = Date.now() - days * 24 * 60 * 60 * 1000;
  const since = new Date(sinceMs).toISOString();

  const runs = db
    .prepare(
      `SELECT
         date(started_at) as day,
         status,
         COUNT(*) as count
       FROM pipeline_runs
       WHERE started_at >= ?
       GROUP BY date(started_at), status`,
    )
    .all(since) as Array<{ day: string; status: string; count: number }>;

  const summary: Record<
    string,
    { day: string; total: number; success: number; failed: number; running: number }
  > = {};

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
    const key = d.toISOString().split('T')[0];
    summary[key] = { day: key, total: 0, success: 0, failed: 0, running: 0 };
  }

  for (const r of runs) {
    if (!summary[r.day]) continue;
    summary[r.day].total += r.count;
    if (r.status === 'success') summary[r.day].success += r.count;
    else if (r.status === 'failed') summary[r.day].failed += r.count;
    else if (r.status === 'running') summary[r.day].running += r.count;
  }

  res.json(Object.values(summary));
});

// Recent activity feed: combined last N events from deployments and pipeline runs
router.get('/activity', (req, res) => {
  const limit = Math.max(1, Math.min(20, parseInt(req.query.limit as string) || 10));

  const deploys = db
    .prepare(
      `SELECT id, name, status, last_deployed as ts, 'deployment' as type
       FROM deployments
       WHERE last_deployed IS NOT NULL
       ORDER BY last_deployed DESC
       LIMIT ?`,
    )
    .all(limit) as any[];

  const runs = db
    .prepare(
      `SELECT pipeline_runs.id,
              pipelines.name,
              pipeline_runs.status,
              pipeline_runs.started_at as ts,
              'pipeline' as type
       FROM pipeline_runs
       JOIN pipelines ON pipelines.id = pipeline_runs.pipeline_id
       ORDER BY pipeline_runs.started_at DESC
       LIMIT ?`,
    )
    .all(limit) as any[];

  const merged = [...deploys, ...runs]
    .sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime())
    .slice(0, limit);

  res.json(merged);
});

export default router;
