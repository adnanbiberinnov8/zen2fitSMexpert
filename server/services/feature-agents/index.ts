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

import { segmentsAgent } from './segments-agent';
import { workflowsAgent } from './workflows-agent';
import { campaignsAgent } from './campaigns-agent';
import type { BaseFeatureAgent } from './base-agent';

// Map of feature name to agent instance
export const featureAgents: Record<string, BaseFeatureAgent> = {
  segments: segmentsAgent,
  workflows: workflowsAgent,
  campaigns: campaignsAgent
};

/**
 * Get the appropriate agent for a feature
 */
export function getAgentForFeature(feature: string): BaseFeatureAgent | null {
  return featureAgents[feature] || null;
}
