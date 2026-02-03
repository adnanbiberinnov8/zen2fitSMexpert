/**
 * Agent Skills API Routes
 *
 * CRUD endpoints for managing agent skills:
 * - GET /api/agent-skills/:agentId - List skills for an agent
 * - POST /api/agent-skills/:agentId - Create a new skill
 * - PUT /api/agent-skills/:agentId/:skillId - Update a skill
 * - DELETE /api/agent-skills/:agentId/:skillId - Delete a skill
 * - POST /api/agent-skills/:agentId/initialize - Initialize built-in skills from code
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import {
  AgentSkill,
  IAgentSkill,
  getAllSkillsForAgent,
  upsertSkill,
  deleteSkill,
  ISkillParameter,
  SkillType,
  SkillTemplate
} from '../models/AgentSkill';
import { featureAgents } from '../services/feature-agents';

const router = Router();

// Validation schemas
const skillParameterSchema = z.object({
  name: z.string().min(1),
  type: z.enum(['string', 'number', 'boolean', 'enum', 'array', 'object']),
  description: z.string().min(1),
  required: z.boolean().default(false),
  default: z.any().optional(),
  enumValues: z.array(z.string()).optional(),
  arrayItemType: z.enum(['string', 'number', 'boolean', 'enum', 'array', 'object']).optional()
});

const templateConfigSchema = z.object({
  collection: z.string().optional(),
  query: z.string().optional(),
  pipeline: z.string().optional(),
  projection: z.string().optional(),
  updateQuery: z.string().optional(),
  updateData: z.string().optional(),
  url: z.string().optional(),
  method: z.enum(['GET', 'POST', 'PUT', 'DELETE']).optional(),
  headers: z.record(z.string()).optional(),
  bodyTemplate: z.string().optional(),
  customCode: z.string().optional(),
  responseTemplate: z.string().optional()
});

const createSkillSchema = z.object({
  name: z.string().min(1).regex(/^[a-z_][a-z0-9_]*$/, 'Skill name must be lowercase with underscores'),
  displayName: z.string().min(1),
  description: z.string().min(1),
  parameters: z.array(skillParameterSchema).default([]),
  type: z.enum(['read', 'write', 'delete']).default('read'),
  enabled: z.boolean().default(true),
  order: z.number().default(0),
  template: z.enum(['mongodb_query', 'mongodb_aggregate', 'mongodb_update', 'mongodb_create', 'api_call', 'custom']).default('mongodb_query'),
  templateConfig: templateConfigSchema.default({}),
  overridesBuiltIn: z.string().optional()
});

const updateSkillSchema = createSkillSchema.partial();

/**
 * List all skills for an agent
 * GET /api/agent-skills/:agentId
 */
router.get('/:agentId', async (req: Request, res: Response) => {
  try {
    const { agentId } = req.params;
    const skills = await getAllSkillsForAgent(agentId);

    // Also get hardcoded skills info from the agent instance
    const featureKey = agentId.replace('-expert', 's').replace('data-analyst', 'data-analyst');
    const agent = featureAgents[featureKey];

    let hardcodedSkills: { name: string; type: string; description: string }[] = [];
    if (agent) {
      // getSkillsInfo is now async, but we want sync access for hardcoded skills
      // We'll get them directly from the protected property via a getter
      hardcodedSkills = agent['skills']?.map((s: any) => ({
        name: s.name,
        type: s.type,
        description: s.description
      })) || [];
    }

    res.json({
      success: true,
      data: {
        agentId,
        skills: skills,
        hardcodedSkillNames: hardcodedSkills.map(s => s.name),
        hardcodedSkills
      }
    });
  } catch (error: any) {
    console.error('[AgentSkills] Error listing skills:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to list skills'
    });
  }
});

/**
 * Create a new skill
 * POST /api/agent-skills/:agentId
 */
router.post('/:agentId', async (req: Request, res: Response) => {
  try {
    const { agentId } = req.params;

    // Validate request body
    const validation = createSkillSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        success: false,
        error: 'Invalid skill data',
        details: validation.error.issues
      });
    }

    const skillData = validation.data;

    // Check if skill name already exists
    const existing = await AgentSkill.findOne({ agentId, name: skillData.name });
    if (existing) {
      return res.status(409).json({
        success: false,
        error: `Skill "${skillData.name}" already exists for this agent`
      });
    }

    // Create the skill
    const skill = await AgentSkill.create({
      ...skillData,
      agentId,
      isBuiltIn: false
    });

    // Clear agent's skills cache
    clearAgentSkillsCache(agentId);

    res.status(201).json({
      success: true,
      data: skill
    });
  } catch (error: any) {
    console.error('[AgentSkills] Error creating skill:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to create skill'
    });
  }
});

/**
 * Update a skill
 * PUT /api/agent-skills/:agentId/:skillId
 */
router.put('/:agentId/:skillId', async (req: Request, res: Response) => {
  try {
    const { agentId, skillId } = req.params;

    // Validate request body
    const validation = updateSkillSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        success: false,
        error: 'Invalid skill data',
        details: validation.error.issues
      });
    }

    const updateData = validation.data;

    // Find the skill
    const skill = await AgentSkill.findOne({ _id: skillId, agentId });
    if (!skill) {
      return res.status(404).json({
        success: false,
        error: 'Skill not found'
      });
    }

    // Prevent renaming built-in skills
    if (skill.isBuiltIn && updateData.name && updateData.name !== skill.name) {
      return res.status(400).json({
        success: false,
        error: 'Cannot rename built-in skills'
      });
    }

    // Update the skill
    const updated = await AgentSkill.findByIdAndUpdate(
      skillId,
      {
        ...updateData,
        updatedAt: new Date()
      },
      { new: true }
    );

    // Clear agent's skills cache
    clearAgentSkillsCache(agentId);

    res.json({
      success: true,
      data: updated
    });
  } catch (error: any) {
    console.error('[AgentSkills] Error updating skill:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to update skill'
    });
  }
});

/**
 * Delete a skill
 * DELETE /api/agent-skills/:agentId/:skillId
 */
router.delete('/:agentId/:skillId', async (req: Request, res: Response) => {
  try {
    const { agentId, skillId } = req.params;

    // Find the skill
    const skill = await AgentSkill.findOne({ _id: skillId, agentId });
    if (!skill) {
      return res.status(404).json({
        success: false,
        error: 'Skill not found'
      });
    }

    // Prevent deleting built-in skills
    if (skill.isBuiltIn) {
      return res.status(400).json({
        success: false,
        error: 'Cannot delete built-in skills. You can disable them instead.'
      });
    }

    await AgentSkill.deleteOne({ _id: skillId });

    // Clear agent's skills cache
    clearAgentSkillsCache(agentId);

    res.json({
      success: true,
      message: `Skill "${skill.name}" deleted`
    });
  } catch (error: any) {
    console.error('[AgentSkills] Error deleting skill:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to delete skill'
    });
  }
});

/**
 * Toggle skill enabled/disabled
 * PATCH /api/agent-skills/:agentId/:skillId/toggle
 */
router.patch('/:agentId/:skillId/toggle', async (req: Request, res: Response) => {
  try {
    const { agentId, skillId } = req.params;

    const skill = await AgentSkill.findOne({ _id: skillId, agentId });
    if (!skill) {
      return res.status(404).json({
        success: false,
        error: 'Skill not found'
      });
    }

    skill.enabled = !skill.enabled;
    skill.updatedAt = new Date();
    await skill.save();

    // Clear agent's skills cache
    clearAgentSkillsCache(agentId);

    res.json({
      success: true,
      data: skill,
      message: `Skill "${skill.name}" ${skill.enabled ? 'enabled' : 'disabled'}`
    });
  } catch (error: any) {
    console.error('[AgentSkills] Error toggling skill:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to toggle skill'
    });
  }
});

/**
 * Initialize built-in skills from agent code (copies hardcoded skills to database)
 * POST /api/agent-skills/:agentId/initialize
 */
router.post('/:agentId/initialize', async (req: Request, res: Response) => {
  try {
    const { agentId } = req.params;

    // Get the agent instance
    const featureKey = agentId.replace('-expert', 's').replace('data-analyst', 'data-analyst');
    const agent = featureAgents[featureKey];

    if (!agent) {
      return res.status(404).json({
        success: false,
        error: `Agent "${agentId}" not found`
      });
    }

    // Get hardcoded skills from the agent
    const hardcodedSkills = agent['skills'] || [];
    let created = 0;
    let updated = 0;

    for (const [index, skill] of hardcodedSkills.entries()) {
      const existing = await AgentSkill.findOne({ agentId, name: skill.name });

      // Extract parameter info from Zod schema (simplified)
      const parameters: ISkillParameter[] = [];
      if (skill.parameters instanceof z.ZodObject) {
        const shape = skill.parameters.shape;
        for (const [key, value] of Object.entries(shape)) {
          const zodValue = value as z.ZodTypeAny;
          parameters.push({
            name: key,
            type: 'string', // Default to string, would need more logic to extract actual type
            description: zodValue.description || key,
            required: !(zodValue instanceof z.ZodOptional)
          });
        }
      }

      if (existing) {
        // Update existing built-in skill
        await AgentSkill.updateOne(
          { _id: existing._id },
          {
            description: skill.description,
            type: skill.type,
            order: index,
            isBuiltIn: true,
            updatedAt: new Date()
          }
        );
        updated++;
      } else {
        // Create new built-in skill
        await AgentSkill.create({
          agentId,
          name: skill.name,
          displayName: skill.name.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase()),
          description: skill.description,
          parameters,
          type: skill.type,
          enabled: true,
          order: index,
          template: 'custom',
          templateConfig: {},
          isBuiltIn: true
        });
        created++;
      }
    }

    // Clear agent's skills cache
    clearAgentSkillsCache(agentId);

    res.json({
      success: true,
      message: `Initialized ${created} new skills, updated ${updated} existing skills`,
      data: { created, updated, total: hardcodedSkills.length }
    });
  } catch (error: any) {
    console.error('[AgentSkills] Error initializing skills:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to initialize skills'
    });
  }
});

/**
 * Get available collections for MongoDB skills
 * GET /api/agent-skills/meta/collections
 */
router.get('/meta/collections', async (req: Request, res: Response) => {
  try {
    const mongoose = require('mongoose');
    const db = mongoose.connection.db;

    if (!db) {
      return res.status(503).json({
        success: false,
        error: 'Database not connected'
      });
    }

    const collections = await db.listCollections().toArray();
    const collectionNames = collections.map((c: any) => c.name).sort();

    res.json({
      success: true,
      data: collectionNames
    });
  } catch (error: any) {
    console.error('[AgentSkills] Error listing collections:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to list collections'
    });
  }
});

/**
 * Helper to clear an agent's skills cache
 */
function clearAgentSkillsCache(agentId: string): void {
  const featureKey = agentId.replace('-expert', 's').replace('data-analyst', 'data-analyst');
  const agent = featureAgents[featureKey];

  if (agent && 'clearSkillsCache' in agent) {
    (agent as any).clearSkillsCache();
    console.log(`[AgentSkills] Cleared skills cache for ${agentId}`);
  }
}

export default router;
