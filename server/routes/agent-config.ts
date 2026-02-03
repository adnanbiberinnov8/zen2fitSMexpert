/**
 * Agent Configuration API Routes
 *
 * Endpoints for managing AI agent configurations:
 * - GET /api/agent-config - List all agent configurations
 * - GET /api/agent-config/models - Get available models with pricing
 * - GET /api/agent-config/:agentId - Get specific agent config
 * - PUT /api/agent-config/:agentId - Update agent configuration
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import {
  AgentConfiguration,
  getAllAgentConfigs,
  getAgentConfig,
  updateAgentConfig,
  initializeAgentConfigurations
} from '../models/AgentConfiguration';
import { getAvailableModels, MODEL_PRICING } from '../config/model-pricing';
import { featureAgents } from '../services/feature-agents';

const router = Router();

// Initialize default configurations after a short delay to ensure MongoDB is connected
setTimeout(async () => {
  try {
    await initializeAgentConfigurations();
    console.log('[AgentConfig] Default configurations initialized');
  } catch (err) {
    console.error('[AgentConfig] Failed to initialize configurations:', err);
  }
}, 2000);

/**
 * Initialize/reset agent configurations
 * POST /api/agent-config/initialize
 */
router.post('/initialize', async (req: Request, res: Response) => {
  try {
    await initializeAgentConfigurations();
    const configs = await getAllAgentConfigs();
    res.json({
      success: true,
      message: `Initialized ${configs.length} agent configurations`,
      data: configs.map(c => transformConfigForFrontend(c))
    });
  } catch (error: any) {
    console.error('[AgentConfig] Error initializing configs:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to initialize configurations'
    });
  }
});

// Validation schema for updating agent config
const updateConfigSchema = z.object({
  enabled: z.boolean().optional(),
  model: z.enum(['opus', 'sonnet', 'haiku']).optional(),  // Accept 'model' from frontend
  temperature: z.number().min(0).max(1).optional(),
  maxTokens: z.number().min(256).max(8192).optional(),
  systemPromptOverride: z.string().optional(),
  canDelegateToAgents: z.array(z.string()).optional()
});

// Transform frontend 'model' to database 'aiModel'
function transformModelField(updates: any) {
  if (updates.model !== undefined) {
    updates.aiModel = updates.model;
    delete updates.model;
  }
  return updates;
}

// Transform database 'aiModel' to frontend 'model' in response
function transformConfigForFrontend(config: any) {
  const obj = config.toObject ? config.toObject() : { ...config };
  if (obj.aiModel !== undefined) {
    obj.model = obj.aiModel;
    delete obj.aiModel;
  }
  return obj;
}

/**
 * Get all agent configurations
 * GET /api/agent-config
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const configs = await getAllAgentConfigs();

    // Enrich with runtime info (getSkillsInfo is now async)
    const enrichedConfigs = await Promise.all(configs.map(async config => {
      const feature = config.agentId.replace('-expert', 's').replace('data-analyst', 'data-analyst');
      const agent = featureAgents[feature];

      // getSkillsInfo is async - await it
      const skills = agent?.getSkillsInfo ? await agent.getSkillsInfo() : [];

      return {
        ...transformConfigForFrontend(config),
        skills,
        isRuntime: !!agent
      };
    }));

    res.json({
      success: true,
      data: enrichedConfigs
    });
  } catch (error: any) {
    console.error('[AgentConfig] Error fetching configs:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch configurations'
    });
  }
});

/**
 * Get available models with pricing info
 * GET /api/agent-config/models
 */
router.get('/models', (req: Request, res: Response) => {
  try {
    const models = getAvailableModels();

    res.json({
      success: true,
      data: models
    });
  } catch (error: any) {
    console.error('[AgentConfig] Error fetching models:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch models'
    });
  }
});

/**
 * Get specific agent configuration
 * GET /api/agent-config/:agentId
 */
router.get('/:agentId', async (req: Request, res: Response) => {
  try {
    const { agentId } = req.params;
    const config = await getAgentConfig(agentId);

    if (!config) {
      return res.status(404).json({
        success: false,
        error: `Agent configuration not found: ${agentId}`
      });
    }

    // Get model pricing info
    const modelPricing = MODEL_PRICING[config.aiModel];

    res.json({
      success: true,
      data: {
        ...transformConfigForFrontend(config),
        modelInfo: modelPricing ? {
          displayName: modelPricing.displayName,
          inputPrice: `$${modelPricing.inputPricePerMillion}/1M tokens`,
          outputPrice: `$${modelPricing.outputPricePerMillion}/1M tokens`,
          capabilities: modelPricing.capabilities
        } : null
      }
    });
  } catch (error: any) {
    console.error('[AgentConfig] Error fetching config:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch configuration'
    });
  }
});

/**
 * Update agent configuration
 * PUT /api/agent-config/:agentId
 */
router.put('/:agentId', async (req: Request, res: Response) => {
  try {
    const { agentId } = req.params;

    // Validate request body
    const validation = updateConfigSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        success: false,
        error: 'Invalid request body',
        details: validation.error.issues
      });
    }

    const updates = transformModelField(validation.data);

    // Check if agent exists
    const existing = await getAgentConfig(agentId);
    if (!existing) {
      return res.status(404).json({
        success: false,
        error: `Agent configuration not found: ${agentId}`
      });
    }

    // Update configuration
    const updated = await updateAgentConfig(agentId, updates);

    // Clear agent's config cache if there's an instance
    const featureKey = agentId.replace('-expert', 's');
    const agent = featureAgents[featureKey];
    if (agent && 'clearConfigCache' in agent) {
      (agent as any).clearConfigCache();
    }

    res.json({
      success: true,
      data: updated,
      message: `Updated configuration for ${agentId}`
    });
  } catch (error: any) {
    console.error('[AgentConfig] Error updating config:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to update configuration'
    });
  }
});

/**
 * Reset agent configuration to defaults
 * POST /api/agent-config/:agentId/reset
 */
router.post('/:agentId/reset', async (req: Request, res: Response) => {
  try {
    const { agentId } = req.params;

    // Find default config
    const { DEFAULT_AGENT_CONFIGS } = await import('../models/AgentConfiguration');
    const defaultConfig = DEFAULT_AGENT_CONFIGS.find(c => c.agentId === agentId);

    if (!defaultConfig) {
      return res.status(404).json({
        success: false,
        error: `No default configuration found for: ${agentId}`
      });
    }

    // Reset to defaults
    const updated = await AgentConfiguration.findOneAndUpdate(
      { agentId },
      {
        model: defaultConfig.model,
        temperature: defaultConfig.temperature,
        maxTokens: defaultConfig.maxTokens,
        enabled: defaultConfig.enabled,
        systemPromptOverride: undefined,
        updatedAt: new Date()
      },
      { new: true }
    );

    res.json({
      success: true,
      data: updated,
      message: `Reset configuration for ${agentId} to defaults`
    });
  } catch (error: any) {
    console.error('[AgentConfig] Error resetting config:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to reset configuration'
    });
  }
});

export default router;
