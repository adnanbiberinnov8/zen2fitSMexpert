/**
 * Orchestration State Machine - Stub
 *
 * Previously managed state transitions for orchestrated agent conversations.
 * Stubbed until PostgreSQL tables for agent state are created.
 */

export type OrchestrationState =
  | 'idle'
  | 'understanding_intent'
  | 'planning'
  | 'delegating'
  | 'executing_skill'
  | 'awaiting_confirmation'
  | 'processing_result'
  | 'synthesizing_response'
  | 'completed'
  | 'error_recovery';

class StateMachine {
  canTransition(_from: OrchestrationState, _to: OrchestrationState): boolean {
    return true;
  }

  getNextStates(_current: OrchestrationState): OrchestrationState[] {
    return [];
  }
}

export const stateMachine = new StateMachine();
