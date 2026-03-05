/**
 * Agent Settings Routes (STUB)
 *
 * Stubbed - returns empty data.
 * Stubbed to return default/empty data until Drizzle tables are created.
 */

import { Router } from 'express';

const router = Router();

// GET /api/agent-settings
router.get('/', (_req, res) => {
  res.json({
    success: true,
    data: {
      databaseMode: 'production',
      testCollections: {},
      updatedAt: null,
      updatedBy: null
    }
  });
});

// PUT /api/agent-settings/database-mode
router.put('/database-mode', (_req, res) => {
  res.json({
    success: true,
    message: 'Database mode switching is not available (stub)',
    data: {
      databaseMode: 'production',
      testCollections: {}
    }
  });
});

// PUT /api/agent-settings/test-collections
router.put('/test-collections', (_req, res) => {
  res.json({
    success: true,
    message: 'Test collection names update is not available (stub)',
    data: {
      testCollections: {}
    }
  });
});

export default router;
