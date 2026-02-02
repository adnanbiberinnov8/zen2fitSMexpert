/**
 * Orchestration State Machine
 *
 * Manages state transitions for orchestrated agent conversations.
 * Prevents infinite loops and ensures proper flow through states.
 *
 * States:
 * - idle: Initial state, waiting for user input
 * - understanding_intent: Analyzing user request
 * - planning: Determining which agents/skills to use
 * - delegating: Handing off to specialized agent
 * - executing_skill: Running a skill
 * - awaiting_confirmation: Waiting for user to confirm action
 * - processing_result: Processing skill result
 * - synthesizing_response: Combining results for response
 * - completed: Conversation finished
 * - error_recovery: Handling error state
 */

import {
  OrchestrationState,
  IAgentConversation,
  transitionState,
  MAX_TRANSITIONS
} from '../../models/AgentConversation';

// Valid state transitions
const VALID_TRANSITIONS: Record<OrchestrationState, OrchestrationState[]> = {
  'idle': ['understanding_intent'],
  'understanding_intent': ['planning', 'error_recovery'],
  'planning': ['delegating', 'executing_skill', 'error_recovery'],
  'delegating': ['executing_skill', 'awaiting_confirmation', 'error_recovery'],
  'executing_skill': ['processing_result', 'awaiting_confirmation', 'error_recovery'],
  'awaiting_confirmation': ['executing_skill', 'synthesizing_response', 'error_recovery'],
  'processing_result': ['synthesizing_response', 'delegating', 'executing_skill', 'error_recovery'],
  'synthesizing_response': ['completed', 'idle', 'error_recovery'],
  'completed': ['idle'],
  'error_recovery': ['idle', 'completed']
};

export interface StateTransitionResult {
  success: boolean;
  newState?: OrchestrationState;
  error?: string;
  conversation?: IAgentConversation;
}

export class StateMachine {
  /**
   * Check if a transition is valid
   */
  isValidTransition(fromState: OrchestrationState, toState: OrchestrationState): boolean {
    const validTargets = VALID_TRANSITIONS[fromState];
    return validTargets?.includes(toState) ?? false;
  }

  /**
   * Get valid next states from current state
   */
  getValidNextStates(currentState: OrchestrationState): OrchestrationState[] {
    return VALID_TRANSITIONS[currentState] || [];
  }

  /**
   * Attempt a state transition
   */
  async transition(
    conversationId: string,
    currentState: OrchestrationState,
    newState: OrchestrationState,
    agentId?: string,
    reason?: string
  ): Promise<StateTransitionResult> {
    // Validate transition
    if (!this.isValidTransition(currentState, newState)) {
      return {
        success: false,
        error: `Invalid transition from ${currentState} to ${newState}. Valid targets: ${VALID_TRANSITIONS[currentState]?.join(', ') || 'none'}`
      };
    }

    // Perform transition
    const result = await transitionState(conversationId, newState, agentId, reason);

    if (!result.success) {
      return {
        success: false,
        error: result.error
      };
    }

    return {
      success: true,
      newState,
      conversation: result.conversation
    };
  }

  /**
   * Check if conversation has exceeded transition limit
   */
  isOverLimit(transitionCount: number): boolean {
    return transitionCount >= MAX_TRANSITIONS;
  }

  /**
   * Get state description for UI
   */
  getStateDescription(state: OrchestrationState): string {
    const descriptions: Record<OrchestrationState, string> = {
      'idle': 'Waiting for input',
      'understanding_intent': 'Analyzing your request...',
      'planning': 'Planning how to help...',
      'delegating': 'Consulting specialist agent...',
      'executing_skill': 'Executing action...',
      'awaiting_confirmation': 'Waiting for confirmation',
      'processing_result': 'Processing results...',
      'synthesizing_response': 'Preparing response...',
      'completed': 'Completed',
      'error_recovery': 'Recovering from error...'
    };
    return descriptions[state] || state;
  }

  /**
   * Check if state indicates conversation is in progress
   */
  isInProgress(state: OrchestrationState): boolean {
    return !['idle', 'completed', 'error_recovery'].includes(state);
  }

  /**
   * Check if state requires user input
   */
  requiresUserInput(state: OrchestrationState): boolean {
    return ['idle', 'awaiting_confirmation'].includes(state);
  }

  /**
   * Get the typical flow for a simple request
   */
  getTypicalFlow(): OrchestrationState[] {
    return [
      'idle',
      'understanding_intent',
      'planning',
      'executing_skill',
      'processing_result',
      'synthesizing_response',
      'completed'
    ];
  }

  /**
   * Get the flow for a delegated request
   */
  getDelegatedFlow(): OrchestrationState[] {
    return [
      'idle',
      'understanding_intent',
      'planning',
      'delegating',
      'executing_skill',
      'processing_result',
      'synthesizing_response',
      'completed'
    ];
  }

  /**
   * Get the flow for a request requiring confirmation
   */
  getConfirmationFlow(): OrchestrationState[] {
    return [
      'idle',
      'understanding_intent',
      'planning',
      'executing_skill',
      'awaiting_confirmation',
      'executing_skill',
      'processing_result',
      'synthesizing_response',
      'completed'
    ];
  }
}

// Export singleton
export const stateMachine = new StateMachine();
