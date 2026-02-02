/**
 * Usage Tracking Service
 *
 * Central service for tracking AI agent usage:
 * - Records token usage and costs
 * - Calculates CDP tokens
 * - Provides usage analytics
 * - Integrates with AgentUsage model
 */

import { nanoid } from 'nanoid';
import { AgentUsage, IAgentUsage, getUsageSummary, getUsageByAgent, getDailyUsage, getRecentUsage } from '../models/AgentUsage';
import { calculateCostCents, calculateCdpTokens, getModelId } from '../config/model-pricing';
import { updateMetrics } from '../models/AgentConversation';

export interface UsageRecord {
  agentId: string;
  sessionId: string;
  conversationId?: string;
  modelKey: string;  // 'opus', 'sonnet', 'haiku'
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  skillsUsed: string[];
  errorType?: string;
}

export interface UsageTrackerResult {
  usageId: string;
  totalTokens: number;
  totalCostCents: number;
  cdpTokens: number;
}

class UsageTrackingService {
  /**
   * Record a usage event
   */
  async recordUsage(record: UsageRecord): Promise<UsageTrackerResult> {
    const { inputCostCents, outputCostCents, totalCostCents } = calculateCostCents(
      record.modelKey,
      record.inputTokens,
      record.outputTokens
    );

    const cdpTokens = calculateCdpTokens(totalCostCents);
    const totalTokens = record.inputTokens + record.outputTokens;

    const usage = await AgentUsage.create({
      _id: nanoid(),
      agentId: record.agentId,
      sessionId: record.sessionId,
      conversationId: record.conversationId,
      aiModel: getModelId(record.modelKey),
      requestTimestamp: new Date(),
      inputTokens: record.inputTokens,
      outputTokens: record.outputTokens,
      totalTokens,
      inputCostCents,
      outputCostCents,
      totalCostCents,
      cdpTokens,
      latencyMs: record.latencyMs,
      skillsUsed: record.skillsUsed,
      errorType: record.errorType
    });

    // Update conversation metrics if conversationId provided
    if (record.conversationId) {
      await updateMetrics(record.conversationId, totalTokens, cdpTokens, totalCostCents);
    }

    console.log(
      `[UsageTracking] ${record.agentId}: ${totalTokens} tokens, ` +
      `$${(totalCostCents / 100).toFixed(4)}, ${cdpTokens.toFixed(2)} CDP tokens`
    );

    return {
      usageId: usage._id,
      totalTokens,
      totalCostCents,
      cdpTokens
    };
  }

  /**
   * Get usage summary for a date range
   */
  async getSummary(startDate: Date, endDate: Date) {
    return getUsageSummary(startDate, endDate);
  }

  /**
   * Get usage breakdown by agent
   */
  async getByAgent(startDate: Date, endDate: Date) {
    return getUsageByAgent(startDate, endDate);
  }

  /**
   * Get daily usage for charts
   */
  async getDailyUsage(startDate: Date, endDate: Date) {
    return getDailyUsage(startDate, endDate);
  }

  /**
   * Get recent usage for debugging
   */
  async getRecent(limit: number = 50) {
    return getRecentUsage(limit);
  }

  /**
   * Get usage for a specific session
   */
  async getSessionUsage(sessionId: string): Promise<IAgentUsage[]> {
    return AgentUsage.find({ sessionId })
      .sort({ requestTimestamp: -1 })
      .lean();
  }

  /**
   * Get usage for a specific conversation
   */
  async getConversationUsage(conversationId: string): Promise<{
    records: IAgentUsage[];
    totals: {
      totalTokens: number;
      totalCostCents: number;
      totalCdpTokens: number;
    };
  }> {
    const records = await AgentUsage.find({ conversationId })
      .sort({ requestTimestamp: 1 })
      .lean();

    const totals = records.reduce(
      (acc, record) => ({
        totalTokens: acc.totalTokens + record.totalTokens,
        totalCostCents: acc.totalCostCents + record.totalCostCents,
        totalCdpTokens: acc.totalCdpTokens + record.cdpTokens
      }),
      { totalTokens: 0, totalCostCents: 0, totalCdpTokens: 0 }
    );

    return { records, totals };
  }

  /**
   * Get monthly cost breakdown for billing overview
   */
  async getMonthlyBreakdown(year: number, month: number): Promise<{
    byModel: Array<{ model: string; requests: number; tokens: number; costCents: number }>;
    byAgent: Array<{ agentId: string; requests: number; tokens: number; costCents: number }>;
    total: { requests: number; tokens: number; costCents: number; cdpTokens: number };
  }> {
    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0, 23, 59, 59);

    const [byModel, byAgent, totalAgg] = await Promise.all([
      AgentUsage.aggregate([
        { $match: { requestTimestamp: { $gte: startDate, $lte: endDate } } },
        {
          $group: {
            _id: '$aiModel',
            requests: { $sum: 1 },
            tokens: { $sum: '$totalTokens' },
            costCents: { $sum: '$totalCostCents' }
          }
        },
        { $project: { _id: 0, aiModel: '$_id', requests: 1, tokens: 1, costCents: 1 } },
        { $sort: { costCents: -1 } }
      ]),
      AgentUsage.aggregate([
        { $match: { requestTimestamp: { $gte: startDate, $lte: endDate } } },
        {
          $group: {
            _id: '$agentId',
            requests: { $sum: 1 },
            tokens: { $sum: '$totalTokens' },
            costCents: { $sum: '$totalCostCents' }
          }
        },
        { $project: { _id: 0, agentId: '$_id', requests: 1, tokens: 1, costCents: 1 } },
        { $sort: { costCents: -1 } }
      ]),
      AgentUsage.aggregate([
        { $match: { requestTimestamp: { $gte: startDate, $lte: endDate } } },
        {
          $group: {
            _id: null,
            requests: { $sum: 1 },
            tokens: { $sum: '$totalTokens' },
            costCents: { $sum: '$totalCostCents' },
            cdpTokens: { $sum: '$cdpTokens' }
          }
        }
      ])
    ]);

    const total = totalAgg[0] || { requests: 0, tokens: 0, costCents: 0, cdpTokens: 0 };
    delete total._id;

    return { byModel, byAgent, total };
  }

  /**
   * Get average response metrics
   */
  async getAverageMetrics(startDate: Date, endDate: Date): Promise<{
    avgInputTokens: number;
    avgOutputTokens: number;
    avgLatencyMs: number;
    avgCostCents: number;
  }> {
    const result = await AgentUsage.aggregate([
      { $match: { requestTimestamp: { $gte: startDate, $lte: endDate } } },
      {
        $group: {
          _id: null,
          avgInputTokens: { $avg: '$inputTokens' },
          avgOutputTokens: { $avg: '$outputTokens' },
          avgLatencyMs: { $avg: '$latencyMs' },
          avgCostCents: { $avg: '$totalCostCents' }
        }
      }
    ]);

    return result[0] || {
      avgInputTokens: 0,
      avgOutputTokens: 0,
      avgLatencyMs: 0,
      avgCostCents: 0
    };
  }

  /**
   * Get most used skills
   */
  async getMostUsedSkills(startDate: Date, endDate: Date, limit: number = 10): Promise<Array<{
    skill: string;
    count: number;
  }>> {
    return AgentUsage.aggregate([
      { $match: { requestTimestamp: { $gte: startDate, $lte: endDate } } },
      { $unwind: '$skillsUsed' },
      {
        $group: {
          _id: '$skillsUsed',
          count: { $sum: 1 }
        }
      },
      { $project: { _id: 0, skill: '$_id', count: 1 } },
      { $sort: { count: -1 } },
      { $limit: limit }
    ]);
  }

  /**
   * Get error rate by agent
   */
  async getErrorRates(startDate: Date, endDate: Date): Promise<Array<{
    agentId: string;
    totalRequests: number;
    errorCount: number;
    errorRate: number;
  }>> {
    return AgentUsage.aggregate([
      { $match: { requestTimestamp: { $gte: startDate, $lte: endDate } } },
      {
        $group: {
          _id: '$agentId',
          totalRequests: { $sum: 1 },
          errorCount: {
            $sum: { $cond: [{ $ne: ['$errorType', null] }, 1, 0] }
          }
        }
      },
      {
        $project: {
          _id: 0,
          agentId: '$_id',
          totalRequests: 1,
          errorCount: 1,
          errorRate: {
            $round: [{ $multiply: [{ $divide: ['$errorCount', '$totalRequests'] }, 100] }, 2]
          }
        }
      },
      { $sort: { errorRate: -1 } }
    ]);
  }
}

// Export singleton instance
export const usageTrackingService = new UsageTrackingService();
