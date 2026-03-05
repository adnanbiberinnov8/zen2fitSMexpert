/**
 * Usage Tracking Service - In-Memory Stub
 *
 * This is a stub implementation since agent usage data
 * does not have corresponding PostgreSQL tables.
 * All data is held in memory and will not persist across restarts.
 */

import { nanoid } from 'nanoid';
import { calculateCostCents, calculateCdpTokens, getModelId } from '../config/model-pricing';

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

interface StoredUsageRecord extends UsageRecord {
  id: string;
  aiModel: string;
  requestTimestamp: Date;
  totalTokens: number;
  inputCostCents: number;
  outputCostCents: number;
  totalCostCents: number;
  cdpTokens: number;
}

class UsageTrackingService {
  private records: StoredUsageRecord[] = [];

  /**
   * Record a usage event (in-memory)
   */
  async recordUsage(record: UsageRecord): Promise<UsageTrackerResult> {
    const { inputCostCents, outputCostCents, totalCostCents } = calculateCostCents(
      record.modelKey,
      record.inputTokens,
      record.outputTokens
    );

    const cdpTokens = calculateCdpTokens(totalCostCents);
    const totalTokens = record.inputTokens + record.outputTokens;
    const id = nanoid();

    const stored: StoredUsageRecord = {
      ...record,
      id,
      aiModel: getModelId(record.modelKey),
      requestTimestamp: new Date(),
      totalTokens,
      inputCostCents,
      outputCostCents,
      totalCostCents,
      cdpTokens,
    };

    this.records.push(stored);

    console.log(
      `[UsageTracking] ${record.agentId}: ${totalTokens} tokens, ` +
      `$${(totalCostCents / 100).toFixed(4)}, ${cdpTokens.toFixed(2)} CDP tokens`
    );

    return {
      usageId: id,
      totalTokens,
      totalCostCents,
      cdpTokens
    };
  }

  /**
   * Get usage summary for a date range
   */
  async getSummary(startDate: Date, endDate: Date) {
    const filtered = this.filterByDate(startDate, endDate);
    return {
      totalRequests: filtered.length,
      totalTokens: filtered.reduce((s, r) => s + r.totalTokens, 0),
      totalCostCents: filtered.reduce((s, r) => s + r.totalCostCents, 0),
      totalCdpTokens: filtered.reduce((s, r) => s + r.cdpTokens, 0),
    };
  }

  /**
   * Get usage breakdown by agent
   */
  async getByAgent(startDate: Date, endDate: Date) {
    const filtered = this.filterByDate(startDate, endDate);
    const map = new Map<string, { requests: number; tokens: number; costCents: number }>();
    for (const r of filtered) {
      const existing = map.get(r.agentId) || { requests: 0, tokens: 0, costCents: 0 };
      existing.requests++;
      existing.tokens += r.totalTokens;
      existing.costCents += r.totalCostCents;
      map.set(r.agentId, existing);
    }
    return Array.from(map.entries()).map(([agentId, data]) => ({ agentId, ...data }));
  }

  /**
   * Get daily usage for charts
   */
  async getDailyUsage(startDate: Date, endDate: Date) {
    const filtered = this.filterByDate(startDate, endDate);
    const map = new Map<string, { requests: number; tokens: number; costCents: number }>();
    for (const r of filtered) {
      const day = r.requestTimestamp.toISOString().split('T')[0];
      const existing = map.get(day) || { requests: 0, tokens: 0, costCents: 0 };
      existing.requests++;
      existing.tokens += r.totalTokens;
      existing.costCents += r.totalCostCents;
      map.set(day, existing);
    }
    return Array.from(map.entries())
      .map(([date, data]) => ({ date, ...data }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  /**
   * Get recent usage for debugging
   */
  async getRecent(limit: number = 50) {
    return this.records
      .slice()
      .sort((a, b) => b.requestTimestamp.getTime() - a.requestTimestamp.getTime())
      .slice(0, limit);
  }

  /**
   * Get usage for a specific session
   */
  async getSessionUsage(sessionId: string) {
    return this.records
      .filter(r => r.sessionId === sessionId)
      .sort((a, b) => b.requestTimestamp.getTime() - a.requestTimestamp.getTime());
  }

  /**
   * Get usage for a specific conversation
   */
  async getConversationUsage(conversationId: string) {
    const records = this.records
      .filter(r => r.conversationId === conversationId)
      .sort((a, b) => a.requestTimestamp.getTime() - b.requestTimestamp.getTime());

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
  async getMonthlyBreakdown(year: number, month: number) {
    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0, 23, 59, 59);
    const filtered = this.filterByDate(startDate, endDate);

    const byModelMap = new Map<string, { requests: number; tokens: number; costCents: number }>();
    const byAgentMap = new Map<string, { requests: number; tokens: number; costCents: number }>();
    let totalRequests = 0, totalTokens = 0, totalCostCents = 0, totalCdpTokens = 0;

    for (const r of filtered) {
      // By model
      const m = byModelMap.get(r.aiModel) || { requests: 0, tokens: 0, costCents: 0 };
      m.requests++; m.tokens += r.totalTokens; m.costCents += r.totalCostCents;
      byModelMap.set(r.aiModel, m);

      // By agent
      const a = byAgentMap.get(r.agentId) || { requests: 0, tokens: 0, costCents: 0 };
      a.requests++; a.tokens += r.totalTokens; a.costCents += r.totalCostCents;
      byAgentMap.set(r.agentId, a);

      totalRequests++; totalTokens += r.totalTokens;
      totalCostCents += r.totalCostCents; totalCdpTokens += r.cdpTokens;
    }

    return {
      byModel: Array.from(byModelMap.entries()).map(([model, d]) => ({ model, ...d })),
      byAgent: Array.from(byAgentMap.entries()).map(([agentId, d]) => ({ agentId, ...d })),
      total: { requests: totalRequests, tokens: totalTokens, costCents: totalCostCents, cdpTokens: totalCdpTokens },
    };
  }

  /**
   * Get average response metrics
   */
  async getAverageMetrics(startDate: Date, endDate: Date) {
    const filtered = this.filterByDate(startDate, endDate);
    if (filtered.length === 0) {
      return { avgInputTokens: 0, avgOutputTokens: 0, avgLatencyMs: 0, avgCostCents: 0 };
    }
    const n = filtered.length;
    return {
      avgInputTokens: filtered.reduce((s, r) => s + r.inputTokens, 0) / n,
      avgOutputTokens: filtered.reduce((s, r) => s + r.outputTokens, 0) / n,
      avgLatencyMs: filtered.reduce((s, r) => s + r.latencyMs, 0) / n,
      avgCostCents: filtered.reduce((s, r) => s + r.totalCostCents, 0) / n,
    };
  }

  /**
   * Get most used skills
   */
  async getMostUsedSkills(startDate: Date, endDate: Date, limit: number = 10) {
    const filtered = this.filterByDate(startDate, endDate);
    const map = new Map<string, number>();
    for (const r of filtered) {
      for (const skill of r.skillsUsed) {
        map.set(skill, (map.get(skill) || 0) + 1);
      }
    }
    return Array.from(map.entries())
      .map(([skill, count]) => ({ skill, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
  }

  /**
   * Get error rate by agent
   */
  async getErrorRates(startDate: Date, endDate: Date) {
    const filtered = this.filterByDate(startDate, endDate);
    const map = new Map<string, { totalRequests: number; errorCount: number }>();
    for (const r of filtered) {
      const existing = map.get(r.agentId) || { totalRequests: 0, errorCount: 0 };
      existing.totalRequests++;
      if (r.errorType) existing.errorCount++;
      map.set(r.agentId, existing);
    }
    return Array.from(map.entries()).map(([agentId, d]) => ({
      agentId,
      totalRequests: d.totalRequests,
      errorCount: d.errorCount,
      errorRate: d.totalRequests > 0 ? Math.round((d.errorCount / d.totalRequests) * 10000) / 100 : 0,
    }));
  }

  private filterByDate(startDate: Date, endDate: Date): StoredUsageRecord[] {
    return this.records.filter(
      r => r.requestTimestamp >= startDate && r.requestTimestamp <= endDate
    );
  }
}

// Export singleton instance
export const usageTrackingService = new UsageTrackingService();
