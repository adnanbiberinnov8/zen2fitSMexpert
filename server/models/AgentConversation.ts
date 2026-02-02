/**
 * Agent Conversation Model
 *
 * Tracks conversation state for orchestrated agent interactions:
 * - State machine tracking
 * - Message history
 * - Agent handoffs
 * - Aggregated usage metrics
 */

import mongoose, { Document } from 'mongoose';
import { nanoid } from 'nanoid';

// Orchestration states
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

export interface StateTransition {
  fromState: OrchestrationState;
  toState: OrchestrationState;
  timestamp: Date;
  agentId?: string;
  reason?: string;
}

export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  agentId?: string;
  skillUsed?: string;
  timestamp: Date;
  tokenCount?: number;
}

export type ConversationStatus = 'active' | 'completed' | 'error' | 'timeout';

export interface IAgentConversation extends Document {
  _id: string;               // conversationId
  sessionId: string;
  userId?: string;
  feature: string;

  // State machine
  currentState: OrchestrationState;
  stateHistory: StateTransition[];

  // Messages
  messages: ConversationMessage[];

  // Agent tracking
  primaryAgent: string;
  involvedAgents: string[];
  context: Record<string, any>;

  // Pending action (for confirmation flow)
  pendingAction?: {
    skillName: string;
    params: any;
    preview: any;
    agentId: string;
  };

  status: ConversationStatus;

  // Aggregated metrics
  totalTokens: number;
  totalCdpTokens: number;
  totalCostCents: number;
  transitionCount: number;

  createdAt: Date;
  updatedAt: Date;
}

const StateTransitionSchema = new mongoose.Schema({
  fromState: { type: String, required: true },
  toState: { type: String, required: true },
  timestamp: { type: Date, default: Date.now },
  agentId: { type: String },
  reason: { type: String }
}, { _id: false });

const ConversationMessageSchema = new mongoose.Schema({
  id: { type: String, default: () => nanoid(10) },
  role: { type: String, enum: ['user', 'assistant', 'system'], required: true },
  content: { type: String, required: true },
  agentId: { type: String },
  skillUsed: { type: String },
  timestamp: { type: Date, default: Date.now },
  tokenCount: { type: Number }
}, { _id: false });

const PendingActionSchema = new mongoose.Schema({
  skillName: { type: String, required: true },
  params: { type: mongoose.Schema.Types.Mixed },
  preview: { type: mongoose.Schema.Types.Mixed },
  agentId: { type: String, required: true }
}, { _id: false });

const AgentConversationSchema = new mongoose.Schema<IAgentConversation>({
  _id: { type: String, default: () => nanoid() },
  sessionId: { type: String, required: true, index: true },
  userId: { type: String, index: true },
  feature: { type: String, required: true, index: true },

  // State machine
  currentState: {
    type: String,
    enum: ['idle', 'understanding_intent', 'planning', 'delegating', 'executing_skill',
           'awaiting_confirmation', 'processing_result', 'synthesizing_response',
           'completed', 'error_recovery'],
    default: 'idle'
  },
  stateHistory: [StateTransitionSchema],

  // Messages
  messages: [ConversationMessageSchema],

  // Agent tracking
  primaryAgent: { type: String, required: true },
  involvedAgents: [{ type: String }],
  context: { type: mongoose.Schema.Types.Mixed, default: {} },

  // Pending action
  pendingAction: PendingActionSchema,

  status: {
    type: String,
    enum: ['active', 'completed', 'error', 'timeout'],
    default: 'active'
  },

  // Aggregated metrics
  totalTokens: { type: Number, default: 0 },
  totalCdpTokens: { type: Number, default: 0 },
  totalCostCents: { type: Number, default: 0 },
  transitionCount: { type: Number, default: 0 },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
}, {
  timestamps: true,
  collection: 'agent_conversations'
});

// Indexes
AgentConversationSchema.index({ sessionId: 1, createdAt: -1 });
AgentConversationSchema.index({ status: 1, updatedAt: -1 });
AgentConversationSchema.index({ feature: 1, createdAt: -1 });

// Pre-save hook
AgentConversationSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

export const AgentConversation = mongoose.model<IAgentConversation>(
  'AgentConversation',
  AgentConversationSchema
);

// Constants for loop prevention
export const MAX_TRANSITIONS = 10;
export const MAX_SKILL_CALLS_PER_SKILL = 3;
export const MAX_AGENT_DELEGATIONS = 5;

/**
 * Create a new conversation
 */
export async function createConversation(
  sessionId: string,
  feature: string,
  primaryAgent: string,
  userId?: string
): Promise<IAgentConversation> {
  return AgentConversation.create({
    sessionId,
    feature,
    primaryAgent,
    userId,
    involvedAgents: [primaryAgent],
    currentState: 'idle',
    status: 'active'
  });
}

/**
 * Get conversation by ID
 */
export async function getConversation(conversationId: string): Promise<IAgentConversation | null> {
  return AgentConversation.findById(conversationId);
}

/**
 * Get active conversation for a session and feature
 */
export async function getActiveConversation(
  sessionId: string,
  feature: string
): Promise<IAgentConversation | null> {
  return AgentConversation.findOne({
    sessionId,
    feature,
    status: 'active'
  }).sort({ createdAt: -1 });
}

/**
 * Add a message to conversation
 */
export async function addMessage(
  conversationId: string,
  message: Omit<ConversationMessage, 'id' | 'timestamp'>
): Promise<IAgentConversation | null> {
  return AgentConversation.findByIdAndUpdate(
    conversationId,
    {
      $push: {
        messages: {
          ...message,
          id: nanoid(10),
          timestamp: new Date()
        }
      },
      $set: { updatedAt: new Date() }
    },
    { new: true }
  );
}

/**
 * Transition to a new state
 */
export async function transitionState(
  conversationId: string,
  newState: OrchestrationState,
  agentId?: string,
  reason?: string
): Promise<{ success: boolean; conversation?: IAgentConversation; error?: string }> {
  const conversation = await AgentConversation.findById(conversationId);
  if (!conversation) {
    return { success: false, error: 'Conversation not found' };
  }

  // Check transition limit
  if (conversation.transitionCount >= MAX_TRANSITIONS) {
    return {
      success: false,
      error: `Maximum transitions (${MAX_TRANSITIONS}) reached. This may indicate a loop.`
    };
  }

  const transition: StateTransition = {
    fromState: conversation.currentState,
    toState: newState,
    timestamp: new Date(),
    agentId,
    reason
  };

  const updated = await AgentConversation.findByIdAndUpdate(
    conversationId,
    {
      $set: {
        currentState: newState,
        updatedAt: new Date()
      },
      $push: { stateHistory: transition },
      $inc: { transitionCount: 1 }
    },
    { new: true }
  );

  return { success: true, conversation: updated || undefined };
}

/**
 * Set pending action for confirmation
 */
export async function setPendingAction(
  conversationId: string,
  skillName: string,
  params: any,
  preview: any,
  agentId: string
): Promise<IAgentConversation | null> {
  return AgentConversation.findByIdAndUpdate(
    conversationId,
    {
      $set: {
        pendingAction: { skillName, params, preview, agentId },
        currentState: 'awaiting_confirmation',
        updatedAt: new Date()
      }
    },
    { new: true }
  );
}

/**
 * Clear pending action
 */
export async function clearPendingAction(
  conversationId: string
): Promise<IAgentConversation | null> {
  return AgentConversation.findByIdAndUpdate(
    conversationId,
    {
      $unset: { pendingAction: 1 },
      $set: { updatedAt: new Date() }
    },
    { new: true }
  );
}

/**
 * Update aggregated metrics
 */
export async function updateMetrics(
  conversationId: string,
  tokens: number,
  cdpTokens: number,
  costCents: number
): Promise<IAgentConversation | null> {
  return AgentConversation.findByIdAndUpdate(
    conversationId,
    {
      $inc: {
        totalTokens: tokens,
        totalCdpTokens: cdpTokens,
        totalCostCents: costCents
      },
      $set: { updatedAt: new Date() }
    },
    { new: true }
  );
}

/**
 * Mark conversation as completed
 */
export async function completeConversation(
  conversationId: string
): Promise<IAgentConversation | null> {
  return AgentConversation.findByIdAndUpdate(
    conversationId,
    {
      $set: {
        status: 'completed',
        currentState: 'completed',
        updatedAt: new Date()
      }
    },
    { new: true }
  );
}

/**
 * Mark conversation as error
 */
export async function errorConversation(
  conversationId: string,
  errorMessage: string
): Promise<IAgentConversation | null> {
  return AgentConversation.findByIdAndUpdate(
    conversationId,
    {
      $set: {
        status: 'error',
        currentState: 'error_recovery',
        updatedAt: new Date()
      },
      $push: {
        messages: {
          id: nanoid(10),
          role: 'system',
          content: `Error: ${errorMessage}`,
          timestamp: new Date()
        }
      }
    },
    { new: true }
  );
}

/**
 * Add agent to involved agents list
 */
export async function addInvolvedAgent(
  conversationId: string,
  agentId: string
): Promise<IAgentConversation | null> {
  return AgentConversation.findByIdAndUpdate(
    conversationId,
    {
      $addToSet: { involvedAgents: agentId },
      $set: { updatedAt: new Date() }
    },
    { new: true }
  );
}
