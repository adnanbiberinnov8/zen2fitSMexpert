/**
 * Orchestrator Agent - Stub
 *
 * Previously coordinated specialized agents with MongoDB-backed state.
 * Stubbed until PostgreSQL tables for agent state are created.
 */

import type { AgentResponse, AgentContext } from './base-agent';

export interface OrchestratedResponse {
  response: string;
  agentUsed?: string;
  conversationId?: string;
}

export class OrchestratorAgent {
  async processMessage(
    message: string,
    _context?: AgentContext
  ): Promise<OrchestratedResponse> {
    return {
      response: `Agent orchestration is not available. Message: ${message}`,
      agentUsed: 'orchestrator',
    };
  }
}

export const orchestratorAgent = new OrchestratorAgent();
