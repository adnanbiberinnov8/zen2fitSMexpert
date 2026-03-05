/**
 * Loop Detector - Stub
 *
 * Previously prevented infinite loops in orchestrated conversations.
 * Stubbed until PostgreSQL tables for agent state are created.
 */

export interface LoopDetectionResult {
  isLoop: boolean;
  reason?: string;
}

export interface LoopDetector {
  checkSkillCall(skillName: string): LoopDetectionResult;
  checkDelegation(agentId: string): LoopDetectionResult;
  checkStateTransition(from: string, to: string): LoopDetectionResult;
}

export function createLoopDetector(): LoopDetector {
  return {
    checkSkillCall: () => ({ isLoop: false }),
    checkDelegation: () => ({ isLoop: false }),
    checkStateTransition: () => ({ isLoop: false }),
  };
}
