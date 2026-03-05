/**
 * Agent Usage API Routes (STUB)
 *
 * Stubbed - returns empty data.
 * Stubbed to return empty data until Drizzle tables are created.
 */

import { Router, Request, Response } from 'express';

const router = Router();

const emptyPeriod = () => {
  const endDate = new Date();
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - 30);
  return { start: startDate, end: endDate };
};

// GET /api/agent-usage/summary
router.get('/summary', (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      totalRequests: 0,
      totalTokens: 0,
      totalCostCents: 0,
      totalCdpTokens: 0,
      avgLatencyMs: 0,
      totalCostFormatted: '$0.00',
      avgLatencyFormatted: '0ms',
      emailStats: {
        totalEmailsSent: 0,
        campaignEmails: 0,
        workflowEmails: 0,
        campaignCount: 0,
        workflowCount: 0,
        emailCdpTokens: 0,
        rate: '5 CDP tokens per 1,000 emails'
      },
      totalCdpTokensCombined: 0,
      aiCdpTokens: 0,
      period: emptyPeriod()
    }
  });
});

// GET /api/agent-usage/by-agent
router.get('/by-agent', (_req: Request, res: Response) => {
  res.json({ success: true, data: [], period: emptyPeriod() });
});

// GET /api/agent-usage/daily
router.get('/daily', (_req: Request, res: Response) => {
  res.json({ success: true, data: [], period: emptyPeriod() });
});

// GET /api/agent-usage/recent
router.get('/recent', (_req: Request, res: Response) => {
  res.json({ success: true, data: [] });
});

// GET /api/agent-usage/monthly
router.get('/monthly', (_req: Request, res: Response) => {
  const now = new Date();
  res.json({
    success: true,
    data: {
      total: { requests: 0, tokens: 0, costCents: 0, costFormatted: '$0.00' },
      byModel: [],
      byAgent: []
    },
    period: { year: now.getFullYear(), month: now.getMonth() + 1 }
  });
});

// GET /api/agent-usage/averages
router.get('/averages', (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      avgInputTokens: 0,
      avgOutputTokens: 0,
      avgLatencyMs: 0,
      avgCostCents: 0,
      avgCostFormatted: '$0.00'
    },
    period: emptyPeriod()
  });
});

// GET /api/agent-usage/skills
router.get('/skills', (_req: Request, res: Response) => {
  res.json({ success: true, data: [], period: emptyPeriod() });
});

// GET /api/agent-usage/errors
router.get('/errors', (_req: Request, res: Response) => {
  res.json({ success: true, data: [], period: emptyPeriod() });
});

// GET /api/agent-usage/export
router.get('/export', (_req: Request, res: Response) => {
  const csv = 'AI Agent Usage Report\nNo data available (stub)\n';
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename=agent-usage-stub.csv');
  res.send(csv);
});

export default router;
