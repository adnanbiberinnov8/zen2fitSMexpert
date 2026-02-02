/**
 * Agent Configuration Model
 *
 * Stores configuration settings for individual AI agents including:
 * - Model selection (opus, sonnet, haiku)
 * - Temperature and token limits
 * - Enable/disable state
 * - Orchestration settings (which agents can delegate to which)
 */

import mongoose, { Document } from 'mongoose';
import { nanoid } from 'nanoid';

// Types for agent configuration
export type AgentModel = 'opus' | 'sonnet' | 'haiku';
export type AgentCategory = 'orchestrator' | 'domain' | 'development';

export interface IAgentConfiguration {
  _id: string;
  agentId: string;           // 'orchestrator', 'segment-expert', etc.
  name: string;              // Display name
  description: string;
  slashCommand: string;      // '/segment', '/campaign', etc.
  category: AgentCategory;

  // Configurable settings
  enabled: boolean;
  aiModel: AgentModel;       // Renamed from 'model' to avoid Mongoose conflict
  temperature: number;       // 0.0 - 1.0
  maxTokens: number;
  systemPromptOverride?: string;

  // Orchestration
  canDelegateToAgents: string[];  // Which agents this one can hand off to

  createdAt: Date;
  updatedAt: Date;
}

const AgentConfigurationSchema = new mongoose.Schema<IAgentConfiguration>({
  _id: { type: String, default: () => nanoid() },
  agentId: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  name: { type: String, required: true },
  description: { type: String, default: '' },
  slashCommand: { type: String, default: '' },
  category: {
    type: String,
    enum: ['orchestrator', 'domain', 'development'],
    default: 'domain'
  },

  // Configurable settings
  enabled: { type: Boolean, default: true },
  aiModel: {
    type: String,
    enum: ['opus', 'sonnet', 'haiku'],
    default: 'sonnet'
  },
  temperature: {
    type: Number,
    min: 0,
    max: 1,
    default: 0.7
  },
  maxTokens: {
    type: Number,
    min: 256,
    max: 8192,
    default: 2048
  },
  systemPromptOverride: { type: String },

  // Orchestration
  canDelegateToAgents: [{ type: String }],

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
}, {
  timestamps: true,
  collection: 'agent_configurations'
});

// Pre-save hook to update timestamp
AgentConfigurationSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

export const AgentConfiguration = mongoose.model<IAgentConfiguration>(
  'AgentConfiguration',
  AgentConfigurationSchema
);

// Plain object type for default configs (without Document methods)
type AgentConfigData = Omit<IAgentConfiguration, '_id' | 'createdAt' | 'updatedAt'>;

// Default agent configurations - used to seed the database
export const DEFAULT_AGENT_CONFIGS: AgentConfigData[] = [
  {
    agentId: 'orchestrator',
    name: 'Orchestrator',
    description: 'Meta-agent that routes requests to specialized agents and coordinates multi-agent tasks',
    slashCommand: '/agent',
    category: 'orchestrator',
    enabled: true,
    aiModel: 'sonnet',
    temperature: 0.5,
    maxTokens: 2048,
    canDelegateToAgents: ['segment-expert', 'campaign-expert', 'workflow-expert', 'email-builder-expert', 'data-analyst']
  },
  {
    agentId: 'segment-expert',
    name: 'Segment Expert',
    description: 'Specialist for creating and optimizing user segments with rule-based logic',
    slashCommand: '/segment',
    category: 'domain',
    enabled: true,
    aiModel: 'sonnet',
    temperature: 0.7,
    maxTokens: 2048,
    canDelegateToAgents: []
  },
  {
    agentId: 'campaign-expert',
    name: 'Campaign Expert',
    description: 'Specialist for email campaign creation, scheduling, and SendGrid integration',
    slashCommand: '/campaign',
    category: 'domain',
    enabled: true,
    aiModel: 'sonnet',
    temperature: 0.7,
    maxTokens: 2048,
    canDelegateToAgents: ['segment-expert', 'email-builder-expert']
  },
  {
    agentId: 'workflow-expert',
    name: 'Workflow Expert',
    description: 'Specialist for automation workflows, triggers, and step configuration',
    slashCommand: '/workflow',
    category: 'domain',
    enabled: true,
    aiModel: 'sonnet',
    temperature: 0.7,
    maxTokens: 2048,
    canDelegateToAgents: ['segment-expert']
  },
  {
    agentId: 'email-builder-expert',
    name: 'Email Builder Expert',
    description: 'Specialist for email template creation, modules, and styling',
    slashCommand: '/email-builder',
    category: 'domain',
    enabled: true,
    aiModel: 'sonnet',
    temperature: 0.7,
    maxTokens: 2048,
    canDelegateToAgents: []
  },
  {
    agentId: 'data-analyst',
    name: 'Data Analyst',
    description: 'Specialist for querying user data, generating reports, and analytics',
    slashCommand: '/analyze',
    category: 'domain',
    enabled: true,
    aiModel: 'sonnet',
    temperature: 0.5,
    maxTokens: 4096,
    canDelegateToAgents: []
  }
];

/**
 * Initialize default agent configurations if they don't exist
 */
export async function initializeAgentConfigurations(): Promise<void> {
  for (const config of DEFAULT_AGENT_CONFIGS) {
    const existing = await AgentConfiguration.findOne({ agentId: config.agentId });
    if (!existing) {
      await AgentConfiguration.create(config);
      console.log(`[AgentConfig] Created default config for ${config.agentId}`);
    }
  }
}

/**
 * Get configuration for a specific agent
 */
export async function getAgentConfig(agentId: string): Promise<IAgentConfiguration | null> {
  return AgentConfiguration.findOne({ agentId });
}

/**
 * Get all agent configurations
 */
export async function getAllAgentConfigs(): Promise<IAgentConfiguration[]> {
  return AgentConfiguration.find().sort({ category: 1, name: 1 });
}

/**
 * Update agent configuration
 */
export async function updateAgentConfig(
  agentId: string,
  updates: Partial<Pick<IAgentConfiguration, 'enabled' | 'aiModel' | 'temperature' | 'maxTokens' | 'systemPromptOverride' | 'canDelegateToAgents'>>
): Promise<IAgentConfiguration | null> {
  return AgentConfiguration.findOneAndUpdate(
    { agentId },
    { ...updates, updatedAt: new Date() },
    { new: true }
  );
}
