/**
 * Agent Test API Routes
 *
 * Endpoints for testing AI agents:
 * - POST /api/agent-test - Run test prompt against specific agent
 * - POST /api/agent-test/orchestrated - Run test through orchestrator
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import { featureAgents, getAgentById } from '../services/feature-agents';
import { orchestratorAgent } from '../services/feature-agents/orchestrator-agent';
import { getAgentConfig } from '../models/AgentConfiguration';

const router = Router();

// Request validation schema
const testRequestSchema = z.object({
  agentId: z.string().describe('Agent ID to test (e.g., "segment-expert")'),
  prompt: z.string().min(1, 'Prompt is required'),
  context: z.record(z.any()).optional()
});

const orchestratedTestSchema = z.object({
  prompt: z.string().min(1, 'Prompt is required'),
  feature: z.string().optional().default('general'),
  context: z.record(z.any()).optional()
});

/**
 * Run test prompt against specific agent
 * POST /api/agent-test
 */
router.post('/', async (req: Request, res: Response) => {
  try {
    // Validate request body
    const validation = testRequestSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        success: false,
        error: 'Invalid request',
        details: validation.error.issues
      });
    }

    const { agentId, prompt, context } = validation.data;

    // Check if API key is configured
    const apiKey = process.env.ANTHROPIC_API_KEY || process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        success: false,
        error: 'AI service not configured. Please set ANTHROPIC_API_KEY environment variable.'
      });
    }

    // Get agent configuration
    const config = await getAgentConfig(agentId);
    if (!config) {
      return res.status(404).json({
        success: false,
        error: `Agent not found: ${agentId}. Available agents: ${Object.keys(featureAgents).map(f => `${f}-expert`).join(', ')}`
      });
    }

    if (!config.enabled) {
      return res.status(400).json({
        success: false,
        error: `Agent ${agentId} is disabled. Enable it in Settings to test.`
      });
    }

    // Get the agent
    const agent = getAgentById(agentId);
    if (!agent) {
      return res.status(404).json({
        success: false,
        error: `Agent runtime not found for: ${agentId}`
      });
    }

    // Generate test session ID
    const sessionId = `test-${nanoid(8)}`;

    // Run the test
    const startTime = Date.now();
    const response = await agent.processMessage(prompt, [], {
      sessionId,
      isTest: true,
      ...context
    });
    const latencyMs = Date.now() - startTime;

    res.json({
      success: true,
      data: {
        agentId,
        model: config.model,
        temperature: config.temperature,
        response: response.message,
        skillUsed: response.skillUsed,
        pendingAction: response.pendingAction,
        usage: response.usage,
        testInfo: {
          sessionId,
          latencyMs,
          timestamp: new Date().toISOString()
        }
      }
    });
  } catch (error: any) {
    console.error('[AgentTest] Error:', error);

    // Handle specific error types
    let statusCode = 500;
    let errorMessage = error.message || 'Failed to process test';

    if (error.status === 401 || errorMessage.includes('authentication')) {
      errorMessage = 'Invalid API key. Please check your ANTHROPIC_API_KEY.';
      statusCode = 401;
    } else if (error.status === 429) {
      errorMessage = 'Rate limit exceeded. Please try again later.';
      statusCode = 429;
    }

    res.status(statusCode).json({
      success: false,
      error: errorMessage
    });
  }
});

/**
 * Run test through orchestrator
 * POST /api/agent-test/orchestrated
 */
router.post('/orchestrated', async (req: Request, res: Response) => {
  try {
    // Validate request body
    const validation = orchestratedTestSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        success: false,
        error: 'Invalid request',
        details: validation.error.issues
      });
    }

    const { prompt, feature, context } = validation.data;

    // Check if API key is configured
    const apiKey = process.env.ANTHROPIC_API_KEY || process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        success: false,
        error: 'AI service not configured. Please set ANTHROPIC_API_KEY environment variable.'
      });
    }

    // Generate test session ID
    const sessionId = `test-${nanoid(8)}`;

    // Run through orchestrator
    const startTime = Date.now();
    const response = await orchestratorAgent.processMessage(prompt, {
      sessionId,
      feature,
      isTest: true,
      ...context
    });
    const latencyMs = Date.now() - startTime;

    res.json({
      success: true,
      data: {
        conversationId: response.conversationId,
        state: response.state,
        agentUsed: response.agentUsed,
        response: response.message,
        skillUsed: response.skillUsed,
        pendingAction: response.pendingAction,
        involvedAgents: response.involvedAgents,
        usage: response.usage,
        testInfo: {
          sessionId,
          latencyMs,
          timestamp: new Date().toISOString()
        }
      }
    });
  } catch (error: any) {
    console.error('[AgentTest] Orchestrated error:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to process orchestrated test'
    });
  }
});

/**
 * Get list of available agents for testing
 * GET /api/agent-test/agents
 */
router.get('/agents', async (req: Request, res: Response) => {
  try {
    const agents = await Promise.all(
      Object.entries(featureAgents).map(async ([feature, agent]) => ({
        feature,
        agentId: agent.getAgentId(),
        skills: await agent.getSkillsInfo()
      }))
    );

    res.json({
      success: true,
      data: agents
    });
  } catch (error: any) {
    console.error('[AgentTest] Error getting agents:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to get agents'
    });
  }
});

export default router;
