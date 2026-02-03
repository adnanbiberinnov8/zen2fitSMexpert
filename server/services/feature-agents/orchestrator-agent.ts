/**
 * Orchestrator Agent
 *
 * Meta-agent that coordinates all specialized agents:
 * - Classifies user intent to determine which agent should handle request
 * - Delegates to specialized agents
 * - Coordinates multi-agent tasks
 * - Synthesizes final responses
 * - Manages state machine and loop prevention
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import { getAgentConfig, getAllAgentConfigs, IAgentConfiguration } from '../../models/AgentConfiguration';
import { getModelId, DEFAULT_MODEL } from '../../config/model-pricing';
import { usageTrackingService } from '../usage-tracking-service';
import {
  IAgentConversation,
  OrchestrationState,
  createConversation,
  getConversation,
  getActiveConversation,
  addMessage,
  transitionState,
  setPendingAction,
  clearPendingAction,
  addInvolvedAgent,
  completeConversation,
  errorConversation
} from '../../models/AgentConversation';
import { stateMachine } from '../orchestration/state-machine';
import { createLoopDetector, LoopDetector } from '../orchestration/loop-detector';
import { featureAgents } from './index';
import type { AgentResponse, AgentContext, AgentMessage } from './base-agent';

// Lazy initialization of Anthropic client
let anthropicClient: Anthropic | null = null;

function getAnthropicClient(): Anthropic {
  if (!anthropicClient) {
    const apiKey = process.env.ANTHROPIC_API_KEY || process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY;
    if (!apiKey) {
      throw new Error('ANTHROPIC_API_KEY environment variable is not set');
    }
    anthropicClient = new Anthropic({ apiKey, timeout: 60000 });
  }
  return anthropicClient;
}

// Intent classification result
interface IntentClassification {
  primaryAgent: string;
  confidence: number;
  reasoning: string;
  requiresMultipleAgents: boolean;
  suggestedAgents?: string[];
}

// Orchestration response
export interface OrchestratedResponse {
  message: string;
  conversationId: string;
  state: OrchestrationState;
  agentUsed?: string;
  skillUsed?: string;
  pendingAction?: {
    skillName: string;
    params: any;
    preview: any;
    agentId: string;
  };
  usage?: {
    tokens: number;
    costCents: number;
    cdpTokens: number;
    latencyMs: number;
  };
  involvedAgents: string[];
}

export class OrchestratorAgent {
  private agentId = 'orchestrator';
  private loopDetectors: Map<string, LoopDetector> = new Map();

  // System prompt for intent classification
  private classificationPrompt = `You are the CDP Orchestrator, responsible for routing user requests to the appropriate specialized agent.

## Available Agents

1. **segment-expert** - Handles segment creation, modification, rule building, and segment queries
   - Keywords: segment, users, customers, filter, rules, audience, targeting
   - Example: "Create a segment for VIP customers", "Show me users who spent over $500"

2. **campaign-expert** - Handles email campaign creation, scheduling, and statistics
   - Keywords: campaign, email, send, newsletter, blast, marketing
   - Example: "Create a campaign", "Send an email to VIP users", "What's the open rate?"

3. **workflow-expert** - Handles automation workflows, triggers, and multi-step email sequences
   - Keywords: workflow, automation, sequence, drip, trigger, when users enter, thank you email, welcome series
   - Example: "Create a welcome series", "When a user reaches $1000, send them an email"
   - IMPORTANT: If user mentions creating an automated email/workflow for customers who meet certain criteria (e.g., "thank you to customers who spent X"), use workflow-expert (NOT segment-expert)

4. **email-builder-expert** - Handles email template creation and styling
   - Keywords: template, design, email builder, modules, layout
   - Example: "Create a new email template", "Add a hero image to the template"

5. **data-analyst** - Handles data queries, reports, and analytics
   - Keywords: analyze, report, statistics, insights, trends, how many
   - Example: "How many users signed up last month?", "Show me purchase trends"

## Response Format

Respond with a JSON object:
{
  "primaryAgent": "agent-id",
  "confidence": 0.95,
  "reasoning": "Brief explanation",
  "requiresMultipleAgents": false,
  "suggestedAgents": ["agent-id"]
}

## Rules
- Choose the most specific agent for the task
- For ambiguous requests, prefer segment-expert or data-analyst for read operations
- For multi-step tasks (e.g., "create a segment and then a campaign"), set requiresMultipleAgents=true
- Confidence should be 0.0 to 1.0 based on how clear the intent is`;

  /**
   * Get or create loop detector for a conversation
   */
  private getLoopDetector(conversationId: string): LoopDetector {
    let detector = this.loopDetectors.get(conversationId);
    if (!detector) {
      detector = createLoopDetector();
      this.loopDetectors.set(conversationId, detector);
    }
    return detector;
  }

  /**
   * Clean up loop detector when conversation ends
   */
  private cleanupLoopDetector(conversationId: string): void {
    this.loopDetectors.delete(conversationId);
  }

  /**
   * Get orchestrator configuration
   */
  private async getConfig(): Promise<IAgentConfiguration | null> {
    return getAgentConfig(this.agentId);
  }

  /**
   * Process an orchestrated message
   */
  async processMessage(
    message: string,
    context: AgentContext & { feature?: string }
  ): Promise<OrchestratedResponse> {
    const startTime = Date.now();
    const sessionId = context.sessionId || nanoid();
    let conversationId = context.conversationId;
    let conversation: IAgentConversation | null = null;

    try {
      // Get or create conversation
      if (conversationId) {
        conversation = await getConversation(conversationId);
      }

      if (!conversation) {
        conversation = await createConversation(
          sessionId,
          context.feature || 'general',
          this.agentId,
          context.userId
        );
        conversationId = conversation._id;
      }

      const loopDetector = this.getLoopDetector(conversationId);

      // Check for loop before starting
      const loopCheck = loopDetector.checkForLoops('transition');
      if (loopCheck.isLoop) {
        await errorConversation(conversationId, loopCheck.reason || 'Loop detected');
        return {
          message: `I detected a potential loop: ${loopCheck.reason}. Please start a new conversation.`,
          conversationId,
          state: 'error_recovery',
          involvedAgents: conversation.involvedAgents
        };
      }

      // Add user message to conversation
      await addMessage(conversationId, { role: 'user', content: message });

      // Check if there's a pending action and user is confirming
      if (conversation.pendingAction) {
        const lowerMessage = message.toLowerCase().trim();
        const confirmPhrases = ['do it', 'yes', 'confirm', 'ok', 'go ahead', 'proceed', 'create it', 'make it', 'sure', 'yep', 'yeah', 'approved', 'approve'];
        const cancelPhrases = ['cancel', 'no', 'stop', 'nevermind', 'never mind', 'abort', 'don\'t', 'dont'];

        if (confirmPhrases.some(phrase => lowerMessage.includes(phrase))) {
          // User is confirming the pending action
          return this.confirmAction(conversationId, context);
        }

        if (cancelPhrases.some(phrase => lowerMessage.includes(phrase))) {
          // User is cancelling the pending action
          return this.cancelAction(conversationId, context);
        }
      }

      // Transition to understanding_intent
      loopDetector.recordTransition();
      await transitionState(conversationId, 'understanding_intent', this.agentId, 'Processing user message');

      // Classify intent
      const classification = await this.classifyIntent(message, conversation);

      // Transition to planning
      loopDetector.recordTransition();
      await transitionState(conversationId, 'planning', this.agentId, `Routing to ${classification.primaryAgent}`);

      // Check if the target agent is enabled
      const targetConfig = await getAgentConfig(classification.primaryAgent);
      if (!targetConfig?.enabled) {
        const response = `The ${classification.primaryAgent} agent is currently disabled. Please enable it in Settings to use this feature.`;
        await addMessage(conversationId, { role: 'assistant', content: response, agentId: this.agentId });
        await transitionState(conversationId, 'completed', this.agentId, 'Target agent disabled');
        return {
          message: response,
          conversationId,
          state: 'completed',
          agentUsed: this.agentId,
          involvedAgents: [this.agentId]
        };
      }

      // Check delegation loop
      const delegationCheck = loopDetector.checkForLoops('delegation', classification.primaryAgent);
      if (delegationCheck.isLoop) {
        await errorConversation(conversationId, delegationCheck.reason || 'Delegation loop detected');
        return {
          message: `I detected a delegation loop: ${delegationCheck.reason}. Please try rephrasing your request.`,
          conversationId,
          state: 'error_recovery',
          involvedAgents: conversation.involvedAgents
        };
      }

      // Record delegation
      loopDetector.recordDelegation(classification.primaryAgent);
      await addInvolvedAgent(conversationId, classification.primaryAgent);

      // Transition to delegating
      loopDetector.recordTransition();
      await transitionState(conversationId, 'delegating', classification.primaryAgent, 'Delegating to specialized agent');

      // Get the target agent
      const featureKey = this.getFeatureKeyFromAgentId(classification.primaryAgent);
      const targetAgent = featureAgents[featureKey];

      if (!targetAgent) {
        const response = `I couldn't find the agent for "${classification.primaryAgent}". Available agents: ${Object.keys(featureAgents).join(', ')}`;
        await addMessage(conversationId, { role: 'assistant', content: response, agentId: this.agentId });
        await transitionState(conversationId, 'error_recovery', this.agentId, 'Agent not found');
        return {
          message: response,
          conversationId,
          state: 'error_recovery',
          agentUsed: this.agentId,
          involvedAgents: conversation.involvedAgents
        };
      }

      // Transition to executing
      loopDetector.recordTransition();
      await transitionState(conversationId, 'executing_skill', classification.primaryAgent, 'Executing agent');

      // Execute the specialized agent
      const conversationHistory = this.buildConversationHistory(conversation);
      const agentResponse = await targetAgent.processMessage(message, conversationHistory, {
        ...context,
        sessionId,
        conversationId
      });

      // Record skill usage
      if (agentResponse.skillUsed) {
        loopDetector.recordSkillCall(agentResponse.skillUsed);
      }

      // Handle pending action (confirmation needed)
      if (agentResponse.pendingAction) {
        await setPendingAction(
          conversationId,
          agentResponse.pendingAction.skillName,
          agentResponse.pendingAction.params,
          agentResponse.pendingAction.preview,
          classification.primaryAgent
        );

        await addMessage(conversationId, {
          role: 'assistant',
          content: agentResponse.message,
          agentId: classification.primaryAgent,
          skillUsed: agentResponse.skillUsed
        });

        // State is already awaiting_confirmation from setPendingAction

        return {
          message: agentResponse.message,
          conversationId,
          state: 'awaiting_confirmation',
          agentUsed: classification.primaryAgent,
          skillUsed: agentResponse.skillUsed,
          pendingAction: {
            ...agentResponse.pendingAction,
            agentId: classification.primaryAgent
          },
          usage: agentResponse.usage,
          involvedAgents: conversation.involvedAgents
        };
      }

      // Transition to synthesizing
      loopDetector.recordTransition();
      await transitionState(conversationId, 'synthesizing_response', this.agentId, 'Preparing response');

      // Add assistant message
      await addMessage(conversationId, {
        role: 'assistant',
        content: agentResponse.message,
        agentId: classification.primaryAgent,
        skillUsed: agentResponse.skillUsed
      });

      // Complete or return to idle
      const finalState: OrchestrationState = 'completed';
      await transitionState(conversationId, finalState, this.agentId, 'Response delivered');

      const latencyMs = Date.now() - startTime;

      return {
        message: agentResponse.message,
        conversationId,
        state: finalState,
        agentUsed: classification.primaryAgent,
        skillUsed: agentResponse.skillUsed,
        usage: agentResponse.usage ? {
          ...agentResponse.usage,
          latencyMs
        } : undefined,
        involvedAgents: [...conversation.involvedAgents, classification.primaryAgent]
      };

    } catch (error: any) {
      console.error('[Orchestrator] Error:', error);

      if (conversationId) {
        await errorConversation(conversationId, error.message);
      }

      return {
        message: `I encountered an error: ${error.message}. Please try again.`,
        conversationId: conversationId || nanoid(),
        state: 'error_recovery',
        involvedAgents: conversation?.involvedAgents || [this.agentId]
      };
    }
  }

  /**
   * Confirm a pending action
   */
  async confirmAction(
    conversationId: string,
    context: AgentContext
  ): Promise<OrchestratedResponse> {
    const conversation = await getConversation(conversationId);

    if (!conversation) {
      return {
        message: 'Conversation not found.',
        conversationId,
        state: 'error_recovery',
        involvedAgents: []
      };
    }

    if (!conversation.pendingAction) {
      return {
        message: 'No pending action to confirm.',
        conversationId,
        state: conversation.currentState,
        involvedAgents: conversation.involvedAgents
      };
    }

    const { skillName, params, agentId } = conversation.pendingAction;

    // Get the target agent
    const featureKey = this.getFeatureKeyFromAgentId(agentId);
    const targetAgent = featureAgents[featureKey];

    if (!targetAgent) {
      return {
        message: `Agent "${agentId}" not found.`,
        conversationId,
        state: 'error_recovery',
        involvedAgents: conversation.involvedAgents
      };
    }

    // Transition to executing
    await transitionState(conversationId, 'executing_skill', agentId, 'Executing confirmed action');

    // Execute the confirmed action
    const result = await targetAgent.executeConfirmedAction(skillName, params, context);

    // Clear pending action
    await clearPendingAction(conversationId);

    // Add result message
    await addMessage(conversationId, {
      role: 'assistant',
      content: result.message,
      agentId,
      skillUsed: skillName
    });

    // Complete conversation
    await transitionState(conversationId, 'completed', this.agentId, 'Action completed');

    return {
      message: result.message,
      conversationId,
      state: 'completed',
      agentUsed: agentId,
      skillUsed: skillName,
      involvedAgents: conversation.involvedAgents
    };
  }

  /**
   * Cancel a pending action
   */
  async cancelAction(conversationId: string): Promise<OrchestratedResponse> {
    const conversation = await getConversation(conversationId);

    if (!conversation) {
      return {
        message: 'Conversation not found.',
        conversationId,
        state: 'error_recovery',
        involvedAgents: []
      };
    }

    await clearPendingAction(conversationId);
    await addMessage(conversationId, {
      role: 'assistant',
      content: 'Action cancelled. How else can I help you?',
      agentId: this.agentId
    });
    await transitionState(conversationId, 'idle', this.agentId, 'Action cancelled');

    return {
      message: 'Action cancelled. How else can I help you?',
      conversationId,
      state: 'idle',
      involvedAgents: conversation.involvedAgents
    };
  }

  /**
   * Classify user intent to determine which agent should handle the request
   */
  private async classifyIntent(
    message: string,
    conversation: IAgentConversation
  ): Promise<IntentClassification> {
    const startTime = Date.now();
    const config = await this.getConfig();
    const modelKey = config?.model || DEFAULT_MODEL;
    const modelId = getModelId(modelKey);

    const client = getAnthropicClient();

    try {
      const response = await client.messages.create({
        model: modelId,
        max_tokens: 512,
        temperature: 0.3,
        system: this.classificationPrompt,
        messages: [
          { role: 'user', content: `Classify this user request:\n\n"${message}"` }
        ]
      });

      const latencyMs = Date.now() - startTime;

      // Track usage
      await usageTrackingService.recordUsage({
        agentId: this.agentId,
        sessionId: conversation.sessionId,
        conversationId: conversation._id,
        modelKey,
        inputTokens: response.usage?.input_tokens || 0,
        outputTokens: response.usage?.output_tokens || 0,
        latencyMs,
        skillsUsed: ['classify_intent']
      });

      // Parse response
      const textBlock = response.content.find(b => b.type === 'text');
      if (textBlock?.type === 'text') {
        try {
          // Extract JSON from response
          const jsonMatch = textBlock.text.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const classification = JSON.parse(jsonMatch[0]);
            return {
              primaryAgent: classification.primaryAgent || 'segment-expert',
              confidence: classification.confidence || 0.5,
              reasoning: classification.reasoning || 'Default classification',
              requiresMultipleAgents: classification.requiresMultipleAgents || false,
              suggestedAgents: classification.suggestedAgents
            };
          }
        } catch {
          console.warn('[Orchestrator] Failed to parse classification response');
        }
      }

      // Default fallback
      return {
        primaryAgent: 'segment-expert',
        confidence: 0.5,
        reasoning: 'Default fallback to segment expert',
        requiresMultipleAgents: false
      };
    } catch (error: any) {
      console.error('[Orchestrator] Classification error:', error);

      // Fallback classification based on keywords
      return this.fallbackClassification(message);
    }
  }

  /**
   * Simple keyword-based fallback classification
   */
  private fallbackClassification(message: string): IntentClassification {
    const lower = message.toLowerCase();

    if (lower.includes('campaign') || lower.includes('send email') || lower.includes('blast')) {
      return {
        primaryAgent: 'campaign-expert',
        confidence: 0.7,
        reasoning: 'Keyword match: campaign-related terms',
        requiresMultipleAgents: false
      };
    }

    if (lower.includes('workflow') || lower.includes('automation') || lower.includes('sequence') || lower.includes('when user')) {
      return {
        primaryAgent: 'workflow-expert',
        confidence: 0.7,
        reasoning: 'Keyword match: workflow-related terms',
        requiresMultipleAgents: false
      };
    }

    if (lower.includes('template') || lower.includes('email builder') || lower.includes('design email')) {
      return {
        primaryAgent: 'email-builder-expert',
        confidence: 0.7,
        reasoning: 'Keyword match: email builder terms',
        requiresMultipleAgents: false
      };
    }

    if (lower.includes('analyze') || lower.includes('report') || lower.includes('statistics') || lower.includes('how many')) {
      return {
        primaryAgent: 'data-analyst',
        confidence: 0.7,
        reasoning: 'Keyword match: analytics terms',
        requiresMultipleAgents: false
      };
    }

    // Default to segment expert
    return {
      primaryAgent: 'segment-expert',
      confidence: 0.5,
      reasoning: 'Default: segment expert handles most queries',
      requiresMultipleAgents: false
    };
  }

  /**
   * Map agent ID to feature key
   */
  private getFeatureKeyFromAgentId(agentId: string): string {
    const mapping: Record<string, string> = {
      'segment-expert': 'segments',
      'campaign-expert': 'campaigns',
      'workflow-expert': 'workflows',
      'email-builder-expert': 'email-builder',
      'data-analyst': 'data-analyst'
    };
    return mapping[agentId] || agentId;
  }

  /**
   * Build conversation history from conversation messages
   */
  private buildConversationHistory(conversation: IAgentConversation): AgentMessage[] {
    return conversation.messages
      .filter(m => m.role === 'user' || m.role === 'assistant')
      .map(m => ({
        role: m.role as 'user' | 'assistant',
        content: m.content
      }));
  }

  /**
   * Get conversation state
   */
  async getConversationState(conversationId: string): Promise<IAgentConversation | null> {
    return getConversation(conversationId);
  }
}

export const orchestratorAgent = new OrchestratorAgent();
