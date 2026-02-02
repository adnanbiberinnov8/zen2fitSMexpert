/**
 * Agent Settings Routes
 *
 * API endpoints for managing AI agent settings, including
 * database mode switching between production and test collections.
 */

import { Router } from 'express';
import { AgentSettings, getAgentSettings } from '../models/AgentSettings';

const router = Router();

/**
 * GET /api/agent-settings
 * Get current agent settings
 */
router.get('/', async (req, res) => {
  try {
    const settings = await getAgentSettings();
    res.json({
      success: true,
      data: {
        databaseMode: settings.databaseMode,
        testCollections: settings.testCollections,
        updatedAt: settings.updatedAt,
        updatedBy: settings.updatedBy
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * PUT /api/agent-settings/database-mode
 * Switch database mode between production and test
 */
router.put('/database-mode', async (req, res) => {
  try {
    const { mode } = req.body;

    if (!mode || !['production', 'test'].includes(mode)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid mode. Must be "production" or "test"'
      });
    }

    const settings = await AgentSettings.findOneAndUpdate(
      { key: 'default' },
      {
        databaseMode: mode,
        updatedAt: new Date(),
        updatedBy: 'api'
      },
      { upsert: true, new: true }
    );

    res.json({
      success: true,
      message: `Switched to ${mode} mode`,
      data: {
        databaseMode: settings.databaseMode,
        testCollections: settings.testCollections
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/**
 * PUT /api/agent-settings/test-collections
 * Update test collection names
 */
router.put('/test-collections', async (req, res) => {
  try {
    const { segments, workflows, campaigns, templates } = req.body;

    const updateObj: any = { updatedAt: new Date(), updatedBy: 'api' };
    if (segments) updateObj['testCollections.segments'] = segments;
    if (workflows) updateObj['testCollections.workflows'] = workflows;
    if (campaigns) updateObj['testCollections.campaigns'] = campaigns;
    if (templates) updateObj['testCollections.templates'] = templates;

    const settings = await AgentSettings.findOneAndUpdate(
      { key: 'default' },
      { $set: updateObj },
      { upsert: true, new: true }
    );

    res.json({
      success: true,
      message: 'Test collection names updated',
      data: {
        testCollections: settings.testCollections
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
