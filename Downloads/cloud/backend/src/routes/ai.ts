import { Router } from 'express';
import { runAICommand } from '../services/ai.service.js';

const router = Router();

/**
 * POST /api/ai/command
 * Body: { prompt: string, pageContext?: string }
 *
 * Returns: { text: string, trace: ToolCallTrace[] }
 *
 * Phase 1 — read-only. Any destructive command the LLM attempts is rejected
 * inside the tool wrapper, so this route is safe to expose to the same
 * audience that already has SSH access through the rest of the panel.
 */
router.post('/command', async (req, res) => {
  const prompt = String(req.body?.prompt ?? '').trim();
  const pageContext = req.body?.pageContext ? String(req.body.pageContext) : undefined;
  if (!prompt) {
    return res.status(400).json({ error: 'prompt is required' });
  }
  try {
    const result = await runAICommand({ prompt, pageContext });
    res.json(result);
  } catch (e: any) {
    const msg = e?.message || String(e);
    // Surface "missing API key" cleanly so the frontend can show a setup hint.
    const status = msg.includes('ANTHROPIC_API_KEY') ? 503 : 500;
    res.status(status).json({ error: msg });
  }
});

export default router;
