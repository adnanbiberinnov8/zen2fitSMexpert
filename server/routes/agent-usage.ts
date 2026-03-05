/**
 * Agent Usage API Routes
 *
 * Returns AI usage data from the in-memory tracking service
 * and fal.ai image/video generation costs from the database.
 *
 * Token formula: $1 = 4 tokens
 */

import { Router, Request, Response } from 'express';
import { usageTrackingService } from '../services/usage-tracking-service';
import { db } from '../db';
import { generatedImagesTable } from '@shared/pg-schema';
import { eq, and, gte, lte, count, sql } from 'drizzle-orm';

const router = Router();

// $1 = 4 tokens
const DOLLARS_TO_TOKENS = 4;

// fal.ai pricing per request (approximate)
const FAL_PRICING: Record<string, number> = {
  'fal-ai/nano-banana-2': 0.08,           // $0.08 per image
  'fal-ai/nano-banana-2/edit': 0.08,     // $0.08 per image edit
  'fal-ai/flux-pro/v1.1': 0.05,           // $0.05 per image
  'fal-ai/pulid/flux': 0.10,              // $0.10 per face-preserving image
  'fal-ai/leffa': 0.10,                   // $0.10 per virtual try-on
  'fal-ai/kling-video/v3/standard/text-to-video': 2.50,  // $2.50 per video
  'fal-ai/kling-video/v3/standard/image-to-video': 2.50, // $2.50 per video
};

function getFalCost(model: string): number {
  return FAL_PRICING[model] || 0.10; // default $0.10
}

function getPeriod(req: Request) {
  const days = Number(req.query.days) || 30;
  const endDate = new Date();
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  return { startDate, endDate, days };
}

// GET /api/agent-usage/summary — overall costs
router.get('/summary', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate } = getPeriod(req);

    // AI agent token usage
    const aiSummary = await usageTrackingService.getSummary(startDate, endDate);

    // fal.ai image/video generation costs
    const falImages = await db
      .select({
        count: count(),
        models: sql<string>`json_agg(DISTINCT ${generatedImagesTable.falModel})`,
      })
      .from(generatedImagesTable)
      .where(
        and(
          eq(generatedImagesTable.status, 'completed'),
          gte(generatedImagesTable.createdAt, startDate),
          lte(generatedImagesTable.createdAt, endDate)
        )
      );

    // Get per-model breakdown for fal.ai
    const falByModel = await db
      .select({
        model: generatedImagesTable.falModel,
        count: count(),
      })
      .from(generatedImagesTable)
      .where(
        and(
          eq(generatedImagesTable.status, 'completed'),
          gte(generatedImagesTable.createdAt, startDate),
          lte(generatedImagesTable.createdAt, endDate)
        )
      )
      .groupBy(generatedImagesTable.falModel);

    let falTotalCostDollars = 0;
    const falBreakdown = falByModel.map(row => {
      const model = row.model || 'unknown';
      const costPerUnit = getFalCost(model);
      const totalCost = row.count * costPerUnit;
      falTotalCostDollars += totalCost;
      return {
        model,
        count: row.count,
        costPerUnit,
        totalCostDollars: totalCost,
        tokens: totalCost * DOLLARS_TO_TOKENS,
      };
    });

    // AI agent costs in dollars
    const aiCostDollars = aiSummary.totalCostCents / 100;

    // Combined
    const totalCostDollars = aiCostDollars + falTotalCostDollars;
    const totalTokens = totalCostDollars * DOLLARS_TO_TOKENS;

    res.json({
      success: true,
      data: {
        // Token summary ($1 = 4 tokens)
        totalTokens: Math.round(totalTokens * 100) / 100,
        totalCostDollars: Math.round(totalCostDollars * 100) / 100,
        tokenRate: '$1 = 4 tokens',

        // AI agents breakdown
        ai: {
          requests: aiSummary.totalRequests,
          apiTokens: aiSummary.totalTokens, // Anthropic API tokens (not our token system)
          costDollars: Math.round(aiCostDollars * 100) / 100,
          tokens: Math.round(aiCostDollars * DOLLARS_TO_TOKENS * 100) / 100,
        },

        // fal.ai breakdown
        falAi: {
          totalImages: falImages[0]?.count || 0,
          costDollars: Math.round(falTotalCostDollars * 100) / 100,
          tokens: Math.round(falTotalCostDollars * DOLLARS_TO_TOKENS * 100) / 100,
          breakdown: falBreakdown,
        },

        period: { startDate, endDate },
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/agent-usage/by-agent
router.get('/by-agent', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate } = getPeriod(req);
    const data = await usageTrackingService.getByAgent(startDate, endDate);
    const withTokens = data.map(d => ({
      ...d,
      costDollars: d.costCents / 100,
      tokens: (d.costCents / 100) * DOLLARS_TO_TOKENS,
    }));
    res.json({ success: true, data: withTokens, period: { startDate, endDate } });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/agent-usage/daily
router.get('/daily', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate } = getPeriod(req);
    const data = await usageTrackingService.getDailyUsage(startDate, endDate);
    res.json({ success: true, data, period: { startDate, endDate } });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/agent-usage/recent
router.get('/recent', async (req: Request, res: Response) => {
  try {
    const limit = Number(req.query.limit) || 50;
    const data = await usageTrackingService.getRecent(limit);
    res.json({ success: true, data });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/agent-usage/monthly
router.get('/monthly', async (req: Request, res: Response) => {
  try {
    const now = new Date();
    const year = Number(req.query.year) || now.getFullYear();
    const month = Number(req.query.month) || (now.getMonth() + 1);
    const data = await usageTrackingService.getMonthlyBreakdown(year, month);
    res.json({
      success: true,
      data: {
        ...data,
        total: {
          ...data.total,
          costDollars: data.total.costCents / 100,
          tokens: (data.total.costCents / 100) * DOLLARS_TO_TOKENS,
        },
      },
      period: { year, month },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/agent-usage/averages
router.get('/averages', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate } = getPeriod(req);
    const data = await usageTrackingService.getAverageMetrics(startDate, endDate);
    res.json({ success: true, data, period: { startDate, endDate } });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/agent-usage/skills
router.get('/skills', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate } = getPeriod(req);
    const data = await usageTrackingService.getMostUsedSkills(startDate, endDate);
    res.json({ success: true, data, period: { startDate, endDate } });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /api/agent-usage/errors
router.get('/errors', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate } = getPeriod(req);
    const data = await usageTrackingService.getErrorRates(startDate, endDate);
    res.json({ success: true, data, period: { startDate, endDate } });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
