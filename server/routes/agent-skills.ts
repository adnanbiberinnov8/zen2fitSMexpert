/**
 * Agent Skills API Routes (STUB)
 *
 * Stubbed - returns empty data.
 * Stubbed to return empty data until Drizzle tables are created.
 */

import { Router, Request, Response } from 'express';

const router = Router();

// GET /api/agent-skills/:agentId
router.get('/:agentId', (req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      agentId: req.params.agentId,
      skills: [],
      hardcodedSkillNames: [],
      hardcodedSkills: []
    }
  });
});

// POST /api/agent-skills/:agentId
router.post('/:agentId', (_req: Request, res: Response) => {
  res.status(501).json({ success: false, error: 'Skill creation is not available (stub)' });
});

// PUT /api/agent-skills/:agentId/:skillId
router.put('/:agentId/:skillId', (_req: Request, res: Response) => {
  res.status(501).json({ success: false, error: 'Skill update is not available (stub)' });
});

// DELETE /api/agent-skills/:agentId/:skillId
router.delete('/:agentId/:skillId', (_req: Request, res: Response) => {
  res.status(501).json({ success: false, error: 'Skill deletion is not available (stub)' });
});

// PATCH /api/agent-skills/:agentId/:skillId/toggle
router.patch('/:agentId/:skillId/toggle', (_req: Request, res: Response) => {
  res.status(501).json({ success: false, error: 'Skill toggle is not available (stub)' });
});

// POST /api/agent-skills/:agentId/initialize
router.post('/:agentId/initialize', (_req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Skill initialization is not available (stub)',
    data: { created: 0, updated: 0, total: 0 }
  });
});

// GET /api/agent-skills/meta/collections
router.get('/meta/collections', (_req: Request, res: Response) => {
  res.json({ success: true, data: [] });
});

export default router;
