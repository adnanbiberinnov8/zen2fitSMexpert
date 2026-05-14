/**
 * Feature Agents Index
 *
 * Exports all feature-specific AI agents and their types
 */

export * from './base-agent';
export * from './shared-skills';
export { segmentsAgent, SegmentsAgent } from './segments-agent';
export { workflowsAgent, WorkflowsAgent } from './workflows-agent';
export { campaignsAgent, CampaignsAgent } from './campaigns-agent';
export { emailBuilderAgent, EmailBuilderAgent } from './email-builder-agent';
export { dataAnalystAgent, DataAnalystAgent } from './data-analyst-agent';
export { orchestratorAgent, OrchestratorAgent } from './orchestrator-agent';
export type { OrchestratedResponse } from './orchestrator-agent';
export { creativeDirectorAgent, CreativeDirectorAgent } from './creative-director-agent';
export { socialMediaAgent, SocialMediaAgent } from './social-media-agent';

import { segmentsAgent } from './segments-agent';
import { workflowsAgent } from './workflows-agent';
import { campaignsAgent } from './campaigns-agent';
import { emailBuilderAgent } from './email-builder-agent';
import { dataAnalystAgent } from './data-analyst-agent';
import { creativeDirectorAgent } from './creative-director-agent';
import { socialMediaAgent } from './social-media-agent';
import type { BaseFeatureAgent } from './base-agent';

// Map of feature name to agent instance
export const featureAgents: Record<string, BaseFeatureAgent> = {
  segments: segmentsAgent,
  workflows: workflowsAgent,
  campaigns: campaignsAgent,
  'email-builder': emailBuilderAgent,
  'data-analyst': dataAnalystAgent,
  'creative-director': creativeDirectorAgent,
  'social-media': socialMediaAgent,
};

// Map of agent ID to feature key (for orchestrator)
export const agentIdToFeature: Record<string, string> = {
  'segment-expert': 'segments',
  'workflow-expert': 'workflows',
  'campaign-expert': 'campaigns',
  'email-builder-expert': 'email-builder',
  'data-analyst': 'data-analyst',
  'creative-director': 'creative-director',
  'social-media-expert': 'social-media',
};

/**
 * Get the appropriate agent for a feature
 */
export function getAgentForFeature(feature: string): BaseFeatureAgent | null {
  return featureAgents[feature] || null;
}

/**
 * Get agent by its ID
 */
export function getAgentById(agentId: string): BaseFeatureAgent | null {
  const feature = agentIdToFeature[agentId];
  if (feature) {
    return featureAgents[feature] || null;
  }
  return null;
}

/**
 * Get all available agents
 */
export function getAllAgents(): { agentId: string; feature: string; agent: BaseFeatureAgent }[] {
  return Object.entries(agentIdToFeature).map(([agentId, feature]) => ({
    agentId,
    feature,
    agent: featureAgents[feature]
  }));
}
