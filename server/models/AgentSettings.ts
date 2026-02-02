import mongoose from 'mongoose';

/**
 * Agent Settings Model
 *
 * Stores configuration settings for AI agents, including
 * the ability to switch between production and test database collections.
 */

const AgentSettingsSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true, default: 'default' },

  // Database mode: 'production' uses real collections, 'test' uses test_ prefixed collections
  databaseMode: {
    type: String,
    enum: ['production', 'test'],
    default: 'production'
  },

  // Collection name mappings for test mode
  testCollections: {
    segments: { type: String, default: 'test_segments' },
    workflows: { type: String, default: 'test_workflows' },
    campaigns: { type: String, default: 'test_campaigns' },
    templates: { type: String, default: 'test_templates' },
  },

  updatedAt: { type: Date, default: Date.now },
  updatedBy: { type: String },
});

AgentSettingsSchema.index({ key: 1 });

// Pre-save hook to update timestamp
AgentSettingsSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

export const AgentSettings = mongoose.model('AgentSettings', AgentSettingsSchema, 'agent_settings');

// Helper to get current settings
export async function getAgentSettings() {
  let settings = await AgentSettings.findOne({ key: 'default' });
  if (!settings) {
    settings = await AgentSettings.create({ key: 'default' });
  }
  return settings;
}

// Helper to check if in test mode
export async function isTestMode(): Promise<boolean> {
  const settings = await getAgentSettings();
  return settings.databaseMode === 'test';
}

// Helper to get collection name based on mode
export async function getCollectionName(baseName: 'segments' | 'workflows' | 'campaigns' | 'templates'): Promise<string> {
  const settings = await getAgentSettings();
  if (settings.databaseMode === 'test') {
    return (settings.testCollections as any)?.[baseName] || `test_${baseName}`;
  }
  // Return standard collection names for production
  const productionNames: Record<string, string> = {
    segments: 'segments',
    workflows: 'workflows',
    campaigns: 'campaigns',
    templates: 'templates',
  };
  return productionNames[baseName] || baseName;
}
