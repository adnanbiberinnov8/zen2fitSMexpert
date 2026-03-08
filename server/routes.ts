import type { Express } from "express";
import { createServer, type Server } from "http";
import { db } from "./db";
import { userRepository } from "./services/user-repository";
import { segmentationService } from "./services/segmentation-service";
import { registerSegmentFieldsRoutes } from "./routes/segment-fields";
import { createContactList, getContactLists, testConnection } from "./services/sendgrid";
import {
  usersTable,
  segmentsTable,
  campaignsTable,
  ordersTable,
  optOutsTable,
  unknownUsersTable,
  segmentHistoryTable,
  profileHistoryTable,
  systemJobsTable,
  systemSettingsTable,
  cartsTable,
} from "@shared/pg-schema";
import {
  eq,
  and,
  or,
  desc,
  asc,
  count,
  sql,
  inArray,
  ilike,
} from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import {
  insertSegmentSchema,
} from "@shared/schema";
import { GoogleSheetsEnrichmentService } from "./services/google-sheets-enrichment.js";
import { registerCampaignRoutes } from "./routes/campaigns.js";
import { validateAndFormatPhone } from "./services/phone-validator";
import { setupActiveCampaignExportRoutes } from "./routes/activecampaign-export";
import systemJobsRouter from "./routes/system-jobs";
import optoutsRouter from "./routes/optouts";
import pixelRouter from "./routes/pixel";
import csvExportRouter from "./routes/csv-export";
import workflowsRouter from "./routes/workflows";
import emailBuilderRouter from "./routes/email-builder";
import moduleStylesRouter from "./routes/module-styles";
import testEmailChunksRouter from "./routes/test-email-chunks";
import imageLibraryRouter from "./routes/image-library";
import featureAgentsRouter from "./routes/feature-agents";
import agentSettingsRouter from "./routes/agent-settings";
import agentConfigRouter from "./routes/agent-config";
import agentUsageRouter from "./routes/agent-usage";
import agentOrchestrationRouter from "./routes/agent-orchestration";
import agentTestRouter from "./routes/agent-test";
import agentSkillsRouter from "./routes/agent-skills";
import excelImportRouter from "./routes/excel-import";
import brandbookRouter from "./routes/brandbook";
import agentConfigsEditorRouter from "./routes/agent-configs-editor";
import humanModelsRouter from "./routes/human-models";
import aiImagesRouter from "./routes/ai-images";
import socialMediaRouter from "./routes/social-media";
import instagramRouter from "./routes/instagram";
import storageRouter from "./routes/storage";
import installRouter from "./routes/install";
import { userEmailInteractionService } from "./services/user-email-interaction-service";
import { emailBuilderService } from "./services/email-builder-service";
import { segmentHistoryService, Granularity } from "./services/segment-history-service";
import { generateCountdownImage } from "./services/countdown-timer-service";
import path from "path";
import fs from "fs";
import { setupAuth, registerAuthRoutes, isAuthenticated } from "./replit_integrations/auth";
import { registerObjectStorageRoutes } from "./replit_integrations/object_storage";

const API_KEY = process.env.CDP_API_KEY || process.env.API_KEY || "default_key";

// Helper function to parse date range strings
function getDateRange(range: string): { startDate: Date; endDate: Date } {
  const endDate = new Date();
  endDate.setUTCHours(23, 59, 59, 999);

  const startDate = new Date();
  startDate.setUTCHours(0, 0, 0, 0);

  const match = range.match(/^(\d+)(d|w|m|y)$/);
  if (match) {
    const value = parseInt(match[1]);
    const unit = match[2];

    switch (unit) {
      case 'd':
        startDate.setDate(startDate.getDate() - value);
        break;
      case 'w':
        startDate.setDate(startDate.getDate() - (value * 7));
        break;
      case 'm':
        startDate.setMonth(startDate.getMonth() - value);
        break;
      case 'y':
        startDate.setFullYear(startDate.getFullYear() - value);
        break;
    }
  } else {
    // Default to 30 days
    startDate.setDate(startDate.getDate() - 30);
  }

  return { startDate, endDate };
}

// Simple in-memory cache for dashboard stats
let statsCache: { data: any; timestamp: number } | null = null;
const STATS_CACHE_TTL = 30000; // 30 seconds cache

// Middleware to check API key for webhook endpoints
function requireApiKey(req: any, res: any, next: any) {
  const apiKey = req.headers['x-api-key'] || req.query.apiKey;
  if (apiKey !== API_KEY) {
    return res.status(401).json({ success: false, error: "Invalid API key" });
  }
  next();
}

export async function registerRoutes(app: Express): Promise<Server> {
  // Setup Replit Auth (BEFORE registering other routes)
  await setupAuth(app);
  registerAuthRoutes(app);
  console.log('Auth setup complete');

  // Setup Object Storage routes
  registerObjectStorageRoutes(app);
  console.log('Object Storage routes registered');

  // Countdown timer image generator (replaces Sendtric)
  app.get("/api/countdown", async (req, res) => {
    try {
      const { to, bg, fg, lc, boxBg, day, hour, min, sec, showDays } = req.query;

      if (!to) {
        return res.status(400).json({ error: 'Missing "to" parameter (Unix timestamp)' });
      }

      const endDate = new Date(parseInt(to as string) * 1000);

      const imageBuffer = generateCountdownImage({
        endDate,
        bgColor: bg ? `#${bg}` : undefined,
        numberColor: fg ? `#${fg}` : undefined,
        labelColor: lc ? `#${lc}` : undefined,
        boxBgColor: boxBg ? `#${boxBg}` : undefined,
        dayLabel: day as string || undefined,
        hourLabel: hour as string || undefined,
        minLabel: min as string || undefined,
        secLabel: sec as string || undefined,
        showDays: showDays !== '0'
      });

      res.set({
        'Content-Type': 'image/png',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0'
      });

      res.send(imageBuffer);
    } catch (error) {
      console.error('Error generating countdown image:', error);
      res.status(500).json({ error: 'Failed to generate countdown image' });
    }
  });

  // Dashboard stats endpoint (PostgreSQL via Drizzle)
  app.get("/api/dashboard/stats", async (req, res) => {
    try {
      // Check cache first
      const now = Date.now();
      if (statsCache && (now - statsCache.timestamp) < STATS_CACHE_TTL) {
        return res.json({ success: true, data: statsCache.data });
      }

      // Get user stats from repository
      const userStats = await userRepository.getUserStats();

      // Get segment count
      const segmentCountResult = await db
        .select({ c: count() })
        .from(segmentsTable)
        .where(eq(segmentsTable.isActive, true));
      const activeSegments = segmentCountResult[0]?.c ?? 0;

      // Get campaign count
      const campaignCountResult = await db
        .select({ c: count() })
        .from(campaignsTable);
      const totalCampaigns = campaignCountResult[0]?.c ?? 0;

      // Get order count and revenue
      const orderStatsResult = await db
        .select({
          c: count(),
          revenue: sql<number>`COALESCE(SUM(${ordersTable.totalPrice}), 0)`,
        })
        .from(ordersTable);
      const totalOrders = orderStatsResult[0]?.c ?? 0;
      const totalRevenue = orderStatsResult[0]?.revenue ?? 0;

      // Get consent counts
      const consentResult = await db
        .select({
          emailConsent: count(sql`CASE WHEN ${usersTable.consentEmail} = true THEN 1 END`),
          smsConsent: count(sql`CASE WHEN ${usersTable.consentSms} = true THEN 1 END`),
          withPhone: count(sql`CASE WHEN ${usersTable.phone} IS NOT NULL AND ${usersTable.phone} != '' THEN 1 END`),
        })
        .from(usersTable);

      const emailConsentCount = consentResult[0]?.emailConsent ?? 0;
      const smsConsentCount = consentResult[0]?.smsConsent ?? 0;
      const usersWithPhone = consentResult[0]?.withPhone ?? 0;

      const stats = {
        totalUsers: userStats.total,
        loyaltyUsers: userStats.loyalty,
        newsletterUsers: userStats.newsletter,
        totalEvents: 0,
        totalPurchases: totalOrders,
        totalRevenue,
        activeSegments,
        totalCampaigns,
        userGrowth: 0,
        purchaseGrowth: 0,
        revenueGrowth: 0,
        usersWithPhone,
        emailConsentCount,
        smsConsentCount,
        phoneCoverage: Math.round((usersWithPhone / Math.max(userStats.total, 1)) * 100),
        nameCoverage: 0,
      };

      // Cache the stats
      statsCache = { data: stats, timestamp: now };
      res.json({ success: true, data: stats });
    } catch (error) {
      console.error("Error fetching dashboard stats:", error);
      res.status(500).json({ success: false, error: "Failed to fetch dashboard stats" });
    }
  });

  // Dashboard activities endpoint
  app.get("/api/dashboard/activities", async (_req, res) => {
    try {
      // Return empty activities - can be enriched later with an activity log table
      res.json({ success: true, data: [] });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch activities" });
    }
  });

  // Dashboard top segments endpoint
  app.get("/api/dashboard/top-segments", async (_req, res) => {
    try {
      const segments = await db
        .select()
        .from(segmentsTable)
        .where(eq(segmentsTable.isActive, true))
        .orderBy(desc(segmentsTable.userCount))
        .limit(5);
      res.json({ success: true, data: segments });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch top segments" });
    }
  });

  // User endpoints (PostgreSQL via Drizzle)

  app.get("/api/users", async (req, res) => {
    try {
      const page = parseInt(req.query.page as string) || 0;
      const limit = parseInt(req.query.limit as string) || 10;
      const search = req.query.search as string || "";
      const sortBy = req.query.sortBy as string || "createdAt";
      const sortOrder = req.query.sortOrder as "asc" | "desc" || "desc";

      // Build params for userRepository
      const params: any = {
        limit,
        offset: page * limit,
        search: search || undefined,
        sortBy,
        sortOrder,
      };

      // Source filter
      if (req.query.source && req.query.source !== "all") {
        params.source = req.query.source as string;
      }

      // Country filter
      if (req.query.country && req.query.country !== "all") {
        params.country = req.query.country as string;
      }

      // Email consent filter
      if (req.query.emailConsent === "true") params.consentEmail = true;
      else if (req.query.emailConsent === "false") params.consentEmail = false;

      // SMS consent filter
      if (req.query.smsConsent === "true") params.consentSms = true;
      else if (req.query.smsConsent === "false") params.consentSms = false;

      // User type filter (mapped from source)
      if (req.query.userType && req.query.userType !== "all") {
        params.userType = req.query.userType as string;
      }

      const result = await userRepository.findUsers(params);

      res.json({
        success: true,
        data: result.users,
        pagination: {
          page,
          limit,
          total: result.total,
          totalPages: result.totalPages,
        }
      });
    } catch (error) {
      console.error("Error getting users:", error);
      res.status(500).json({
        success: false,
        error: "Failed to get users",
        details: error instanceof Error ? error.message : String(error)
      });
    }
  });

  app.get("/api/users/search", async (req, res) => {
    try {
      const query = req.query.query as string;
      if (!query) {
        return res.status(400).json({ success: false, error: "Search query required" });
      }

      const result = await userRepository.findUsers({ search: query, limit: 50 });
      res.json({ success: true, data: result.users });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to search users" });
    }
  });

  // Legacy flattened endpoint - redirect to unified endpoint
  app.get("/api/users/flattened", async (req, res) => {
    const skip = parseInt(req.query.skip as string) || 0;
    const limit = parseInt(req.query.limit as string) || 20;
    const page = Math.floor(skip / limit);

    const newQuery = new URLSearchParams();
    newQuery.set('page', page.toString());
    newQuery.set('limit', limit.toString());

    Object.entries(req.query).forEach(([key, value]) => {
      if (key !== 'skip' && value) {
        newQuery.set(key, value as string);
      }
    });

    res.redirect(302, `/api/users?${newQuery.toString()}`);
  });

  app.get("/api/users/:id", async (req, res) => {
    try {
      const user = await userRepository.findUserById(req.params.id);

      if (!user) {
        return res.status(404).json({ success: false, error: "User not found" });
      }
      res.json({ success: true, data: user });
    } catch (error) {
      console.error('Error in /api/users/:id route:', error);
      res.status(500).json({
        success: false,
        error: "Failed to fetch user",
        details: error instanceof Error ? error.message : String(error)
      });
    }
  });

  app.post("/api/users", async (req, res) => {
    try {
      const data = req.body;
      const user = await userRepository.createUser({
        id: nanoid(),
        email: data.email,
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone,
        userType: data.userType || 'unknown',
        status: data.status || 'active',
        country: data.country,
        city: data.city,
        language: data.language,
        source: data.source || 'manual',
        consentEmail: data.consentEmail ?? false,
        consentSms: data.consentSms ?? false,
        ...(data.customFields ? { customFields: data.customFields } : {}),
      });
      res.json({ success: true, data: user });
    } catch (error) {
      console.error("Error creating user:", error);
      res.status(500).json({ success: false, error: "Failed to create user" });
    }
  });

  app.put("/api/users/:id", async (req, res) => {
    try {
      const updates = req.body;
      const user = await userRepository.updateUser(req.params.id, updates);
      if (!user) {
        return res.status(404).json({ success: false, error: "User not found" });
      }
      res.json({ success: true, data: user });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to update user" });
    }
  });

  app.delete("/api/users/:id", async (req, res) => {
    try {
      const success = await userRepository.deleteUser(req.params.id);
      if (!success) {
        return res.status(404).json({ success: false, error: "User not found" });
      }
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to delete user" });
    }
  });

  // User profile history endpoint
  app.get("/api/users/:id/history", async (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || 100;
      const history = await db
        .select()
        .from(profileHistoryTable)
        .where(eq(profileHistoryTable.userId, req.params.id))
        .orderBy(desc(profileHistoryTable.timestamp))
        .limit(limit);
      res.json({ success: true, data: history });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch user history" });
    }
  });

  // User Email Interaction endpoints
  app.get("/api/users/:id/email-interactions", async (req, res) => {
    try {
      const userId = req.params.id;

      const user = await userRepository.findUserById(userId);
      if (!user) {
        return res.status(404).json({ success: false, error: "User not found" });
      }

      const email = user.email;
      if (!email) {
        return res.json({
          success: true,
          data: null,
          message: "User has no email address"
        });
      }

      const interaction = await userEmailInteractionService.getInteractionByEmail(email);
      res.json({ success: true, data: interaction });
    } catch (error) {
      console.error('Error fetching user email interactions:', error);
      res.status(500).json({
        success: false,
        error: "Failed to fetch email interactions",
        details: error instanceof Error ? error.message : String(error)
      });
    }
  });

  app.get("/api/email-interactions/stats", async (_req, res) => {
    try {
      const stats = await userEmailInteractionService.getInteractionStats();
      res.json({ success: true, data: stats });
    } catch (error) {
      console.error('Error fetching email interaction stats:', error);
      res.status(500).json({
        success: false,
        error: "Failed to fetch email interaction stats"
      });
    }
  });

  app.get("/api/email-interactions/top-engaged", async (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || 50;
      const users = await userEmailInteractionService.getTopEngagedUsers(limit);
      res.json({ success: true, data: users });
    } catch (error) {
      console.error('Error fetching top engaged users:', error);
      res.status(500).json({
        success: false,
        error: "Failed to fetch top engaged users"
      });
    }
  });

  app.get("/api/email-interactions/bounced", async (_req, res) => {
    try {
      const users = await userEmailInteractionService.getBouncedUsers();
      res.json({ success: true, data: users });
    } catch (error) {
      console.error('Error fetching bounced users:', error);
      res.status(500).json({
        success: false,
        error: "Failed to fetch bounced users"
      });
    }
  });

  app.get("/api/email-interactions/spam-reporters", async (_req, res) => {
    try {
      const users = await userEmailInteractionService.getSpamReporters();
      res.json({ success: true, data: users });
    } catch (error) {
      console.error('Error fetching spam reporters:', error);
      res.status(500).json({
        success: false,
        error: "Failed to fetch spam reporters"
      });
    }
  });

  app.get("/api/email-interactions/lookup", async (req, res) => {
    try {
      const email = req.query.email as string;
      if (!email) {
        return res.status(400).json({ success: false, error: "Email parameter required" });
      }

      const interaction = await userEmailInteractionService.getInteractionByEmail(email);
      res.json({ success: true, data: interaction });
    } catch (error) {
      console.error('Error looking up email interactions:', error);
      res.status(500).json({
        success: false,
        error: "Failed to lookup email interactions"
      });
    }
  });

  // Segment endpoints (PostgreSQL via Drizzle)
  app.get("/api/segments", async (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || 100;
      const skip = parseInt(req.query.skip as string) || 0;
      const segments = await db
        .select()
        .from(segmentsTable)
        .orderBy(desc(segmentsTable.createdAt))
        .limit(limit)
        .offset(skip);
      res.json({ success: true, data: segments });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch segments" });
    }
  });

  app.post("/api/segments", async (req, res) => {
    try {
      const segmentData = insertSegmentSchema.parse(req.body);

      const id = nanoid();
      const rules = segmentData.rules || [];

      // Calculate segment users
      console.log(`Calculating users for new segment with ${rules.length} rules`);
      const result = await segmentationService.calculateSegment(rules);

      const [segment] = await db
        .insert(segmentsTable)
        .values({
          id,
          name: segmentData.name,
          description: segmentData.description || null,
          rules: rules as any,
          userIds: result.userIds,
          userCount: result.userCount,
          isActive: true,
          folderId: (segmentData as any).folderId || null,
          lastCalculated: new Date(),
        })
        .returning();

      res.json({ success: true, data: segment });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, error: "Invalid segment data", details: error.errors });
      }
      console.error("Error creating segment:", error);
      res.status(500).json({ success: false, error: "Failed to create segment" });
    }
  });

  // Register segment fields BEFORE :id route to avoid param matching "fields"
  registerSegmentFieldsRoutes(app);

  app.get("/api/segments/:id", async (req, res) => {
    try {
      const [segment] = await db
        .select()
        .from(segmentsTable)
        .where(eq(segmentsTable.id, req.params.id))
        .limit(1);
      if (!segment) {
        return res.status(404).json({ success: false, error: "Segment not found" });
      }
      res.json({ success: true, data: segment });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch segment" });
    }
  });

  app.put("/api/segments/:id", async (req, res) => {
    try {
      const updates = req.body;

      // Build update object
      const updateData: any = { updatedAt: new Date() };
      if (updates.name !== undefined) updateData.name = updates.name;
      if (updates.description !== undefined) updateData.description = updates.description;
      if (updates.isActive !== undefined) updateData.isActive = updates.isActive;
      if (updates.folderId !== undefined) updateData.folderId = updates.folderId;
      if (updates.rules !== undefined) updateData.rules = updates.rules;

      // Recalculate if rules changed
      if (updates.rules) {
        console.log(`Recalculating segment ${req.params.id}`);
        const result = await segmentationService.calculateSegment(updates.rules);
        updateData.userIds = result.userIds;
        updateData.userCount = result.userCount;
        updateData.lastCalculated = new Date();
      }

      const [segment] = await db
        .update(segmentsTable)
        .set(updateData)
        .where(eq(segmentsTable.id, req.params.id))
        .returning();

      if (!segment) {
        return res.status(404).json({ success: false, error: "Segment not found" });
      }

      res.json({ success: true, data: segment });
    } catch (error) {
      console.error("Error updating segment:", error);
      res.status(500).json({ success: false, error: "Failed to update segment" });
    }
  });

  app.delete("/api/segments/:id", async (req, res) => {
    try {
      const [deleted] = await db
        .delete(segmentsTable)
        .where(eq(segmentsTable.id, req.params.id))
        .returning({ id: segmentsTable.id });

      if (!deleted) {
        return res.status(404).json({ success: false, error: "Segment not found" });
      }
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to delete segment" });
    }
  });

  // Segment History endpoints for Customers Dashboard
  app.get("/api/segments/history/overview", async (req, res) => {
    try {
      const range = (req.query.range as string) || '30d';
      const granularity = (req.query.granularity as Granularity) || 'daily';

      const { startDate, endDate } = getDateRange(range);

      const allSegmentsHistory = await segmentHistoryService.getAllSegmentsHistory(
        startDate,
        endDate,
        granularity
      );

      const totalUsersHistory = await segmentHistoryService.getTotalUsersHistory(
        startDate,
        endDate,
        granularity
      );

      res.json({
        success: true,
        data: {
          segments: allSegmentsHistory,
          totalUsers: totalUsersHistory,
          range,
          granularity
        }
      });
    } catch (error: any) {
      console.error('Error fetching segment history overview:', error);
      res.status(500).json({ success: false, error: error.message || "Failed to fetch segment history" });
    }
  });

  app.get("/api/segments/history/:segmentId", async (req, res) => {
    try {
      const { segmentId } = req.params;
      const range = (req.query.range as string) || '30d';
      const granularity = (req.query.granularity as Granularity) || 'daily';

      const { startDate, endDate } = getDateRange(range);

      const history = await segmentHistoryService.getHistory(
        segmentId,
        startDate,
        endDate,
        granularity
      );

      if (!history) {
        return res.status(404).json({ success: false, error: "Segment not found" });
      }

      res.json({ success: true, data: history });
    } catch (error: any) {
      console.error('Error fetching segment history:', error);
      res.status(500).json({ success: false, error: error.message || "Failed to fetch segment history" });
    }
  });

  app.post("/api/segments/history/snapshot", async (_req, res) => {
    try {
      const result = await segmentHistoryService.recordAllSegmentsSnapshot();
      res.json({
        success: true,
        data: {
          recorded: result.recorded,
          errors: result.errors,
          message: `Recorded snapshots for ${result.recorded} segments`
        }
      });
    } catch (error: any) {
      console.error('Error recording segment snapshots:', error);
      res.status(500).json({ success: false, error: error.message || "Failed to record snapshots" });
    }
  });

  // Segment preview endpoint
  app.post("/api/segments/preview", async (req, res) => {
    try {
      const { rules } = req.body;
      if (!rules || !Array.isArray(rules)) {
        return res.status(400).json({ success: false, error: "Rules array is required" });
      }

      console.log(`Previewing segment with ${rules.length} rules`);

      const result = await segmentationService.calculateSegment(rules);

      res.json({
        success: true,
        data: {
          users: result.preview || [],
          count: result.userCount,
          userIds: result.userIds.slice(0, 10),
          message: `Found ${result.userCount} users matching criteria`
        }
      });
    } catch (error) {
      console.error("Segment preview error:", error);
      res.status(500).json({
        success: false,
        error: "Failed to preview segment",
        details: error instanceof Error ? error.message : String(error)
      });
    }
  });

  // Recalculate single segment endpoint
  app.post("/api/segments/:id/recalculate", async (req, res) => {
    try {
      const { id } = req.params;
      console.log(`Recalculating segment ${id}`);

      const [segment] = await db
        .select()
        .from(segmentsTable)
        .where(eq(segmentsTable.id, id))
        .limit(1);

      if (!segment) {
        return res.status(404).json({ success: false, error: "Segment not found" });
      }

      const rules = (segment.rules as any[]) || [];
      if (rules.length === 0) {
        return res.status(400).json({ success: false, error: "Segment has no rules to calculate" });
      }

      const startTime = Date.now();
      const result = await segmentationService.calculateSegment(rules);
      const executionTime = Date.now() - startTime;

      await db
        .update(segmentsTable)
        .set({
          userIds: result.userIds,
          userCount: result.userCount,
          lastCalculated: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(segmentsTable.id, id));

      console.log(`Recalculated segment "${segment.name}" - ${result.userCount} users in ${executionTime}ms`);

      res.json({
        success: true,
        message: `Recalculated segment "${segment.name}"`,
        data: {
          segmentId: id,
          segmentName: segment.name,
          userCount: result.userCount,
          executionTime,
          lastCalculated: new Date()
        }
      });
    } catch (error) {
      console.error("Segment recalculation error:", error);
      res.status(500).json({
        success: false,
        error: "Failed to recalculate segment",
        details: error instanceof Error ? error.message : String(error)
      });
    }
  });

  // Recalculate all segments endpoint
  app.post("/api/segments/recalculate", async (_req, res) => {
    try {
      console.log("Recalculating all segments");

      const segments = await db
        .select()
        .from(segmentsTable)
        .where(eq(segmentsTable.isActive, true));

      let recalculated = 0;

      for (const segment of segments) {
        const rules = (segment.rules as any[]) || [];
        if (rules.length > 0) {
          const result = await segmentationService.calculateSegment(rules);
          await db
            .update(segmentsTable)
            .set({
              userIds: result.userIds,
              userCount: result.userCount,
              lastCalculated: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(segmentsTable.id, segment.id));
          recalculated++;
        }
      }

      res.json({
        success: true,
        message: `Recalculated ${recalculated} segments`,
        recalculatedCount: recalculated
      });
    } catch (error) {
      console.error("Segment recalculation error:", error);
      res.status(500).json({
        success: false,
        error: "Failed to recalculate segments",
        details: error instanceof Error ? error.message : String(error)
      });
    }
  });

  // Google Sheets contact enrichment with configurable URL
  app.post("/api/users/enrich-from-sheets", async (req, res) => {
    try {
      console.log("Starting Google Sheets contact enrichment...");

      const { sheetUrl, overrideExisting } = req.body || {};
      let csvUrl = "https://docs.google.com/spreadsheets/d/1AkepERIzbe9S_gjx4HHVo6QwpiCeqb9QTwxBzrlLYSo/export?format=csv&gid=2094426874";

      if (sheetUrl) {
        try {
          const url = new URL(sheetUrl);
          const pathParts = url.pathname.split('/');
          const spreadsheetId = pathParts[3];
          const gidMatch = url.hash.match(/gid=(\d+)/);
          const gid = gidMatch ? gidMatch[1] : '0';
          csvUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${gid}`;
          console.log(`Using custom sheet URL: ${csvUrl}`);
        } catch (urlError) {
          console.warn("Invalid sheet URL provided, using default:", urlError);
        }
      }

      const response = await fetch(csvUrl);

      if (!response.ok) {
        throw new Error(`Failed to fetch Google Sheets data: ${response.statusText}`);
      }

      const csvData = await response.text();

      const enrichmentService = new GoogleSheetsEnrichmentService();
      const result = await enrichmentService.enrichUsers(csvData, overrideExisting || false);

      console.log("Google Sheets enrichment completed successfully");
      res.json({ success: true, message: "Contact enrichment completed", data: result });
    } catch (error) {
      console.error("Error enriching contacts from Google Sheets:", error);
      res.status(500).json({
        success: false,
        message: "Failed to enrich contacts from Google Sheets",
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // SendGrid integration endpoints
  app.get("/api/sendgrid/status", async (_req, res) => {
    try {
      const result = await testConnection();
      res.json(result);
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to check SendGrid status" });
    }
  });

  app.get("/api/sendgrid/lists", async (_req, res) => {
    try {
      const result = await getContactLists();
      res.json(result);
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch SendGrid lists" });
    }
  });

  app.post("/api/sendgrid/create-list", async (req, res) => {
    try {
      const { name, segmentId } = req.body;
      if (!name) {
        return res.status(400).json({ success: false, error: "List name is required" });
      }

      let users: any[] = [];
      if (segmentId) {
        const [segment] = await db
          .select()
          .from(segmentsTable)
          .where(eq(segmentsTable.id, segmentId))
          .limit(1);

        if (!segment || !segment.userIds || (segment.userIds as string[]).length === 0) {
          return res.status(404).json({ success: false, error: "Segment not found or empty" });
        }

        const userIds = segment.userIds as string[];
        // Fetch users in batches
        const BATCH_SIZE = 500;
        for (let i = 0; i < userIds.length; i += BATCH_SIZE) {
          const batch = userIds.slice(i, i + BATCH_SIZE);
          const batchUsers = await db
            .select()
            .from(usersTable)
            .where(inArray(usersTable.id, batch));
          users.push(...batchUsers);
        }
      }

      const result = await createContactList({ name, users, segmentId });
      res.json(result);
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to create SendGrid list" });
    }
  });

  // Export endpoints
  app.get("/api/export/users", async (req, res) => {
    try {
      const format = req.query.format as string || 'json';
      const result = await userRepository.findUsers({ limit: 10000 });
      const users = result.users;

      if (format === 'csv') {
        const fields = ['id', 'email', 'firstName', 'lastName', 'phone'];
        const csvData = users.map(user =>
          fields.map(field => (user as any)[field] || '').join(',')
        );
        const csv = [fields.join(','), ...csvData].join('\n');

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename=users.csv');
        res.send(csv);
      } else {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', 'attachment; filename=users.json');
        res.json({ success: true, data: users });
      }
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to export users" });
    }
  });

  // Export users with filters support (POST endpoint for UserProfiles page)
  app.post("/api/users/export", async (req, res) => {
    try {
      const { search, filters } = req.body;

      const params: any = {
        limit: 50000,
        offset: 0,
        search: search || undefined,
        sortBy: 'email',
        sortOrder: 'asc' as const,
      };

      if (filters?.source && filters.source !== "all") {
        params.source = filters.source;
      }
      if (filters?.emailConsent !== null && filters?.emailConsent !== undefined) {
        params.consentEmail = filters.emailConsent;
      }
      if (filters?.smsConsent !== null && filters?.smsConsent !== undefined) {
        params.consentSms = filters.smsConsent;
      }
      if (filters?.country && filters.country !== "all") {
        params.country = filters.country;
      }

      const result = await userRepository.findUsers(params);
      const users = result.users;
      console.log(`Exporting ${users.length} users matching filters`);

      const csvHeaders = 'Email,First Name,Last Name,Phone,Country,Source,Email Consent,SMS Consent';

      const csvData = users.map(user => {
        const escape = (v: any) => `"${String(v || '').replace(/"/g, '""')}"`;

        return [
          escape(user.email),
          escape(user.firstName),
          escape(user.lastName),
          escape(user.phone),
          escape(user.country),
          escape(user.source || user.userType || 'unknown'),
          escape(user.consentEmail ? 'Yes' : 'No'),
          escape(user.consentSms ? 'Yes' : 'No'),
        ].join(',');
      });

      const csv = [csvHeaders, ...csvData].join('\n');

      const sourceLabel = filters?.source && filters.source !== 'all' ? `-${filters.source}` : '';
      const filename = `users-export${sourceLabel}-${new Date().toISOString().split('T')[0]}.csv`;

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=${filename}`);
      res.send(csv);

    } catch (error) {
      console.error("Error exporting users:", error);
      res.status(500).json({ success: false, error: "Failed to export users" });
    }
  });

  app.get("/api/export/segments/:id", async (req, res) => {
    try {
      const format = req.query.format as string || 'json';

      const [segment] = await db
        .select()
        .from(segmentsTable)
        .where(eq(segmentsTable.id, req.params.id))
        .limit(1);

      if (!segment) {
        return res.status(404).json({ success: false, error: "Segment not found" });
      }

      // Recalculate segment dynamically
      const rules = (segment.rules as any[]) || [];
      console.log(`Recalculating segment "${segment.name}" for export`);
      const segmentResult = await segmentationService.calculateSegment(rules);

      if (segmentResult.userIds.length === 0) {
        return res.status(404).json({ success: false, error: "No users found in segment" });
      }

      // Fetch all users in segment
      const userIds = segmentResult.userIds;
      const BATCH_SIZE = 500;
      let enrichedUsers: any[] = [];

      for (let i = 0; i < userIds.length; i += BATCH_SIZE) {
        const batch = userIds.slice(i, i + BATCH_SIZE);
        const batchUsers = await db
          .select()
          .from(usersTable)
          .where(inArray(usersTable.id, batch));
        enrichedUsers.push(...batchUsers);
      }

      console.log(`Exporting ${enrichedUsers.length} users`);

      if (format === 'csv') {
        const csvHeaders = 'Email,First Name,Last Name,Phone,Country,GDPR Consent,SMS Consent';

        const csvData = enrichedUsers.map(user => {
          const rawPhone = user.phone || '';
          const phoneValidation = validateAndFormatPhone(rawPhone, user.country);
          const phone = phoneValidation?.valid ? phoneValidation.formatted : '';

          const gdprConsent = user.consentEmail ? 'Yes' : 'No';
          const smsConsent = user.consentSms ? 'Yes' : 'No';

          const escapeCSV = (value: any) => {
            const str = String(value || '');
            if (str.includes(',') || str.includes('"') || str.includes('\n')) {
              return `"${str.replace(/"/g, '""')}"`;
            }
            return str;
          };

          return [
            escapeCSV(user.email),
            escapeCSV(user.firstName),
            escapeCSV(user.lastName),
            escapeCSV(phone),
            escapeCSV(user.country),
            escapeCSV(gdprConsent),
            escapeCSV(smsConsent),
          ].join(',');
        });

        const csv = [csvHeaders, ...csvData].join('\n');

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename=${segment.name.replace(/[^a-zA-Z0-9]/g, '_')}_export.csv`);
        res.send(csv);
      } else {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename=${segment.name.replace(/[^a-zA-Z0-9]/g, '_')}_export.json`);
        res.json({
          success: true,
          data: {
            segment: {
              id: segment.id,
              name: segment.name,
              description: segment.description,
              totalUsers: segmentResult.userCount,
              exportedUsers: enrichedUsers.length
            },
            users: enrichedUsers
          }
        });
      }
    } catch (error) {
      console.error('Error exporting segment:', error);
      res.status(500).json({ success: false, error: "Failed to export segment" });
    }
  });

  // Country stats endpoint
  app.get("/api/users/countries", async (_req, res) => {
    try {
      const result = await db
        .select({
          country: usersTable.country,
          c: count(),
        })
        .from(usersTable)
        .groupBy(usersTable.country)
        .orderBy(desc(count()));

      res.json({ success: true, data: result });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch country stats" });
    }
  });

  // segment fields routes registered earlier (before segments/:id)

  // Register campaign routes
  registerCampaignRoutes(app);

  // Register ActiveCampaign export routes
  setupActiveCampaignExportRoutes(app);

  // System jobs routes
  app.use('/api/jobs/system', systemJobsRouter);

  // Register opt-outs routes
  app.use('/api/optouts', optoutsRouter);

  // Register pixel/order tracking routes
  app.use('/api/pixel', pixelRouter);

  // Register CSV export routes
  app.use('/api/csv-export', csvExportRouter);

  // Register workflow routes
  app.use('/api/workflows', workflowsRouter);

  // Email Builder routes
  app.use('/api/email-builder', emailBuilderRouter);
  app.use('/api/module-styles', moduleStylesRouter);
  app.use('/api/image-library', imageLibraryRouter);

  // Test email chunks (saved test email groups)
  app.use('/api/test-email-chunks', testEmailChunksRouter);

  // Feature-specific AI agent routes
  app.use('/api/feature-agents', featureAgentsRouter);
  app.use('/api/agent-settings', agentSettingsRouter);

  // Agent orchestration system routes
  app.use('/api/agent-config', agentConfigRouter);
  app.use('/api/agent-skills', agentSkillsRouter);
  app.use('/api/agent-usage', agentUsageRouter);
  app.use('/api/agents', agentOrchestrationRouter);
  app.use('/api/agent-test', agentTestRouter);

  // Excel import routes
  app.use('/api/excel-import', excelImportRouter);

  // AI Studio + Brandbook + Agent Configs
  app.use('/api/brandbook', brandbookRouter);
  app.use('/api/agent-configs-editor', agentConfigsEditorRouter);
  app.use('/api/human-models', humanModelsRouter);
  app.use('/api/ai', aiImagesRouter);
  app.use('/api/social-media', socialMediaRouter);
  app.use('/api/instagram', instagramRouter);

  // Storage proxy (serves S3 files through CDP URL)
  app.use('/api/storage', storageRouter);

  // Install route (creates tables if none exist)
  app.use(installRouter);

  // Seed defaults on startup
  emailBuilderService.seedDefaultModules().catch(err =>
    console.error('Failed to seed default email modules:', err)
  );

  // Seed brandbook and agent configs
  import('./services/brandbook-service').then(m =>
    m.brandbookService.seedDefaultBrandbook().catch(err =>
      console.error('Failed to seed default brandbook:', err)
    )
  );
  import('./services/agent-config-service').then(m =>
    m.agentConfigService.seedDefaultConfigs().catch(err =>
      console.error('Failed to seed default agent configs:', err)
    )
  );

  // Dashboard analytics settings
  app.get('/api/dashboard/settings/analytics', isAuthenticated, async (req, res) => {
    try {
      const [row] = await db
        .select()
        .from(systemSettingsTable)
        .where(eq(systemSettingsTable.key, 'dashboard_analytics_segments'))
        .limit(1);
      const selectedSegments = (row?.value as string[]) ?? [];
      res.json({ success: true, data: { selectedSegments } });
    } catch (error) {
      console.error('Error fetching analytics settings:', error);
      res.status(500).json({ success: false, error: 'Failed to fetch analytics settings' });
    }
  });

  app.post('/api/dashboard/settings/analytics/segments', isAuthenticated, async (req, res) => {
    try {
      const { segmentIds } = req.body;
      await db
        .insert(systemSettingsTable)
        .values({ key: 'dashboard_analytics_segments', value: segmentIds, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: systemSettingsTable.key,
          set: { value: segmentIds, updatedAt: new Date() },
        });
      res.json({ success: true, data: { selectedSegments: segmentIds } });
    } catch (error) {
      console.error('Error saving analytics segments:', error);
      res.status(500).json({ success: false, error: 'Failed to save analytics segments' });
    }
  });

  // System settings API
  app.get('/api/settings/:key', isAuthenticated, async (req, res) => {
    try {
      const [row] = await db
        .select()
        .from(systemSettingsTable)
        .where(eq(systemSettingsTable.key, req.params.key))
        .limit(1);
      res.json({ key: req.params.key, value: row?.value ?? null });
    } catch (error) {
      console.error('Error fetching setting:', error);
      res.status(500).json({ error: 'Failed to fetch setting' });
    }
  });

  app.put('/api/settings/:key', isAuthenticated, async (req, res) => {
    try {
      const { value } = req.body;
      await db
        .insert(systemSettingsTable)
        .values({ key: req.params.key, value, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: systemSettingsTable.key,
          set: { value, updatedAt: new Date() },
        });
      res.json({ success: true, key: req.params.key, value });
    } catch (error) {
      console.error('Error saving setting:', error);
      res.status(500).json({ error: 'Failed to save setting' });
    }
  });

  // Disable pixel: delete all orders, carts, pixel_queue, unknown_users
  app.post('/api/settings/pixel/disable', isAuthenticated, async (req, res) => {
    try {
      await db.execute(sql`DELETE FROM orders`);
      await db.execute(sql`DELETE FROM carts`);
      await db.execute(sql`DELETE FROM pixel_queue`);
      await db.execute(sql`DELETE FROM unknown_users`);

      await db
        .insert(systemSettingsTable)
        .values({ key: 'pixel_enabled', value: false, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: systemSettingsTable.key,
          set: { value: false, updatedAt: new Date() },
        });

      console.log('Pixel disabled - cleared orders, carts, pixel_queue, unknown_users');
      res.json({ success: true, message: 'Pixel disabled and all tracking data removed' });
    } catch (error) {
      console.error('Error disabling pixel:', error);
      res.status(500).json({ error: 'Failed to disable pixel' });
    }
  });

  // Serve pixel.js script for e-commerce tracking
  app.get('/pixel.js', (_req, res) => {
    const pixelPath = path.resolve(process.cwd(), 'public', 'pixel.js');
    if (fs.existsSync(pixelPath)) {
      res.setHeader('Content-Type', 'application/javascript');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.sendFile(pixelPath);
    } else {
      res.status(404).send('// Pixel script not found');
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
