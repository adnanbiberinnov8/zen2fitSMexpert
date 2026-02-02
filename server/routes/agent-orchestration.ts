/**
 * Agent Orchestration API Routes
 *
 * Endpoints for orchestrated AI agent interactions:
 * - POST /api/agents/chat - Main orchestrated chat endpoint
 * - GET /api/agents/conversations/:id - Get conversation state
 * - POST /api/agents/conversations/:id/confirm - Confirm pending action
 * - POST /api/agents/conversations/:id/cancel - Cancel pending action
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import { orchestratorAgent } from '../services/feature-agents/orchestrator-agent';
import { getConversation, getActiveConversation } from '../models/AgentConversation';

const router = Router();

// Request validation schemas
const chatRequestSchema = z.object({
  message: z.string().min(1, 'Message is required'),
  conversationId: z.string().optional(),
  feature: z.string().optional().default('general'),
  context: z.record(z.any()).optional()
});

/**
 * Main orchestrated chat endpoint
 * POST /api/agents/chat
 */
router.post('/chat', async (req: Request, res: Response) => {
  try {
    // Validate request body
    const validation = chatRequestSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        success: false,
        error: 'Invalid request',
        details: validation.error.issues
      });
    }

    const { message, conversationId, feature, context } = validation.data;

    // Get or create session ID
    const sessionId = (req as any).sessionID || req.headers['x-session-id'] || nanoid();

    // Check if API key is configured
    const apiKey = process.env.ANTHROPIC_API_KEY || process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        success: false,
        error: 'AI service not configured. Please set ANTHROPIC_API_KEY environment variable.'
      });
    }

    // Process through orchestrator
    const response = await orchestratorAgent.processMessage(message, {
      sessionId,
      conversationId,
      feature,
      ...context
    });

    res.json({
      success: true,
      data: response
    });
  } catch (error: any) {
    console.error('[Orchestration] Error in chat:', error);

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
 * Get conversation state
 * GET /api/agents/conversations/:id
 */
router.get('/conversations/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const conversation = await getConversation(id);

    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
    }

    res.json({
      success: true,
      data: {
        id: conversation._id,
        sessionId: conversation.sessionId,
        feature: conversation.feature,
        currentState: conversation.currentState,
        status: conversation.status,
        primaryAgent: conversation.primaryAgent,
        involvedAgents: conversation.involvedAgents,
        messageCount: conversation.messages.length,
        messages: conversation.messages.map(m => ({
          id: m.id,
          role: m.role,
          content: m.content,
          agentId: m.agentId,
          skillUsed: m.skillUsed,
          timestamp: m.timestamp
        })),
        pendingAction: conversation.pendingAction,
        metrics: {
          totalTokens: conversation.totalTokens,
          totalCdpTokens: conversation.totalCdpTokens,
          totalCostCents: conversation.totalCostCents,
          transitionCount: conversation.transitionCount
        },
        createdAt: conversation.createdAt,
        updatedAt: conversation.updatedAt
      }
    });
  } catch (error: any) {
    console.error('[Orchestration] Error getting conversation:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to get conversation'
    });
  }
});

/**
 * Get active conversation for session and feature
 * GET /api/agents/conversations/active
 */
router.get('/conversations/active/:sessionId/:feature', async (req: Request, res: Response) => {
  try {
    const { sessionId, feature } = req.params;
    const conversation = await getActiveConversation(sessionId, feature);

    if (!conversation) {
      return res.json({
        success: true,
        data: null
      });
    }

    res.json({
      success: true,
      data: {
        id: conversation._id,
        currentState: conversation.currentState,
        status: conversation.status,
        messageCount: conversation.messages.length,
        pendingAction: conversation.pendingAction
      }
    });
  } catch (error: any) {
    console.error('[Orchestration] Error getting active conversation:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to get active conversation'
    });
  }
});

/**
 * Confirm pending action
 * POST /api/agents/conversations/:id/confirm
 */
router.post('/conversations/:id/confirm', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const sessionId = (req as any).sessionID || req.headers['x-session-id'] || nanoid();

    const conversation = await getConversation(id);

    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
    }

    if (!conversation.pendingAction) {
      return res.status(400).json({
        success: false,
        error: 'No pending action to confirm'
      });
    }

    const response = await orchestratorAgent.confirmAction(id, { sessionId });

    res.json({
      success: true,
      data: response
    });
  } catch (error: any) {
    console.error('[Orchestration] Error confirming action:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to confirm action'
    });
  }
});

/**
 * Cancel pending action
 * POST /api/agents/conversations/:id/cancel
 */
router.post('/conversations/:id/cancel', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const conversation = await getConversation(id);

    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
    }

    if (!conversation.pendingAction) {
      return res.status(400).json({
        success: false,
        error: 'No pending action to cancel'
      });
    }

    const response = await orchestratorAgent.cancelAction(id);

    res.json({
      success: true,
      data: response
    });
  } catch (error: any) {
    console.error('[Orchestration] Error cancelling action:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to cancel action'
    });
  }
});

/**
 * Get conversation state history
 * GET /api/agents/conversations/:id/history
 */
router.get('/conversations/:id/history', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const conversation = await getConversation(id);

    if (!conversation) {
      return res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
    }

    res.json({
      success: true,
      data: {
        currentState: conversation.currentState,
        stateHistory: conversation.stateHistory,
        transitionCount: conversation.transitionCount
      }
    });
  } catch (error: any) {
    console.error('[Orchestration] Error getting history:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to get conversation history'
    });
  }
});

export default router;
