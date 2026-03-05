/**
 * Agent Configuration API Routes (STUB)
 *
 * Stubbed - returns empty data.
 * Stubbed to return empty/mock data until Drizzle tables are created.
 */

import { Router, Request, Response } from 'express';

const router = Router();

// POST /api/agent-config/initialize
router.post('/initialize', (_req: Request, res: Response) => {
  res.json({ success: true, message: 'Initialized 0 agent configurations (stub)', data: [] });
});

// GET /api/agent-config
router.get('/', (_req: Request, res: Response) => {
  res.json({ success: true, data: [] });
});

// GET /api/agent-config/models
router.get('/models', (_req: Request, res: Response) => {
  res.json({ success: true, data: [] });
});

// GET /api/agent-config/:agentId
router.get('/:agentId', (req: Request, res: Response) => {
  res.status(404).json({ success: false, error: `Agent configuration not found: ${req.params.agentId} (stub)` });
});

// PUT /api/agent-config/:agentId
router.put('/:agentId', (req: Request, res: Response) => {
  res.status(404).json({ success: false, error: `Agent configuration not found: ${req.params.agentId} (stub)` });
});

// POST /api/agent-config/:agentId/reset
router.post('/:agentId/reset', (req: Request, res: Response) => {
  res.status(404).json({ success: false, error: `Agent configuration not found: ${req.params.agentId} (stub)` });
});

export default router;
