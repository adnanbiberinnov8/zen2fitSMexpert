/**
 * Feature Agent Types
 *
 * Shared types for feature agent components
 */

export interface AgentAction {
  label: string;
  type: 'view' | 'edit' | 'confirm' | 'cancel';
  url?: string;
  actionId?: string;
}

export interface AgentActionResult {
  success: boolean;
  message: string;
  data?: Record<string, any>;
  preview?: any;
  requiresConfirmation?: boolean;
  actions?: AgentAction[];
}

export interface PendingAction {
  skillName: string;
  params: Record<string, any>;
  preview: any;
}

export interface AgentResponse {
  message: string;
  skillUsed?: string;
  result?: AgentActionResult;
  pendingAction?: PendingAction;
}

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  result?: AgentActionResult;
  pendingAction?: PendingAction;
}

export type FeatureType = 'segments' | 'workflows' | 'campaigns' | 'email-builder';

export interface FeatureAgentProps {
  feature: FeatureType;
  context?: Record<string, any>;
  onActionComplete?: (result: AgentActionResult) => void;
}
