/**
 * Test Email Chunks Routes (STUB)
 *
 * Stubbed - returns empty data.
 * Stubbed to return empty data until Drizzle tables are created.
 */

import { Router, Request, Response } from 'express';

const router = Router();

// GET /
router.get('/', (_req: Request, res: Response) => {
  res.json({ success: true, data: [] });
});

// POST /
router.post('/', (_req: Request, res: Response) => {
  res.status(501).json({ success: false, error: 'Test email chunk creation is not available (stub)' });
});

// PATCH /:id/use
router.patch('/:id/use', (_req: Request, res: Response) => {
  res.status(404).json({ success: false, error: 'Chunk not found (stub)' });
});

// DELETE /:id
router.delete('/:id', (_req: Request, res: Response) => {
  res.status(404).json({ success: false, error: 'Chunk not found (stub)' });
});

export default router;
