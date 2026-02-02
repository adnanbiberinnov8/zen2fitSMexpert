/**
 * Agent Usage Model
 *
 * Tracks token usage and costs for AI agent requests:
 * - Input/output token counts
 * - Cost calculations in cents
 * - CDP Token calculation ($0.10 = 1 token)
 * - Latency metrics
 * - Skills used per request
 */

import mongoose, { Document } from 'mongoose';
import { nanoid } from 'nanoid';

export interface IAgentUsage {
  _id: string;
  agentId: string;
  sessionId: string;
  conversationId?: string;

  aiModel: string;      // Renamed from 'model' to avoid Mongoose conflict
  requestTimestamp: Date;

  // Token counts
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;

  // Cost in cents (avoids floating point issues)
  inputCostCents: number;
  outputCostCents: number;
  totalCostCents: number;

  // CDP Token calculation: $0.10 = 1 CDP token
  // totalCostCents / 10 = cdpTokens
  cdpTokens: number;

  latencyMs: number;
  skillsUsed: string[];
  errorType?: string;

  createdAt: Date;
}

const AgentUsageSchema = new mongoose.Schema<IAgentUsage>({
  _id: { type: String, default: () => nanoid() },
  agentId: { type: String, required: true, index: true },
  sessionId: { type: String, required: true, index: true },
  conversationId: { type: String, index: true },

  aiModel: { type: String, required: true },
  requestTimestamp: { type: Date, default: Date.now, index: true },

  // Token counts
  inputTokens: { type: Number, default: 0 },
  outputTokens: { type: Number, default: 0 },
  totalTokens: { type: Number, default: 0 },

  // Cost in cents
  inputCostCents: { type: Number, default: 0 },
  outputCostCents: { type: Number, default: 0 },
  totalCostCents: { type: Number, default: 0 },

  // CDP tokens ($0.10 = 1 token)
  cdpTokens: { type: Number, default: 0 },

  latencyMs: { type: Number, default: 0 },
  skillsUsed: [{ type: String }],
  errorType: { type: String },

  createdAt: { type: Date, default: Date.now }
}, {
  timestamps: { createdAt: true, updatedAt: false },
  collection: 'agent_usage'
});

// Compound indexes for common queries
AgentUsageSchema.index({ agentId: 1, requestTimestamp: -1 });
AgentUsageSchema.index({ requestTimestamp: -1 });
AgentUsageSchema.index({ sessionId: 1, requestTimestamp: -1 });

export const AgentUsage = mongoose.model<IAgentUsage>('AgentUsage', AgentUsageSchema);

/**
 * Get usage summary for a date range
 */
export async function getUsageSummary(
  startDate: Date,
  endDate: Date
): Promise<{
  totalRequests: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  totalCostCents: number;
  totalCdpTokens: number;
  avgLatencyMs: number;
}> {
  const result = await AgentUsage.aggregate([
    {
      $match: {
        requestTimestamp: { $gte: startDate, $lte: endDate }
      }
    },
    {
      $group: {
        _id: null,
        totalRequests: { $sum: 1 },
        totalInputTokens: { $sum: '$inputTokens' },
        totalOutputTokens: { $sum: '$outputTokens' },
        totalTokens: { $sum: '$totalTokens' },
        totalCostCents: { $sum: '$totalCostCents' },
        totalCdpTokens: { $sum: '$cdpTokens' },
        avgLatencyMs: { $avg: '$latencyMs' }
      }
    }
  ]);

  return result[0] || {
    totalRequests: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalTokens: 0,
    totalCostCents: 0,
    totalCdpTokens: 0,
    avgLatencyMs: 0
  };
}

/**
 * Get usage breakdown by agent
 */
export async function getUsageByAgent(
  startDate: Date,
  endDate: Date
): Promise<Array<{
  agentId: string;
  requests: number;
  totalTokens: number;
  totalCostCents: number;
  totalCdpTokens: number;
  avgLatencyMs: number;
}>> {
  return AgentUsage.aggregate([
    {
      $match: {
        requestTimestamp: { $gte: startDate, $lte: endDate }
      }
    },
    {
      $group: {
        _id: '$agentId',
        requests: { $sum: 1 },
        totalTokens: { $sum: '$totalTokens' },
        totalCostCents: { $sum: '$totalCostCents' },
        totalCdpTokens: { $sum: '$cdpTokens' },
        avgLatencyMs: { $avg: '$latencyMs' }
      }
    },
    {
      $project: {
        _id: 0,
        agentId: '$_id',
        requests: 1,
        totalTokens: 1,
        totalCostCents: 1,
        totalCdpTokens: 1,
        avgLatencyMs: 1
      }
    },
    { $sort: { totalCostCents: -1 } }
  ]);
}

/**
 * Get daily usage for charts
 */
export async function getDailyUsage(
  startDate: Date,
  endDate: Date
): Promise<Array<{
  date: string;
  requests: number;
  totalTokens: number;
  totalCostCents: number;
  totalCdpTokens: number;
}>> {
  return AgentUsage.aggregate([
    {
      $match: {
        requestTimestamp: { $gte: startDate, $lte: endDate }
      }
    },
    {
      $group: {
        _id: {
          $dateToString: { format: '%Y-%m-%d', date: '$requestTimestamp' }
        },
        requests: { $sum: 1 },
        totalTokens: { $sum: '$totalTokens' },
        totalCostCents: { $sum: '$totalCostCents' },
        totalCdpTokens: { $sum: '$cdpTokens' }
      }
    },
    {
      $project: {
        _id: 0,
        date: '$_id',
        requests: 1,
        totalTokens: 1,
        totalCostCents: 1,
        totalCdpTokens: 1
      }
    },
    { $sort: { date: 1 } }
  ]);
}

/**
 * Get recent usage records for debugging
 */
export async function getRecentUsage(limit: number = 50): Promise<IAgentUsage[]> {
  return AgentUsage.find()
    .sort({ requestTimestamp: -1 })
    .limit(limit)
    .lean();
}
