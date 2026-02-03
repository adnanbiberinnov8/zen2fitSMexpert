/**
 * AgentSkill Model
 *
 * Stores editable skill definitions for AI agents.
 * Skills can be created, modified, and deleted through the Settings UI.
 * Changes take effect immediately without server restart.
 */

import mongoose, { Schema, Document } from 'mongoose';
import { nanoid } from 'nanoid';

// Parameter field types supported by the skill editor
export type ParameterFieldType = 'string' | 'number' | 'boolean' | 'enum' | 'array' | 'object';

// Individual parameter definition
export interface ISkillParameter {
  name: string;
  type: ParameterFieldType;
  description: string;
  required: boolean;
  default?: any;
  enumValues?: string[];  // For enum type
  arrayItemType?: ParameterFieldType;  // For array type
}

// Skill types match the agent framework
export type SkillType = 'read' | 'write' | 'delete';

// Predefined skill templates for common operations
export type SkillTemplate =
  | 'mongodb_query'      // Execute a MongoDB query
  | 'mongodb_aggregate'  // Execute aggregation pipeline
  | 'mongodb_update'     // Update documents
  | 'mongodb_create'     // Create documents
  | 'api_call'           // Make external API call
  | 'custom';            // Custom JavaScript (advanced)

export interface IAgentSkill extends Document {
  _id: string;
  agentId: string;           // Which agent this skill belongs to
  name: string;              // Skill name (used in tool calls)
  displayName: string;       // Human-readable name for UI
  description: string;       // Description shown to AI
  parameters: ISkillParameter[];
  type: SkillType;
  enabled: boolean;
  order: number;             // Display order in UI

  // Execution configuration
  template: SkillTemplate;
  templateConfig: {
    // For mongodb_query / mongodb_aggregate
    collection?: string;
    query?: string;          // JSON template with {{param}} placeholders
    pipeline?: string;       // Aggregation pipeline JSON
    projection?: string;     // Fields to return

    // For mongodb_update / mongodb_create
    updateQuery?: string;
    updateData?: string;

    // For api_call
    url?: string;
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    headers?: Record<string, string>;
    bodyTemplate?: string;

    // For custom
    customCode?: string;     // JavaScript code (sandboxed)

    // Response formatting
    responseTemplate?: string;  // Template for formatting response message
  };

  // Metadata
  isBuiltIn: boolean;        // If true, this is a system skill (can't be deleted)
  overridesBuiltIn?: string; // If set, this skill overrides a built-in skill

  createdAt: Date;
  updatedAt: Date;
}

const SkillParameterSchema = new Schema({
  name: { type: String, required: true },
  type: {
    type: String,
    enum: ['string', 'number', 'boolean', 'enum', 'array', 'object'],
    required: true
  },
  description: { type: String, required: true },
  required: { type: Boolean, default: false },
  default: Schema.Types.Mixed,
  enumValues: [{ type: String }],
  arrayItemType: { type: String }
}, { _id: false });

const AgentSkillSchema = new Schema({
  _id: { type: String, default: () => nanoid() },
  agentId: { type: String, required: true, index: true },
  name: { type: String, required: true },
  displayName: { type: String, required: true },
  description: { type: String, required: true },
  parameters: [SkillParameterSchema],
  type: {
    type: String,
    enum: ['read', 'write', 'delete'],
    default: 'read'
  },
  enabled: { type: Boolean, default: true },
  order: { type: Number, default: 0 },

  template: {
    type: String,
    enum: ['mongodb_query', 'mongodb_aggregate', 'mongodb_update', 'mongodb_create', 'api_call', 'custom'],
    default: 'mongodb_query'
  },
  templateConfig: {
    collection: String,
    query: String,
    pipeline: String,
    projection: String,
    updateQuery: String,
    updateData: String,
    url: String,
    method: { type: String, enum: ['GET', 'POST', 'PUT', 'DELETE'] },
    headers: Schema.Types.Mixed,
    bodyTemplate: String,
    customCode: String,
    responseTemplate: String
  },

  isBuiltIn: { type: Boolean, default: false },
  overridesBuiltIn: { type: String },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
}, {
  collection: 'agent_skills'
});

// Compound index for agent + skill name uniqueness
AgentSkillSchema.index({ agentId: 1, name: 1 }, { unique: true });

// Index for ordering
AgentSkillSchema.index({ agentId: 1, order: 1 });

// Pre-save hook to update timestamp
AgentSkillSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

export const AgentSkill = mongoose.model<IAgentSkill>('AgentSkill', AgentSkillSchema);

/**
 * Get all skills for an agent (both custom and built-in)
 */
export async function getSkillsForAgent(agentId: string): Promise<IAgentSkill[]> {
  return AgentSkill.find({ agentId, enabled: true }).sort({ order: 1 }).lean();
}

/**
 * Get all skills for an agent including disabled ones (for admin UI)
 */
export async function getAllSkillsForAgent(agentId: string): Promise<IAgentSkill[]> {
  return AgentSkill.find({ agentId }).sort({ order: 1 }).lean();
}

/**
 * Create or update a skill
 */
export async function upsertSkill(
  agentId: string,
  skillData: Partial<IAgentSkill>
): Promise<IAgentSkill> {
  const skill = await AgentSkill.findOneAndUpdate(
    { agentId, name: skillData.name },
    {
      ...skillData,
      agentId,
      updatedAt: new Date()
    },
    { upsert: true, new: true }
  );
  return skill;
}

/**
 * Delete a skill (only if not built-in)
 */
export async function deleteSkill(agentId: string, skillName: string): Promise<boolean> {
  const result = await AgentSkill.deleteOne({
    agentId,
    name: skillName,
    isBuiltIn: { $ne: true }
  });
  return result.deletedCount > 0;
}

/**
 * Initialize built-in skills for an agent from hardcoded definitions
 */
export async function initializeBuiltInSkills(
  agentId: string,
  skills: Array<{
    name: string;
    description: string;
    parameters: ISkillParameter[];
    type: SkillType;
  }>
): Promise<void> {
  for (const [index, skill] of skills.entries()) {
    await AgentSkill.findOneAndUpdate(
      { agentId, name: skill.name },
      {
        agentId,
        name: skill.name,
        displayName: skill.name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
        description: skill.description,
        parameters: skill.parameters,
        type: skill.type,
        enabled: true,
        order: index,
        template: 'custom',
        isBuiltIn: true,
        updatedAt: new Date()
      },
      { upsert: true }
    );
  }
}
