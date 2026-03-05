/**
 * Agent Test API Routes (STUB)
 *
 * Stubbed - returns empty data.
 * Stubbed to return empty data until agent system is migrated.
 */

import { Router, Request, Response } from 'express';

const router = Router();

// POST /api/agent-test
router.post('/', (_req: Request, res: Response) => {
  res.status(503).json({
    success: false,
    error: 'Agent testing is not available (stub). Agent system has not been migrated.'
  });
});

// POST /api/agent-test/orchestrated
router.post('/orchestrated', (_req: Request, res: Response) => {
  res.status(503).json({
    success: false,
    error: 'Orchestrated agent testing is not available (stub).'
  });
});

// GET /api/agent-test/agents
router.get('/agents', (_req: Request, res: Response) => {
  res.json({ success: true, data: [] });
});

export default router;
