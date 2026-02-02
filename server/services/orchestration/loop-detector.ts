/**
 * Loop Detector
 *
 * Prevents infinite loops in orchestrated agent conversations by:
 * - Tracking skill invocation counts
 * - Detecting delegation cycles (A → B → A)
 * - Monitoring state transition patterns
 * - Enforcing maximum limits
 */

import { StateTransition, MAX_TRANSITIONS, MAX_SKILL_CALLS_PER_SKILL, MAX_AGENT_DELEGATIONS } from '../../models/AgentConversation';

export interface LoopDetectionResult {
  isLoop: boolean;
  reason?: string;
  details?: Record<string, any>;
}

export class LoopDetector {
  private skillCounts: Map<string, number> = new Map();
  private delegationHistory: string[] = [];
  private transitionCount: number = 0;

  /**
   * Reset all counters (for new conversation)
   */
  reset(): void {
    this.skillCounts.clear();
    this.delegationHistory = [];
    this.transitionCount = 0;
  }

  /**
   * Initialize from existing conversation state
   */
  initFromHistory(stateHistory: StateTransition[], skillsUsed: string[], delegations: string[]): void {
    this.reset();
    this.transitionCount = stateHistory.length;

    // Count skill usage
    for (const skill of skillsUsed) {
      const count = this.skillCounts.get(skill) || 0;
      this.skillCounts.set(skill, count + 1);
    }

    // Track delegation history
    this.delegationHistory = [...delegations];
  }

  /**
   * Check if calling a skill would cause a loop
   */
  checkSkillLoop(skillName: string): LoopDetectionResult {
    const currentCount = this.skillCounts.get(skillName) || 0;

    if (currentCount >= MAX_SKILL_CALLS_PER_SKILL) {
      return {
        isLoop: true,
        reason: `Skill "${skillName}" has been called ${currentCount} times (max: ${MAX_SKILL_CALLS_PER_SKILL})`,
        details: {
          skillName,
          callCount: currentCount,
          maxAllowed: MAX_SKILL_CALLS_PER_SKILL
        }
      };
    }

    return { isLoop: false };
  }

  /**
   * Record a skill invocation
   */
  recordSkillCall(skillName: string): void {
    const count = this.skillCounts.get(skillName) || 0;
    this.skillCounts.set(skillName, count + 1);
  }

  /**
   * Check if delegating to an agent would cause a loop
   * Detects patterns like: A → B → A or A → B → C → A
   */
  checkDelegationLoop(agentId: string): LoopDetectionResult {
    // Check total delegation count
    if (this.delegationHistory.length >= MAX_AGENT_DELEGATIONS) {
      return {
        isLoop: true,
        reason: `Maximum agent delegations (${MAX_AGENT_DELEGATIONS}) reached`,
        details: {
          delegationCount: this.delegationHistory.length,
          maxAllowed: MAX_AGENT_DELEGATIONS,
          history: this.delegationHistory
        }
      };
    }

    // Check for immediate back-delegation (A → B → A)
    if (this.delegationHistory.length >= 2) {
      const lastAgent = this.delegationHistory[this.delegationHistory.length - 1];
      const secondLastAgent = this.delegationHistory[this.delegationHistory.length - 2];

      if (agentId === secondLastAgent && lastAgent !== agentId) {
        return {
          isLoop: true,
          reason: `Back-delegation detected: ${secondLastAgent} → ${lastAgent} → ${agentId}`,
          details: {
            pattern: 'back-delegation',
            agents: [secondLastAgent, lastAgent, agentId]
          }
        };
      }
    }

    // Check for circular delegation (A → B → C → A)
    const agentIndex = this.delegationHistory.indexOf(agentId);
    if (agentIndex !== -1 && agentIndex < this.delegationHistory.length - 1) {
      const cycle = this.delegationHistory.slice(agentIndex).concat([agentId]);
      return {
        isLoop: true,
        reason: `Circular delegation detected: ${cycle.join(' → ')}`,
        details: {
          pattern: 'circular',
          cycle
        }
      };
    }

    return { isLoop: false };
  }

  /**
   * Record a delegation to an agent
   */
  recordDelegation(agentId: string): void {
    this.delegationHistory.push(agentId);
  }

  /**
   * Check if transition limit is exceeded
   */
  checkTransitionLimit(): LoopDetectionResult {
    if (this.transitionCount >= MAX_TRANSITIONS) {
      return {
        isLoop: true,
        reason: `Maximum state transitions (${MAX_TRANSITIONS}) reached`,
        details: {
          transitionCount: this.transitionCount,
          maxAllowed: MAX_TRANSITIONS
        }
      };
    }

    return { isLoop: false };
  }

  /**
   * Record a state transition
   */
  recordTransition(): void {
    this.transitionCount++;
  }

  /**
   * Comprehensive loop check before any action
   */
  checkForLoops(
    action: 'transition' | 'skill' | 'delegation',
    target?: string
  ): LoopDetectionResult {
    // Always check transition limit
    const transitionCheck = this.checkTransitionLimit();
    if (transitionCheck.isLoop) {
      return transitionCheck;
    }

    // Check specific action
    switch (action) {
      case 'skill':
        if (target) {
          return this.checkSkillLoop(target);
        }
        break;
      case 'delegation':
        if (target) {
          return this.checkDelegationLoop(target);
        }
        break;
    }

    return { isLoop: false };
  }

  /**
   * Get current status summary
   */
  getStatus(): {
    transitionCount: number;
    skillCounts: Record<string, number>;
    delegationHistory: string[];
    warnings: string[];
  } {
    const warnings: string[] = [];

    // Check for approaching limits
    if (this.transitionCount >= MAX_TRANSITIONS * 0.8) {
      warnings.push(`Approaching transition limit (${this.transitionCount}/${MAX_TRANSITIONS})`);
    }

    if (this.delegationHistory.length >= MAX_AGENT_DELEGATIONS * 0.8) {
      warnings.push(`Approaching delegation limit (${this.delegationHistory.length}/${MAX_AGENT_DELEGATIONS})`);
    }

    for (const [skill, count] of this.skillCounts) {
      if (count >= MAX_SKILL_CALLS_PER_SKILL * 0.67) {
        warnings.push(`Skill "${skill}" approaching call limit (${count}/${MAX_SKILL_CALLS_PER_SKILL})`);
      }
    }

    return {
      transitionCount: this.transitionCount,
      skillCounts: Object.fromEntries(this.skillCounts),
      delegationHistory: this.delegationHistory,
      warnings
    };
  }

  /**
   * Check if the conversation appears to be stuck
   */
  detectStuckPattern(recentStates: string[]): LoopDetectionResult {
    if (recentStates.length < 4) {
      return { isLoop: false };
    }

    // Check for oscillation (A-B-A-B pattern)
    const last4 = recentStates.slice(-4);
    if (last4[0] === last4[2] && last4[1] === last4[3] && last4[0] !== last4[1]) {
      return {
        isLoop: true,
        reason: `State oscillation detected: ${last4.join(' → ')}`,
        details: {
          pattern: 'oscillation',
          states: last4
        }
      };
    }

    // Check for repetition (A-A-A pattern)
    const last3 = recentStates.slice(-3);
    if (last3[0] === last3[1] && last3[1] === last3[2]) {
      return {
        isLoop: true,
        reason: `State repetition detected: staying in ${last3[0]}`,
        details: {
          pattern: 'repetition',
          state: last3[0]
        }
      };
    }

    return { isLoop: false };
  }
}

// Factory function for creating new detectors
export function createLoopDetector(): LoopDetector {
  return new LoopDetector();
}
