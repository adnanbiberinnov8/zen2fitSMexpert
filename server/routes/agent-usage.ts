/**
 * Agent Usage API Routes
 *
 * Endpoints for tracking and viewing AI agent usage:
 * - GET /api/agent-usage/summary - Get usage summary
 * - GET /api/agent-usage/by-agent - Get usage breakdown by agent
 * - GET /api/agent-usage/daily - Get daily usage for charts
 * - GET /api/agent-usage/recent - Get recent requests
 * - GET /api/agent-usage/monthly - Get monthly breakdown
 */

import { Router, Request, Response } from 'express';
import { usageTrackingService } from '../services/usage-tracking-service';
import { CDP_TOKEN_RATE_CENTS, formatCost } from '../config/model-pricing';
import mongoose from 'mongoose';

const router = Router();

// CDP Tokens per 1000 emails sent
const CDP_TOKENS_PER_1000_EMAILS = 5;

/**
 * Get email sending stats from campaigns and workflows
 */
async function getEmailStats(startDate: Date, endDate: Date) {
  try {
    const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', new mongoose.Schema({}, { strict: false }));
    const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));

    // Get campaign email stats
    const campaignStats = await Campaign.aggregate([
      {
        $match: {
          $or: [
            { started_at: { $gte: startDate, $lte: endDate } },
            { created_at: { $gte: startDate, $lte: endDate } }
          ]
        }
      },
      {
        $group: {
          _id: null,
          totalDelivered: { $sum: { $ifNull: ['$stats.delivered', 0] } },
          totalProcessed: { $sum: { $ifNull: ['$stats.processed', 0] } },
          campaignCount: { $sum: 1 }
        }
      }
    ]);

    // Get workflow email stats
    const workflowStats = await Workflow.aggregate([
      {
        $group: {
          _id: null,
          totalMessagesSent: { $sum: { $ifNull: ['$stats.totalMessagesSent', 0] } },
          workflowCount: { $sum: 1 }
        }
      }
    ]);

    const campaignEmails = campaignStats[0]?.totalDelivered || campaignStats[0]?.totalProcessed || 0;
    const workflowEmails = workflowStats[0]?.totalMessagesSent || 0;
    const totalEmailsSent = campaignEmails + workflowEmails;
    const emailCdpTokens = (totalEmailsSent / 1000) * CDP_TOKENS_PER_1000_EMAILS;

    return {
      totalEmailsSent,
      campaignEmails,
      workflowEmails,
      campaignCount: campaignStats[0]?.campaignCount || 0,
      workflowCount: workflowStats[0]?.workflowCount || 0,
      emailCdpTokens
    };
  } catch (error) {
    console.error('[AgentUsage] Error fetching email stats:', error);
    return {
      totalEmailsSent: 0,
      campaignEmails: 0,
      workflowEmails: 0,
      campaignCount: 0,
      workflowCount: 0,
      emailCdpTokens: 0
    };
  }
}

/**
 * Parse date range from query params
 */
function parseDateRange(query: any): { startDate: Date; endDate: Date } {
  const now = new Date();
  let startDate: Date;
  let endDate = new Date();

  const period = query.period || 'last30days';

  switch (period) {
    case 'today':
      startDate = new Date(now.setHours(0, 0, 0, 0));
      break;
    case 'last7days':
      startDate = new Date();
      startDate.setDate(startDate.getDate() - 7);
      break;
    case 'last30days':
      startDate = new Date();
      startDate.setDate(startDate.getDate() - 30);
      break;
    case 'last90days':
      startDate = new Date();
      startDate.setDate(startDate.getDate() - 90);
      break;
    case 'thisMonth':
      startDate = new Date(now.getFullYear(), now.getMonth(), 1);
      break;
    case 'lastMonth':
      startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      endDate = new Date(now.getFullYear(), now.getMonth(), 0);
      break;
    case 'custom':
      startDate = query.startDate ? new Date(query.startDate) : new Date();
      startDate.setDate(startDate.getDate() - 30);
      if (query.endDate) endDate = new Date(query.endDate);
      break;
    default:
      startDate = new Date();
      startDate.setDate(startDate.getDate() - 30);
  }

  return { startDate, endDate };
}

/**
 * Get usage summary
 * GET /api/agent-usage/summary
 */
router.get('/summary', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate } = parseDateRange(req.query);
    const [summary, emailStats] = await Promise.all([
      usageTrackingService.getSummary(startDate, endDate),
      getEmailStats(startDate, endDate)
    ]);

    // Combined CDP tokens (AI + emails)
    const totalCdpTokensCombined = summary.totalCdpTokens + emailStats.emailCdpTokens;

    res.json({
      success: true,
      data: {
        ...summary,
        totalCostFormatted: formatCost(summary.totalCostCents),
        avgLatencyFormatted: `${Math.round(summary.avgLatencyMs)}ms`,
        // Email stats
        emailStats: {
          totalEmailsSent: emailStats.totalEmailsSent,
          campaignEmails: emailStats.campaignEmails,
          workflowEmails: emailStats.workflowEmails,
          campaignCount: emailStats.campaignCount,
          workflowCount: emailStats.workflowCount,
          emailCdpTokens: emailStats.emailCdpTokens,
          rate: `${CDP_TOKENS_PER_1000_EMAILS} CDP tokens per 1,000 emails`
        },
        // Combined totals
        totalCdpTokensCombined,
        aiCdpTokens: summary.totalCdpTokens,
        period: {
          start: startDate,
          end: endDate
        }
      }
    });
  } catch (error: any) {
    console.error('[AgentUsage] Error fetching summary:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch usage summary'
    });
  }
});

/**
 * Get usage breakdown by agent
 * GET /api/agent-usage/by-agent
 */
router.get('/by-agent', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate } = parseDateRange(req.query);
    const byAgent = await usageTrackingService.getByAgent(startDate, endDate);

    // Add formatted costs
    const enriched = byAgent.map(agent => ({
      ...agent,
      totalCostFormatted: formatCost(agent.totalCostCents),
      avgLatencyFormatted: `${Math.round(agent.avgLatencyMs)}ms`
    }));

    res.json({
      success: true,
      data: enriched,
      period: {
        start: startDate,
        end: endDate
      }
    });
  } catch (error: any) {
    console.error('[AgentUsage] Error fetching by-agent breakdown:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch usage by agent'
    });
  }
});

/**
 * Get daily usage for charts
 * GET /api/agent-usage/daily
 */
router.get('/daily', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate } = parseDateRange(req.query);
    const daily = await usageTrackingService.getDailyUsage(startDate, endDate);

    // Add formatted costs
    const enriched = daily.map(day => ({
      ...day,
      totalCostFormatted: formatCost(day.totalCostCents)
    }));

    res.json({
      success: true,
      data: enriched,
      period: {
        start: startDate,
        end: endDate
      }
    });
  } catch (error: any) {
    console.error('[AgentUsage] Error fetching daily usage:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch daily usage'
    });
  }
});

/**
 * Get recent usage records
 * GET /api/agent-usage/recent
 */
router.get('/recent', async (req: Request, res: Response) => {
  try {
    const limit = parseInt(req.query.limit as string) || 50;
    const recent = await usageTrackingService.getRecent(limit);

    // Enrich with formatted values
    const enriched = recent.map(record => ({
      ...record,
      totalCostFormatted: formatCost(record.totalCostCents),
      latencyFormatted: `${record.latencyMs}ms`
    }));

    res.json({
      success: true,
      data: enriched
    });
  } catch (error: any) {
    console.error('[AgentUsage] Error fetching recent usage:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch recent usage'
    });
  }
});

/**
 * Get monthly breakdown
 * GET /api/agent-usage/monthly
 */
router.get('/monthly', async (req: Request, res: Response) => {
  try {
    const now = new Date();
    const year = parseInt(req.query.year as string) || now.getFullYear();
    const month = parseInt(req.query.month as string) || now.getMonth() + 1;

    const breakdown = await usageTrackingService.getMonthlyBreakdown(year, month);

    res.json({
      success: true,
      data: {
        ...breakdown,
        total: {
          ...breakdown.total,
          costFormatted: formatCost(breakdown.total.costCents)
        },
        byModel: breakdown.byModel.map(m => ({
          ...m,
          costFormatted: formatCost(m.costCents)
        })),
        byAgent: breakdown.byAgent.map(a => ({
          ...a,
          costFormatted: formatCost(a.costCents)
        }))
      },
      period: { year, month }
    });
  } catch (error: any) {
    console.error('[AgentUsage] Error fetching monthly breakdown:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch monthly breakdown'
    });
  }
});

/**
 * Get average metrics
 * GET /api/agent-usage/averages
 */
router.get('/averages', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate } = parseDateRange(req.query);
    const averages = await usageTrackingService.getAverageMetrics(startDate, endDate);

    res.json({
      success: true,
      data: {
        avgInputTokens: Math.round(averages.avgInputTokens),
        avgOutputTokens: Math.round(averages.avgOutputTokens),
        avgLatencyMs: Math.round(averages.avgLatencyMs),
        avgCostCents: Math.round(averages.avgCostCents * 100) / 100,
        avgCostFormatted: formatCost(Math.round(averages.avgCostCents))
      },
      period: {
        start: startDate,
        end: endDate
      }
    });
  } catch (error: any) {
    console.error('[AgentUsage] Error fetching averages:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch averages'
    });
  }
});

/**
 * Get most used skills
 * GET /api/agent-usage/skills
 */
router.get('/skills', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate } = parseDateRange(req.query);
    const limit = parseInt(req.query.limit as string) || 10;

    const skills = await usageTrackingService.getMostUsedSkills(startDate, endDate, limit);

    res.json({
      success: true,
      data: skills,
      period: {
        start: startDate,
        end: endDate
      }
    });
  } catch (error: any) {
    console.error('[AgentUsage] Error fetching skills:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch skill usage'
    });
  }
});

/**
 * Get error rates
 * GET /api/agent-usage/errors
 */
router.get('/errors', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate } = parseDateRange(req.query);
    const errors = await usageTrackingService.getErrorRates(startDate, endDate);

    res.json({
      success: true,
      data: errors,
      period: {
        start: startDate,
        end: endDate
      }
    });
  } catch (error: any) {
    console.error('[AgentUsage] Error fetching error rates:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to fetch error rates'
    });
  }
});

/**
 * Export usage data as CSV
 * GET /api/agent-usage/export
 */
router.get('/export', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate } = parseDateRange(req.query);
    const [summary, byAgent, daily] = await Promise.all([
      usageTrackingService.getSummary(startDate, endDate),
      usageTrackingService.getByAgent(startDate, endDate),
      usageTrackingService.getDailyUsage(startDate, endDate)
    ]);

    // Build CSV
    let csv = 'AI Agent Usage Report\n';
    csv += `Period: ${startDate.toISOString().split('T')[0]} to ${endDate.toISOString().split('T')[0]}\n\n`;

    csv += 'Summary\n';
    csv += `Total Requests,${summary.totalRequests}\n`;
    csv += `Total Tokens,${summary.totalTokens}\n`;
    csv += `Total Cost,$${(summary.totalCostCents / 100).toFixed(4)}\n`;
    csv += `Total CDP Tokens,${summary.totalCdpTokens.toFixed(2)}\n`;
    csv += `Avg Latency,${Math.round(summary.avgLatencyMs)}ms\n\n`;

    csv += 'By Agent\n';
    csv += 'Agent,Requests,Tokens,Cost,CDP Tokens,Avg Latency\n';
    for (const agent of byAgent) {
      csv += `${agent.agentId},${agent.requests},${agent.totalTokens},$${(agent.totalCostCents / 100).toFixed(4)},${agent.totalCdpTokens.toFixed(2)},${Math.round(agent.avgLatencyMs)}ms\n`;
    }

    csv += '\nDaily Usage\n';
    csv += 'Date,Requests,Tokens,Cost,CDP Tokens\n';
    for (const day of daily) {
      csv += `${day.date},${day.requests},${day.totalTokens},$${(day.totalCostCents / 100).toFixed(4)},${day.totalCdpTokens.toFixed(2)}\n`;
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=agent-usage-${startDate.toISOString().split('T')[0]}-${endDate.toISOString().split('T')[0]}.csv`);
    res.send(csv);
  } catch (error: any) {
    console.error('[AgentUsage] Error exporting usage:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to export usage data'
    });
  }
});

export default router;
