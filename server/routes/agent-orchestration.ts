/**
 * Agent Orchestration API Routes (STUB)
 *
 * Stubbed - returns empty data.
 * Stubbed to return empty data until agent system is migrated.
 */

import { Router, Request, Response } from 'express';

const router = Router();

// POST /api/agents/chat
router.post('/chat', (_req: Request, res: Response) => {
  res.status(503).json({
    success: false,
    error: 'AI agent chat is not available (stub). Agent system has not been migrated.'
  });
});

// GET /api/agents/conversations/:id
router.get('/conversations/:id', (req: Request, res: Response) => {
  res.status(404).json({ success: false, error: 'Conversation not found (stub)' });
});

// GET /api/agents/conversations/active/:sessionId/:feature
router.get('/conversations/active/:sessionId/:feature', (_req: Request, res: Response) => {
  res.json({ success: true, data: null });
});

// POST /api/agents/conversations/:id/confirm
router.post('/conversations/:id/confirm', (_req: Request, res: Response) => {
  res.status(404).json({ success: false, error: 'Conversation not found (stub)' });
});

// POST /api/agents/conversations/:id/cancel
router.post('/conversations/:id/cancel', (_req: Request, res: Response) => {
  res.status(404).json({ success: false, error: 'Conversation not found (stub)' });
});

// GET /api/agents/conversations/:id/history
router.get('/conversations/:id/history', (_req: Request, res: Response) => {
  res.status(404).json({ success: false, error: 'Conversation not found (stub)' });
});

export default router;
