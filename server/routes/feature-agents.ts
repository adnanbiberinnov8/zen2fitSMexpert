/**
 * Feature Agents API Routes
 *
 * Provides endpoints for feature-specific AI agents:
 * - POST /api/feature-agents/:feature/chat - Send message and get AI response
 * - POST /api/feature-agents/:feature/confirm - Confirm and execute pending action
 * - GET /api/feature-agents/:feature/skills - Get available skills for a feature
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { getAgentForFeature } from '../services/feature-agents';
import type { AgentMessage } from '../services/feature-agents';

const router = Router();

// Request validation schemas
const chatRequestSchema = z.object({
  message: z.string().min(1, 'Message is required'),
  conversationHistory: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string()
  })).optional().default([]),
  context: z.record(z.any()).optional()
});

const confirmRequestSchema = z.object({
  skillName: z.string(),
  params: z.record(z.any())
});

/**
 * Get available skills for a feature
 * GET /api/feature-agents/:feature/skills
 */
router.get('/:feature/skills', async (req: Request, res: Response) => {
  try {
    const { feature } = req.params;
    const agent = getAgentForFeature(feature);

    if (!agent) {
      return res.status(404).json({
        success: false,
        error: `No agent found for feature: ${feature}. Available: segments, workflows, campaigns`
      });
    }

    // Get skills from agent (we need to access protected property)
    // For now, return feature-specific skill info
    const skillInfo: Record<string, any> = {
      segments: {
        read: ['list_segments', 'get_segment', 'preview_rules', 'get_available_fields', 'count_users'],
        write: ['create_segment', 'update_segment', 'recalculate_segment'],
        delete: ['delete_segment']
      },
      workflows: {
        read: ['list_workflows', 'get_workflow', 'get_workflow_stats', 'list_templates', 'list_segments'],
        write: ['create_workflow', 'add_step', 'activate_workflow', 'pause_workflow'],
        delete: ['delete_workflow']
      },
      campaigns: {
        read: ['list_campaigns', 'get_campaign', 'get_campaign_stats', 'get_job_status', 'list_templates', 'list_segments', 'get_user_fields'],
        write: ['create_campaign', 'clone_campaign', 'start_campaign', 'pause_campaign', 'cancel_campaign', 'send_test'],
        delete: ['delete_campaign']
      },
      'creative-director': {
        read: ['list_templates', 'get_template'],
        write: ['execute_brief'],
        delete: []
      }
    };

    res.json({
      success: true,
      data: {
        feature,
        skills: skillInfo[feature] || {},
        description: `AI assistant for ${feature} management`
      }
    });
  } catch (error: any) {
    console.error(`[FeatureAgents] Error getting skills:`, error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to get skills'
    });
  }
});

/**
 * Send a message to the feature agent
 * POST /api/feature-agents/:feature/chat
 */
router.post('/:feature/chat', async (req: Request, res: Response) => {
  try {
    const { feature } = req.params;

    // Validate request body
    const validation = chatRequestSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        success: false,
        error: 'Invalid request',
        details: validation.error.issues
      });
    }

    const { message, conversationHistory, context } = validation.data;

    // Get the agent for this feature
    const agent = getAgentForFeature(feature);
    if (!agent) {
      return res.status(404).json({
        success: false,
        error: `No agent found for feature: ${feature}. Available: segments, workflows, campaigns`
      });
    }

    // Check if API key is configured
    const apiKey = process.env.ANTHROPIC_API_KEY || process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        success: false,
        error: 'AI service not configured. Please set ANTHROPIC_API_KEY environment variable.'
      });
    }

    // Process the message
    const response = await agent.processMessage(
      message,
      conversationHistory as AgentMessage[],
      context
    );

    res.json({
      success: true,
      data: response
    });
  } catch (error: any) {
    console.error(`[FeatureAgents] Error in chat:`, error);

    // Handle specific error types
    let statusCode = 500;
    let errorMessage = error.message || 'Failed to process message';

    if (error.status === 401 || errorMessage.includes('authentication')) {
      errorMessage = 'Invalid API key. Please check your ANTHROPIC_API_KEY.';
      statusCode = 401;
    } else if (error.status === 429) {
      errorMessage = 'Rate limit exceeded. Please try again later.';
      statusCode = 429;
    } else if (errorMessage.includes('ECONNREFUSED') || errorMessage.includes('network')) {
      errorMessage = 'Unable to connect to AI service. Please try again.';
      statusCode = 503;
    }

    res.status(statusCode).json({
      success: false,
      error: errorMessage
    });
  }
});

/**
 * Confirm and execute a pending action
 * POST /api/feature-agents/:feature/confirm
 */
router.post('/:feature/confirm', async (req: Request, res: Response) => {
  try {
    const { feature } = req.params;

    // Validate request body
    const validation = confirmRequestSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        success: false,
        error: 'Invalid request',
        details: validation.error.issues
      });
    }

    const { skillName, params } = validation.data;

    // Get the agent for this feature
    const agent = getAgentForFeature(feature);
    if (!agent) {
      return res.status(404).json({
        success: false,
        error: `No agent found for feature: ${feature}`
      });
    }

    // Execute the confirmed action
    const result = await agent.executeConfirmedAction(skillName, params);

    res.json({
      success: result.success,
      data: result
    });
  } catch (error: any) {
    console.error(`[FeatureAgents] Error confirming action:`, error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to execute action'
    });
  }
});

/**
 * Get audit log for a feature agent
 * GET /api/feature-agents/:feature/audit
 */
router.get('/:feature/audit', async (req: Request, res: Response) => {
  try {
    const { feature } = req.params;
    const limit = parseInt(req.query.limit as string) || 20;

    const agent = getAgentForFeature(feature);
    if (!agent) {
      return res.status(404).json({
        success: false,
        error: `No agent found for feature: ${feature}`
      });
    }

    const auditLog = agent.getAuditLog(limit);

    res.json({
      success: true,
      data: auditLog
    });
  } catch (error: any) {
    console.error(`[FeatureAgents] Error getting audit log:`, error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to get audit log'
    });
  }
});

export default router;
