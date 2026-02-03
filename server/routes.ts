import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { segmentationService } from "./services/segmentation";
import { mongoSegmentationService } from "./services/mongo-segmentation-service";
import { registerSegmentFieldsRoutes } from "./routes/segment-fields";
import { createContactList, getContactLists, testConnection } from "./services/sendgrid";
import { seedDatabase } from "./seed-data";
import {
  insertUserSchema,
  insertEventSchema,
  insertPurchaseSchema,
  insertProductSchema,
  insertSegmentSchema,
} from "@shared/schema";
import { z } from "zod";
import { enhancedMongoUserService } from "./services/enhanced-mongo-user-service";
import { progressiveSyncService } from "./services/progressive-sync";
import { GoogleSheetsEnrichmentService } from "./services/google-sheets-enrichment.js";
import { MongoClient } from "mongodb";
import { registerCampaignRoutes } from "./routes/campaigns.js";
import newsletterUsersRouter from "./routes/newsletter-users";
import { connectToMongoDB, ensureMongoConnection, isMongoConnected } from "./services/mongodb";
import mongoose from 'mongoose';
import { enhancedUserAggregationService } from "./services/enhanced-user-aggregation-service";
import { unifiedBuilderService } from "./services/unified-builder-service";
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

// MongoDB-only approach - no PostgreSQL dependency

// Middleware to check API key for webhook endpoints
function requireApiKey(req: any, res: any, next: any) {
  const apiKey = req.headers['x-api-key'] || req.query.apiKey;
  if (apiKey !== API_KEY) {
    return res.status(401).json({ success: false, error: "Invalid API key" });
  }
  next();
}

export async function registerRoutes(app: Express): Promise<Server> {
  // CRITICAL: Connect to MongoDB BEFORE registering any routes
  // This ensures the connection is ready when route handlers execute
  await connectToMongoDB();
  console.log('✅ MongoDB connection established before route registration');
  
  // Setup Replit Auth (BEFORE registering other routes)
  await setupAuth(app);
  registerAuthRoutes(app);
  console.log('✅ Replit Auth setup complete');
  
  // Setup Object Storage routes
  registerObjectStorageRoutes(app);
  console.log('✅ Object Storage routes registered');
  
  // Middleware to ensure MongoDB is connected before processing API requests
  // This handles cold start scenarios in production
  app.use('/api', async (req, res, next) => {
    if (!isMongoConnected()) {
      try {
        console.log('⏳ Waiting for MongoDB connection on API request...');
        await ensureMongoConnection();
        console.log('✅ MongoDB connection restored');
      } catch (error) {
        console.error('❌ MongoDB connection failed:', error);
        return res.status(503).json({ 
          success: false, 
          error: 'Database temporarily unavailable. Please retry.' 
        });
      }
    }
    next();
  });
  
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
  
  // Dashboard stats endpoint (MongoDB primary)
  app.get("/api/dashboard/stats", async (req, res) => {
    try {
      // Check cache first
      const now = Date.now();
      if (statsCache && (now - statsCache.timestamp) < STATS_CACHE_TTL) {
        console.log('📊 Serving cached dashboard stats');
        return res.json({ success: true, data: statsCache.data });
      }

      console.log('📊 Fetching fresh dashboard stats');
      
      // First, ensure indexes exist for performance
      await enhancedUserAggregationService.createAllUsersIndexes();
      
      // Use optimized single aggregation query for all stats
      const optimizedStats = await enhancedUserAggregationService.getOptimizedDashboardStats();
      
      // If MongoDB has users, show MongoDB-based stats with enriched data
      if (optimizedStats.totalUsers > 0) {
        
        // Get additional stats from MongoDB for segments, events, etc.
        try {
          const mongoStats = await storage.getDashboardStats();
          const stats = {
            totalUsers: optimizedStats.totalUsers,
            loyaltyUsers: optimizedStats.sfUsers || optimizedStats.loyaltyUsers || 0,
            newsletterUsers: optimizedStats.newsletterUsers || 0,
            totalEvents: mongoStats.totalEvents || 0,
            totalPurchases: mongoStats.totalPurchases || 0,
            totalRevenue: mongoStats.totalRevenue || 0,
            activeSegments: mongoStats.activeSegments || 0,
            userGrowth: mongoStats.userGrowth || 0,
            purchaseGrowth: mongoStats.purchaseGrowth || 0,
            revenueGrowth: mongoStats.revenueGrowth || 0,
            // Use optimized stats
            usersWithPhone: optimizedStats.usersWithPhone,
            emailConsentCount: optimizedStats.emailConsentCount,
            smsConsentCount: optimizedStats.smsConsentCount,
            // Calculate percentages
            phoneCoverage: Math.round((optimizedStats.usersWithPhone / Math.max(optimizedStats.totalUsers, 1)) * 100),
            nameCoverage: 85 // Placeholder until we add name coverage to optimized stats
          };
          
          // Cache the stats
          statsCache = { data: stats, timestamp: now };
          res.json({ success: true, data: stats });
        } catch (mongoError) {
          // If MongoDB stats fail, return optimized stats only
          const stats = {
            totalUsers: optimizedStats.totalUsers,
            loyaltyUsers: optimizedStats.sfUsers || optimizedStats.loyaltyUsers || 0,
            newsletterUsers: optimizedStats.newsletterUsers || 0,
            totalEvents: 0,
            totalPurchases: 0,
            totalRevenue: 0,
            activeSegments: 0,
            userGrowth: 0,
            purchaseGrowth: 0,
            revenueGrowth: 0,
            usersWithPhone: optimizedStats.usersWithPhone,
            emailConsentCount: optimizedStats.emailConsentCount,
            smsConsentCount: optimizedStats.smsConsentCount,
            phoneCoverage: Math.round((optimizedStats.usersWithPhone / Math.max(optimizedStats.totalUsers, 1)) * 100),
            nameCoverage: 85
          };
          
          // Cache the stats for fallback case too
          statsCache = { data: stats, timestamp: now };
          res.json({ success: true, data: stats });
        }
      } else {
        // If no users found, return empty stats
        const stats = await storage.getDashboardStats();
        res.json({ success: true, data: stats });
      }
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch dashboard stats" });
    }
  });

  // Dashboard activities endpoint
  app.get("/api/dashboard/activities", async (req, res) => {
    try {
      const activities = await storage.getRecentActivities();
      res.json({ success: true, data: activities });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch activities" });
    }
  });

  // Dashboard top segments endpoint
  app.get("/api/dashboard/top-segments", async (req, res) => {
    try {
      const segments = await storage.getTopPerformingSegments();
      res.json({ success: true, data: segments });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch top segments" });
    }
  });

  // MongoDB-only approach - this endpoint is no longer needed
  app.delete("/api/users/clear", async (req, res) => {
    res.json({ 
      success: true, 
      message: "MongoDB-only approach - no clearing needed" 
    });
  });

  // MongoDB-only approach - sync not needed
  app.post("/api/users/sync", async (req, res) => {
    try {
      // With MongoDB-only approach, data is already in the primary database
      const totalUsers = await enhancedMongoUserService.getUserCount();
      
      res.json({ 
        success: true, 
        data: { synced: 0, skipped: totalUsers, errors: 0 },
        message: `MongoDB-only: ${totalUsers} users already available - no sync needed`
      });
    } catch (error) {
      console.error("Error in MongoDB user count:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to get user count from MongoDB",
        details: error instanceof Error ? error.message : String(error)
      });
    }
  });

  // Progressive sync endpoints
  app.post("/api/users/progressive-sync/start", async (req, res) => {
    try {
      const batchSize = parseInt(req.body.batchSize) || 10;
      const result = await progressiveSyncService.startProgressiveSync(batchSize);
      res.json(result);
    } catch (error) {
      console.error("Error starting progressive sync:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to start progressive sync",
        details: error instanceof Error ? error.message : String(error)
      });
    }
  });

  app.get("/api/users/progressive-sync/progress", async (req, res) => {
    try {
      const progress = progressiveSyncService.getProgress();
      res.json({ success: true, data: progress });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to get sync progress" });
    }
  });

  app.post("/api/users/progressive-sync/stop", async (req, res) => {
    try {
      await progressiveSyncService.stopSync();
      res.json({ success: true, message: "Progressive sync stopped" });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to stop sync" });
    }
  });

  // Get sync status (MongoDB-only)
  app.get("/api/users/sync-status", async (req, res) => {
    try {
      const userCount = await enhancedMongoUserService.getUserCount();
      
      res.json({
        success: true,
        data: {
          lastSyncTime: new Date().toISOString(),
          mongoCount: userCount,
          needsSync: false // No sync needed with MongoDB-only approach
        }
      });
    } catch (error) {
      console.error("Error getting sync status:", error);
      res.status(500).json({ success: false, error: "Failed to get sync status" });
    }
  });

  // User endpoints (MongoDB primary)

  app.get("/api/users", async (req, res) => {
    try {
      const page = parseInt(req.query.page as string) || 0;
      const limit = parseInt(req.query.limit as string) || 10;
      const search = req.query.search as string || "";
      const sortBy = req.query.sortBy as string || "createdAt";
      const sortOrder = req.query.sortOrder as "asc" | "desc" || "desc";
      
      // Build filter object from query parameters
      const filters: any = {};
      
      // Phone filter
      if (req.query.hasPhone === "true") filters.hasPhone = true;
      else if (req.query.hasPhone === "false") filters.hasPhone = false;
      
      // Name filter
      if (req.query.hasName === "true") filters.hasName = true;
      else if (req.query.hasName === "false") filters.hasName = false;
      
      // Email consent filter
      if (req.query.emailConsent === "true") filters.emailConsent = true;
      else if (req.query.emailConsent === "false") filters.emailConsent = false;
      
      // SMS consent filter
      if (req.query.smsConsent === "true") filters.smsConsent = true;
      else if (req.query.smsConsent === "false") filters.smsConsent = false;
      
      // Date range filter
      if (req.query.dateRange && req.query.dateRange !== "all") {
        filters.dateRange = req.query.dateRange as string;
      }
      
      // Source filter
      if (req.query.source && req.query.source !== "all") {
        filters.source = req.query.source as string;
      }
      
      // Country filter
      if (req.query.country && req.query.country !== "all") {
        filters.country = req.query.country as string;
      }
      
      // Interest filters
      if (req.query.hasInterests === "true") filters.hasInterests = true;
      if (req.query.interest && req.query.interest !== "all") {
        filters.interest = req.query.interest as string;
      }
      
      console.log(`📋 Unified Users API: page=${page}, limit=${limit}, search="${search}", filters:`, JSON.stringify(filters, null, 2));
      
      // Use unified aggregation service for filtering (includes SF users + newsletter users)
      const result = await enhancedUserAggregationService.getAggregatedUsers(
        page, 
        limit, 
        search, 
        filters as any,
        sortBy, 
        sortOrder
      );
      
      console.log(`✅ Unified Users API result: ${result.users.length} users, total: ${result.pagination.total}`);
      
      res.json({
        success: true,
        data: result.users,
        pagination: result.pagination
      });
    } catch (error) {
      console.error("Error getting users with filtering:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to get users with filtering",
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
      
      // Use MongoDB for search
      const users = await enhancedMongoUserService.searchUsers(query, 50);
      
      res.json({ success: true, data: users });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to search users" });
    }
  });

  // Legacy flattened endpoint - redirect to unified endpoint
  app.get("/api/users/flattened", async (req, res) => {
    // Convert skip-based pagination to page-based
    const skip = parseInt(req.query.skip as string) || 0;
    const limit = parseInt(req.query.limit as string) || 20;
    const page = Math.floor(skip / limit);
    
    // Build new query string for unified endpoint
    const newQuery = new URLSearchParams();
    newQuery.set('page', page.toString());
    newQuery.set('limit', limit.toString());
    
    // Copy other query parameters
    Object.entries(req.query).forEach(([key, value]) => {
      if (key !== 'skip' && value) {
        newQuery.set(key, value as string);
      }
    });
    
    console.log(`🔄 Redirecting flattened request to unified endpoint: /api/users?${newQuery.toString()}`);
    
    // Redirect to the unified endpoint
    res.redirect(302, `/api/users?${newQuery.toString()}`);
  });

  app.get("/api/users/:id", async (req, res) => {
    try {
      console.log('🔍 Fetching user by ID:', req.params.id);
      // Use unified user aggregation service to support both SF and newsletter users
      const user = await enhancedUserAggregationService.getUserById(req.params.id);
      
      if (!user) {
        console.log('❌ User not found:', req.params.id);
        return res.status(404).json({ success: false, error: "User not found" });
      }
      console.log('✅ User found successfully:', user._id);
      res.json({ success: true, data: user });
    } catch (error) {
      console.error('❌ Error in /api/users/:id route:', error);
      console.error('Stack trace:', error instanceof Error ? error.stack : 'No stack trace');
      res.status(500).json({ 
        success: false, 
        error: "Failed to fetch user", 
        details: error instanceof Error ? error.message : String(error) 
      });
    }
  });

  app.post("/api/users", async (req, res) => {
    try {
      const userData = insertUserSchema.parse(req.body);
      const user = await storage.createUser(userData);
      res.json({ success: true, data: user });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, error: "Invalid user data", details: error.errors });
      }
      res.status(500).json({ success: false, error: "Failed to create user" });
    }
  });

  app.put("/api/users/:id", async (req, res) => {
    try {
      const updates = req.body;
      const user = await storage.updateUser(req.params.id, updates);
      if (!user) {
        return res.status(404).json({ success: false, error: "User not found" });
      }
      res.json({ success: true, data: user });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to update user" });
    }
  });

  app.post("/api/users/create-aggregation", async (req, res) => {
    try {
      console.log('🔄 Starting aggregation script to create all_users collection');
      const result = await enhancedMongoUserService.createFlattenedUsersCollection();
      
      console.log('✅ Aggregation completed successfully:', result);
      res.json({ 
        success: true, 
        data: result,
        message: `Successfully created 'all_users' collection with ${result.processedUsers} users` 
      });
    } catch (error) {
      console.error('❌ Error creating aggregation:', error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to create aggregation", 
        details: error instanceof Error ? error.message : String(error) 
      });
    }
  });

  app.post("/api/users/recreate-aggregation", async (req, res) => {
    try {
      console.log('🔄 Starting aggregation recreation (drop and recreate)...');
      
      // Drop existing collection and recreate
      const result = await enhancedMongoUserService.createFlattenedUsersCollection();
      
      console.log(`✅ Aggregation recreation completed: ${result.processedUsers} users processed`);
      
      res.json({
        success: true,
        data: {
          processedUsers: result.processedUsers,
          message: "Aggregation recreated successfully"
        }
      });
    } catch (error) {
      console.error("Error recreating aggregation:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to recreate aggregation",
        details: error instanceof Error ? error.message : String(error)
      });
    }
  });

  app.get("/api/aggregation/stats", async (req, res) => {
    try {
      console.log('🔍 Fetching aggregation statistics');
      const stats = await enhancedMongoUserService.getAggregationStats();
      
      res.json({ 
        success: true, 
        data: stats
      });
    } catch (error) {
      console.error('❌ Error fetching aggregation stats:', error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to fetch aggregation stats", 
        details: error instanceof Error ? error.message : String(error) 
      });
    }
  });

  app.post("/api/aggregation/batch-process", async (req, res) => {
    try {
      const { batchSize, startFrom } = req.body;
      console.log(`🔄 Starting batch processing: ${batchSize} users from ${startFrom}`);
      
      const result = await enhancedMongoUserService.processBatch(batchSize, startFrom);
      
      console.log('✅ Batch processing completed:', result);
      res.json({ 
        success: true, 
        data: result
      });
    } catch (error) {
      console.error('❌ Error in batch processing:', error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to process batch", 
        details: error instanceof Error ? error.message : String(error) 
      });
    }
  });

  // User profile history endpoint
  app.get("/api/users/:id/history", async (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || 100;
      const history = await storage.getUserProfileHistory(req.params.id, limit);
      res.json({ success: true, data: history });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch user history" });
    }
  });

  // Event endpoints
  app.post("/api/events", requireApiKey, async (req, res) => {
    try {
      const eventData = insertEventSchema.parse(req.body);
      const event = await storage.createEvent(eventData);
      res.json({ success: true, data: event });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, error: "Invalid event data", details: error.errors });
      }
      res.status(500).json({ success: false, error: "Failed to create event" });
    }
  });

  app.get("/api/users/:id/events", async (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || 50;
      const events = await storage.getUserEvents(req.params.id, limit);
      res.json({ success: true, data: events });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch user events" });
    }
  });

  // Purchase endpoints
  app.post("/api/purchases", requireApiKey, async (req, res) => {
    try {
      const purchaseData = insertPurchaseSchema.parse(req.body);
      const purchase = await storage.createPurchase(purchaseData);
      res.json({ success: true, data: purchase });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, error: "Invalid purchase data", details: error.errors });
      }
      res.status(500).json({ success: false, error: "Failed to create purchase" });
    }
  });

  app.get("/api/users/:id/purchases", async (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || 50;
      const purchases = await storage.getUserPurchases(req.params.id, limit);
      res.json({ success: true, data: purchases });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch user purchases" });
    }
  });

  // User Email Interaction endpoints
  app.get("/api/users/:id/email-interactions", async (req, res) => {
    try {
      const userId = req.params.id;
      
      // First get the user to find their email
      const user = await enhancedUserAggregationService.getUserById(userId);
      if (!user) {
        return res.status(404).json({ success: false, error: "User not found" });
      }
      
      const email = user.email || user.Email;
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
  
  app.get("/api/email-interactions/stats", async (req, res) => {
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
  
  app.get("/api/email-interactions/bounced", async (req, res) => {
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
  
  app.get("/api/email-interactions/spam-reporters", async (req, res) => {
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

  // Product endpoints
  app.post("/api/products", requireApiKey, async (req, res) => {
    try {
      const productData = insertProductSchema.parse(req.body);
      const product = await storage.createProduct(productData);
      res.json({ success: true, data: product });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, error: "Invalid product data", details: error.errors });
      }
      res.status(500).json({ success: false, error: "Failed to create product" });
    }
  });

  app.get("/api/products", async (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || 100;
      const skip = parseInt(req.query.skip as string) || 0;
      const products = await storage.getAllProducts(limit, skip);
      res.json({ success: true, data: products });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch products" });
    }
  });

  // Financial data endpoint
  app.get("/api/users/:id/financial", async (req, res) => {
    try {
      const financial = await storage.getFinancial(req.params.id);
      res.json({ success: true, data: financial });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch financial data" });
    }
  });

  // Segment endpoints
  app.get("/api/segments", async (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || 100;
      const skip = parseInt(req.query.skip as string) || 0;
      const segments = await storage.getAllSegments(limit, skip);
      res.json({ success: true, data: segments });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch segments" });
    }
  });

  app.post("/api/segments", async (req, res) => {
    try {
      const segmentData = insertSegmentSchema.parse(req.body);
      const segment = await storage.createSegment(segmentData);
      
      // Calculate segment users using MongoDB with enriched data
      console.log(`🔍 Calculating users for new segment with ${segmentData.rules?.length || 0} rules`);
      const result = await mongoSegmentationService.calculateSegment(segmentData.rules || []);
      
      await storage.updateSegment(segment._id!, {
        userIds: result.userIds,
        userCount: result.userCount,
        lastCalculated: new Date()
      });
      
      // Fetch updated segment
      const updatedSegment = await storage.getSegment(segment._id!);
      res.json({ success: true, data: updatedSegment });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ success: false, error: "Invalid segment data", details: error.errors });
      }
      res.status(500).json({ success: false, error: "Failed to create segment" });
    }
  });

  app.get("/api/segments/:id", async (req, res) => {
    try {
      const segment = await storage.getSegment(req.params.id);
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
      const segment = await storage.updateSegment(req.params.id, updates);
      if (!segment) {
        return res.status(404).json({ success: false, error: "Segment not found" });
      }
      
      // Recalculate segment users if rules changed - now uses MongoDB
      if (updates.rules) {
        console.log(`♻️ Recalculating segment ${req.params.id} with enriched data`);
        const result = await mongoSegmentationService.calculateSegment(updates.rules);
        
        await storage.updateSegment(req.params.id, {
          userIds: result.userIds,
          userCount: result.userCount,
          lastCalculated: new Date()
        });
        
        const updatedSegment = await storage.getSegment(req.params.id);
        res.json({ success: true, data: updatedSegment });
      } else {
        res.json({ success: true, data: segment });
      }
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to update segment" });
    }
  });

  app.delete("/api/segments/:id", async (req, res) => {
    try {
      const success = await storage.deleteSegment(req.params.id);
      if (!success) {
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

  app.post("/api/segments/history/snapshot", async (req, res) => {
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

  // Dashboard settings endpoints
  const { DashboardSettings } = await import("./models/DashboardSettings");
  
  app.get("/api/dashboard/settings/analytics", async (req, res) => {
    try {
      const settings = await DashboardSettings.findOne({ key: "analytics" });
      res.json({ 
        success: true, 
        data: {
          selectedSegments: settings?.analyticsSelectedSegments || []
        }
      });
    } catch (error: any) {
      console.error('Error fetching dashboard settings:', error);
      res.status(500).json({ success: false, error: error.message || "Failed to fetch settings" });
    }
  });

  app.post("/api/dashboard/settings/analytics/segments", async (req, res) => {
    try {
      const { segmentIds } = req.body;
      if (!Array.isArray(segmentIds)) {
        return res.status(400).json({ success: false, error: "segmentIds must be an array" });
      }
      
      await DashboardSettings.findOneAndUpdate(
        { key: "analytics" },
        { 
          key: "analytics",
          analyticsSelectedSegments: segmentIds,
          updatedAt: new Date()
        },
        { upsert: true, new: true }
      );
      
      res.json({ success: true, data: { segmentIds } });
    } catch (error: any) {
      console.error('Error saving dashboard settings:', error);
      res.status(500).json({ success: false, error: error.message || "Failed to save settings" });
    }
  });

  // Segment preview endpoint - now uses MongoDB with enriched data
  app.post("/api/segments/preview", async (req, res) => {
    try {
      const { rules } = req.body;
      if (!rules || !Array.isArray(rules)) {
        return res.status(400).json({ success: false, error: "Rules array is required" });
      }
      
      console.log(`🔍 Previewing segment with ${rules.length} rules using enriched MongoDB data`);
      
      // Use MongoDB segmentation service with enriched profile data
      const result = await mongoSegmentationService.calculateSegment(rules);
      
      // Format response for frontend
      res.json({ 
        success: true, 
        data: {
          users: result.preview || [],
          count: result.userCount, // Use 'count' for consistency with frontend
          userIds: result.userIds.slice(0, 10), // Preview first 10 IDs
          message: `Found ${result.userCount} users matching criteria using enriched profile data`
        }
      });
    } catch (error) {
      console.error("Segment preview error:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to preview segment with enriched data",
        details: error instanceof Error ? error.message : String(error)
      });
    }
  });

  // Recalculate single segment endpoint
  app.post("/api/segments/:id/recalculate", async (req, res) => {
    try {
      const { id } = req.params;
      console.log(`🔄 Recalculating segment ${id} with enriched MongoDB data`);
      
      // Get segment via storage layer
      const segment = await storage.getSegment(id);
      
      if (!segment) {
        return res.status(404).json({ 
          success: false, 
          error: "Segment not found" 
        });
      }
      
      if (!segment.rules || segment.rules.length === 0) {
        return res.status(400).json({ 
          success: false, 
          error: "Segment has no rules to calculate" 
        });
      }
      
      const startTime = Date.now();
      const result = await mongoSegmentationService.calculateSegment(segment.rules);
      const executionTime = Date.now() - startTime;
      
      // Update via storage layer to ensure consistency
      const updatedSegment = await storage.updateSegment(id, {
        userIds: result.userIds,
        userCount: result.userCount,
        lastCalculated: new Date()
      });
      
      console.log(`✅ Recalculated segment "${segment.name}" - ${result.userCount} users in ${executionTime}ms`);
      
      res.json({ 
        success: true, 
        message: `Recalculated segment "${segment.name}"`,
        data: {
          segmentId: id,
          segmentName: segment.name,
          userCount: result.userCount,
          executionTime,
          lastCalculated: updatedSegment?.lastCalculated || new Date()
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

  // Recalculate all segments endpoint - now uses MongoDB with enriched data  
  app.post("/api/segments/recalculate", async (req, res) => {
    try {
      console.log("🔄 Recalculating all segments with enriched MongoDB data");
      
      const segments = await storage.getAllSegments();
      let recalculated = 0;
      
      for (const segment of segments) {
        if (segment.rules && segment.rules.length > 0) {
          const result = await mongoSegmentationService.calculateSegment(segment.rules);
          await storage.updateSegment(segment._id, {
            userIds: result.userIds,
            userCount: result.userCount,
            lastCalculated: new Date()
          });
          recalculated++;
        }
      }
      
      res.json({ 
        success: true, 
        message: `Recalculated ${recalculated} segments using enriched profile data`,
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
      console.log("🔍 Starting Google Sheets contact enrichment...");
      
      // Get sheet URL and override setting from request body or use defaults
      const { sheetUrl, overrideExisting } = req.body || {};
      let csvUrl = "https://docs.google.com/spreadsheets/d/1AkepERIzbe9S_gjx4HHVo6QwpiCeqb9QTwxBzrlLYSo/export?format=csv&gid=2094426874";
      
      // Convert Google Sheets URL to CSV export URL if provided
      if (sheetUrl) {
        try {
          const url = new URL(sheetUrl);
          const pathParts = url.pathname.split('/');
          const spreadsheetId = pathParts[3];
          const gidMatch = url.hash.match(/gid=(\d+)/);
          const gid = gidMatch ? gidMatch[1] : '0';
          csvUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${gid}`;
          console.log(`📊 Using custom sheet URL: ${csvUrl}`);
        } catch (urlError) {
          console.warn("Invalid sheet URL provided, using default:", urlError);
        }
      }
      
      // Fetch data from Google Sheets
      const response = await fetch(csvUrl);
      
      if (!response.ok) {
        throw new Error(`Failed to fetch Google Sheets data: ${response.statusText}`);
      }
      
      const csvData = await response.text();
      
      // Initialize enrichment service
      const enrichmentService = new GoogleSheetsEnrichmentService();
      
      // Perform enrichment with override setting
      const result = await enrichmentService.enrichUsers(csvData, overrideExisting || false);
      
      console.log("✅ Google Sheets enrichment completed successfully");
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
  app.get("/api/sendgrid/status", async (req, res) => {
    try {
      const result = await testConnection();
      res.json(result);
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to check SendGrid status" });
    }
  });

  app.get("/api/sendgrid/lists", async (req, res) => {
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
      
      let users = [];
      if (segmentId) {
        const segment = await storage.getSegment(segmentId);
        if (!segment || !segment.userIds) {
          return res.status(404).json({ success: false, error: "Segment not found or empty" });
        }
        
        // Fetch users in segment
        users = await Promise.all(
          segment.userIds.map((userId: string) => storage.getUser(userId))
        );
        users = users.filter(Boolean); // Remove undefined users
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
      const users = await storage.getAllUsers(10000); // Large limit for export
      
      if (format === 'csv') {
        const fields = ['_id', 'username', 'email', 'firstName', 'lastName', 'phone'];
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
      console.log(`📋 Exporting users with search="${search || ''}", filters:`, JSON.stringify(filters || {}, null, 2));
      
      // Build filter object for aggregation service
      const queryFilters: any = {};
      
      if (filters?.source && filters.source !== "all") {
        queryFilters.source = filters.source;
      }
      
      if (filters?.emailConsent !== null && filters?.emailConsent !== undefined) {
        queryFilters.emailConsent = filters.emailConsent;
      }
      
      if (filters?.smsConsent !== null && filters?.smsConsent !== undefined) {
        queryFilters.smsConsent = filters.smsConsent;
      }
      
      if (filters?.country && filters.country !== "all") {
        queryFilters.country = filters.country;
      }
      
      if (filters?.hasPhone !== null && filters?.hasPhone !== undefined) {
        queryFilters.hasPhone = filters.hasPhone;
      }
      
      if (filters?.hasName !== null && filters?.hasName !== undefined) {
        queryFilters.hasName = filters.hasName;
      }
      
      // Fetch users with filters (large limit for export)
      const result = await enhancedUserAggregationService.getAggregatedUsers(
        0, // page
        50000, // limit (max export)
        search || '',
        queryFilters,
        'email',
        'asc'
      );
      
      const users = result.users;
      console.log(`📊 Exporting ${users.length} users matching filters`);
      
      // Generate CSV
      const csvHeaders = 'Email,First Name,Last Name,Phone,Country,Source,Email Consent,SMS Consent,Interest';
      
      const csvData = users.map(user => {
        const profile = (user as any).profile || {};
        const metadata = (user as any).metadata || {};
        const customFields = metadata.customFields || {};
        const rawSFData = (user as any).rawSFData || {};
        const sitefinityProfile = rawSFData.sitefinityProfile || {};
        const profileData = sitefinityProfile.profileData || {};
        
        const email = user.email || '';
        const firstName = profile.firstName || user.firstName || '';
        const lastName = profile.lastName || user.lastName || '';
        const phone = (user as any).contact?.phone || user.phone || '';
        const country = customFields.country || sitefinityProfile.country || profileData.country || profile.country || '';
        const source = user._source || user.userType || 'unknown';
        const emailConsent = customFields.consent !== undefined ? customFields.consent : 
                            (sitefinityProfile.consent !== undefined ? sitefinityProfile.consent : 
                            (profileData.consent !== undefined ? profileData.consent : ''));
        const smsConsent = customFields.consent_sms !== undefined ? customFields.consent_sms :
                          (sitefinityProfile.consent_sms || profileData.consent_sms || '');
        const interests = customFields.Interests || sitefinityProfile.Interests || profileData.Interests || profile.Interests || '';
        
        // Escape CSV values
        const escape = (v: any) => `"${String(v || '').replace(/"/g, '""')}"`;
        
        return [
          escape(email),
          escape(firstName),
          escape(lastName),
          escape(phone),
          escape(country),
          escape(source),
          escape(emailConsent),
          escape(smsConsent),
          escape(interests)
        ].join(',');
      });
      
      const csv = [csvHeaders, ...csvData].join('\n');
      
      // Include source in filename if filtered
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
      const segment = await storage.getSegment(req.params.id);
      
      if (!segment) {
        return res.status(404).json({ success: false, error: "Segment not found" });
      }
      
      // Recalculate segment dynamically using MongoDB segmentation service
      console.log(`🔍 Recalculating segment "${segment.name}" for export`);
      const segmentResult = await mongoSegmentationService.calculateSegment(segment.rules || []);
      
      if (segmentResult.userIds.length === 0) {
        return res.status(404).json({ success: false, error: "No users found in segment" });
      }
      
      // Fetch all enriched users from MongoDB (no limit - export full segment)
      const exportLimit = segmentResult.userIds.length;
      
      // Get enriched user data using same method as ActiveCampaign export
      const users = await enhancedUserAggregationService.getAggregatedUsers(
        0, // page (first page)
        exportLimit, // limit (full segment)
        '', // searchTerm
        {
          userIds: segmentResult.userIds // Filter by segment user IDs (all)
        },
        'email', // sortBy
        'asc' // sortOrder
      );
      
      const enrichedUsers = users.users;
      console.log(`📊 Exporting ${enrichedUsers.length} users with enriched data`);
      
      if (format === 'csv') {
        // Include all fields sent to ActiveCampaign
        const csvHeaders = 'Email,First Name,Last Name,Phone,Language (Country),GDPR Consent,SMS Consent,Interest';
        
        const csvData = enrichedUsers.map(user => {
          // Extract data from enriched structure (metadata.customFields.* or rawSFData.sitefinityProfile.*)
          const profile = (user as any).profile || {};
          const metadata = (user as any).metadata || {};
          const customFields = metadata.customFields || {};
          const rawSFData = (user as any).rawSFData || {};
          const sitefinityProfile = rawSFData.sitefinityProfile || {};
          const profileData = sitefinityProfile.profileData || {};
          
          // Get data from either customFields (new structure) or sitefinityProfile (old structure)
          const country = customFields.country || sitefinityProfile.country || profileData.country;
          const consent = customFields.consent !== undefined ? customFields.consent : (sitefinityProfile.consent !== undefined ? sitefinityProfile.consent : profileData.consent);
          const consentSms = customFields.consent_sms !== undefined ? customFields.consent_sms : (sitefinityProfile.consent_sms || profileData.consent_sms);
          const interests = customFields.Interests || sitefinityProfile.Interests || profileData.Interests || profile.Interests;
          
          // Map Interest field (0 & 1 = both, 2 = women, 3 = men)
          let interestValue = '';
          if (interests === '0' || interests === 0 || interests === '1' || interests === 1) {
            interestValue = 'Both (Women & Men)';
          } else if (interests === '2' || interests === 2) {
            interestValue = 'Women';
          } else if (interests === '3' || interests === 3) {
            interestValue = 'Men';
          }
          
          // Extract fields
          const email = user.email || '';
          const firstName = profile.firstName || user.firstName || '';
          const lastName = profile.lastName || user.lastName || '';
          
          // Validate and format phone number (handle empty string fallback correctly)
          const userCountry = country || profile.country;
          const contactPhone = (user as any).contact?.phone;
          const userPhone = user.phone;
          const rawPhone = (contactPhone && contactPhone.trim()) ? contactPhone : (userPhone || '');
          const phoneValidation = validateAndFormatPhone(rawPhone, userCountry);
          const phone = phoneValidation?.valid ? phoneValidation.formatted : '';
          
          const language = (country || '').toLowerCase();
          
          // GDPR Consent - normalize to proper boolean check (handle string '0' vs '1')
          const gdprConsent = (consent === '1' || consent === 1 || consent === true) ? 'Yes' : 'No';
          
          // SMS Consent - check multiple sources with proper boolean normalization
          const smsConsent = (consentSms === '1' || consentSms === 1 || consentSms === true) ? 'Yes' : 'No';
          
          // Build CSV row
          const escapeCSV = (value: any) => {
            const str = String(value || '');
            if (str.includes(',') || str.includes('"') || str.includes('\n')) {
              return `"${str.replace(/"/g, '""')}"`;
            }
            return str;
          };
          
          return [
            escapeCSV(email),
            escapeCSV(firstName),
            escapeCSV(lastName),
            escapeCSV(phone),
            escapeCSV(language),
            escapeCSV(gdprConsent),
            escapeCSV(smsConsent),
            escapeCSV(interestValue)
          ].join(',');
        });
        
        const csv = [csvHeaders, ...csvData].join('\n');
        
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename=${segment.name.replace(/[^a-zA-Z0-9]/g, '_')}_export.csv`);
        res.send(csv);
      } else {
        // JSON export with full enriched data
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename=${segment.name.replace(/[^a-zA-Z0-9]/g, '_')}_export.json`);
        res.json({ 
          success: true, 
          data: {
            segment: {
              id: segment._id,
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

  // Optimized database sync routes
  // MongoDB-only approach - sync no longer needed
  app.post('/api/sync/sf-users', async (req, res) => {
    try {
      const userCount = await enhancedMongoUserService.getUserCount();
      
      res.json({ 
        success: true, 
        message: `MongoDB-only: ${userCount} users already available - no sync needed`,
        data: {
          synced: 0,
          skipped: userCount,
          errors: 0
        }
      });
    } catch (error) {
      console.error('Error getting MongoDB user count:', error);
      res.status(500).json({ 
        success: false, 
        error: `Failed to get user count: ${error instanceof Error ? error.message : 'Unknown error'}` 
      });
    }
  });

  // MongoDB-only approach - sync status not needed
  app.get('/api/sync/status', async (req, res) => {
    try {
      const userCount = await enhancedMongoUserService.getUserCount();
      
      res.json({
        success: true,
        data: {
          isRunning: false,
          lastSyncTime: new Date().toISOString(),
          mongoCount: userCount,
          needsSync: false
        }
      });
    } catch (error) {
      console.error('Error getting user count:', error);
      res.status(500).json({ success: false, error: 'Failed to get user count' });
    }
  });

  // Seed database endpoint (for testing)
  app.post("/api/seed", async (req, res) => {
    try {
      const result = await seedDatabase();
      res.json({ 
        success: true, 
        message: "Database seeded successfully", 
        data: result 
      });
    } catch (error) {
      console.error("Seed error:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to seed database",
        details: error instanceof Error ? error.message : "Unknown error"
      });
    }
  });

  // Register segment fields routes for rule engine
  registerSegmentFieldsRoutes(app);

  // Register campaign routes
  registerCampaignRoutes(app);

  // Register ActiveCampaign export routes
  setupActiveCampaignExportRoutes(app);
  
  // System jobs routes
  app.use('/api/jobs/system', systemJobsRouter);

  // Register newsletter users routes
  app.use('/api/newsletter-users', newsletterUsersRouter);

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

  // Seed default email modules on startup
  emailBuilderService.seedDefaultModules().catch(err => 
    console.error('Failed to seed default email modules:', err)
  );
  
  // Serve pixel.js script for e-commerce tracking
  app.get('/pixel.js', (req, res) => {
    const pixelPath = path.resolve(process.cwd(), 'public', 'pixel.js');
    if (fs.existsSync(pixelPath)) {
      res.setHeader('Content-Type', 'application/javascript');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.sendFile(pixelPath);
    } else {
      res.status(404).send('// Pixel script not found');
    }
  });

  // Debug collections endpoint
  app.get('/api/debug/collections', requireApiKey, async (req, res) => {
    try {
      console.log('🧪 Hitting debug/collections endpoint (main routes)');
      const result = await enhancedUserAggregationService.debugCollections();
      console.log('🧪 debug result keys:', Object.keys(result));
      console.log('🧪 collections found:', result.allCollections?.length || 'none');
      res.json({ success: true, data: result });
    } catch (error: any) {
      console.error('❌ Debug collections failed:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // Create enhanced unified all_users collection with complete profile data
  app.post('/api/aggregation/create-enhanced', requireApiKey, async (req, res) => {
    try {
      const { unifiedCollectionJobManager } = await import('./services/unified-collection-job');
      console.log('🚀 Starting enhanced 3-stage aggregation pipeline job...');
      const result = await unifiedCollectionJobManager.startEnhancedUnifiedCollectionJob();
      
      res.json({
        success: true,
        data: result,
        message: result.message
      });
    } catch (error: any) {
      console.error('❌ Enhanced aggregation job failed to start:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Failed to start enhanced unified collection job'
      });
    }
  });

  // Create unified all_users collection endpoint (background job - Legacy)
  app.post('/api/aggregation/create-unified', async (req, res) => {
    try {
      const { unifiedCollectionJobManager } = await import('./services/unified-collection-job');
      console.log('🔄 Starting unified all_users collection creation job...');
      const result = await unifiedCollectionJobManager.startUnifiedCollectionJob();
      
      res.json({
        success: true,
        data: result,
        message: result.message
      });
    } catch (error) {
      console.error('Error starting unified collection job:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to start unified collection job',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Get unified collection job status
  app.get('/api/aggregation/job-status/:jobId?', async (req, res) => {
    try {
      const { unifiedCollectionJobManager } = await import('./services/unified-collection-job');
      const { jobId } = req.params;
      
      if (jobId) {
        const job = unifiedCollectionJobManager.getJobStatus(jobId);
        if (!job) {
          return res.status(404).json({
            success: false,
            error: 'Job not found'
          });
        }
        res.json({
          success: true,
          data: job
        });
      } else {
        // Get current running job
        const currentJob = unifiedCollectionJobManager.getCurrentJob();
        res.json({
          success: true,
          data: currentJob
        });
      }
    } catch (error) {
      console.error('Error getting job status:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get job status',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Create indexes for manual_raw_contacts collection endpoint
  app.post('/api/aggregation/create-newsletter-indexes', async (req, res) => {
    try {
      console.log('🔄 Creating indexes for manual_raw_contacts collection...');
      const result = await enhancedUserAggregationService.createManualContactsIndexes();
      
      res.json({
        success: true,
        data: result,
        message: result.message
      });
    } catch (error) {
      console.error('Error creating newsletter indexes:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to create newsletter indexes',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Create indexes for activity fields (for segmentation performance)
  app.post('/api/aggregation/create-activity-indexes', async (req, res) => {
    try {
      console.log('🔄 Creating indexes for activity fields on all_users_v2...');
      const client = new MongoClient(process.env.MONGODB_URI!);
      await client.connect();
      const db = client.db('users');
      const collection = db.collection('all_users_v2');
      
      const indexResults: string[] = [];
      
      const activityIndexes = [
        'activity.totalPurchases',
        'activity.totalSpent',
        'activity.totalSpentEur',
        'activity.orders30Days',
        'activity.orders90Days',
        'activity.spent30Days',
        'activity.spent90Days',
        'activity.spent365Days',
        'activity.lastOrderDaysAgo',
        'activity.usedCoupon'
      ];
      
      for (const field of activityIndexes) {
        try {
          await collection.createIndex({ [field]: 1 });
          indexResults.push(`✓ ${field}`);
        } catch (e) {
          indexResults.push(`⚠ ${field} (may already exist)`);
        }
      }
      
      await client.close();
      
      res.json({
        success: true,
        message: 'Activity field indexes created',
        indexes: indexResults
      });
    } catch (error) {
      console.error('Error creating activity indexes:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to create activity indexes',
        details: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  });

  // Debug endpoint to check newsletter data structure
  app.get('/api/debug/newsletter-raw', async (req, res) => {
    try {
      const collection = mongoose.connection.db.collection('manual_raw_contacts');
      
      // Get a few sample records to understand the structure
      const samples = await collection.find({}).limit(5).toArray();
      
      // Get total count
      const total = await collection.countDocuments();
      
      // Analyze field structure
      const fieldAnalysis = {};
      samples.forEach(record => {
        Object.keys(record).forEach(key => {
          if (!fieldAnalysis[key]) {
            fieldAnalysis[key] = {
              type: typeof record[key],
              sampleValues: new Set()
            };
          }
          const value = record[key];
          if (value !== null && value !== undefined) {
            fieldAnalysis[key].sampleValues.add(String(value).substring(0, 100));
          }
        });
      });
      
      // Convert Sets to arrays for JSON serialization
      Object.keys(fieldAnalysis).forEach(key => {
        fieldAnalysis[key].sampleValues = Array.from(fieldAnalysis[key].sampleValues).slice(0, 5);
      });
      
      res.json({
        success: true,
        data: {
          totalRecords: total,
          sampleRecords: samples,
          fieldAnalysis
        }
      });
    } catch (error) {
      console.error('Error fetching debug newsletter data:', error);
      res.status(500).json({ success: false, error: 'Failed to fetch data' });
    }
  });

  // Debug endpoint to check SF collection structure
  app.post("/api/debug/sf-structure", async (req, res) => {
    try {
      const client = new MongoClient(process.env.MONGODB_URI!);
      await client.connect();
      const usersDB = client.db('users');
      
      // Check if SF collections exist
      const collections = await usersDB.listCollections().toArray();
      const sfCollections = collections.filter(c => c.name.includes('sf'));
      
      console.log('📊 Available SF collections:', sfCollections.map(c => c.name));
      
      // Get count and sample from main SF collection
      const sfCount = await usersDB.collection('airbyte_raw_sf_users').countDocuments();
      console.log(`📊 Total SF users: ${sfCount}`);
      
      const sample = await usersDB.collection('airbyte_raw_sf_users').findOne();
      console.log('📋 Sample SF user:', JSON.stringify(sample, null, 2));
      
      await client.close();
      
      res.json({ 
        success: true, 
        collections: sfCollections.map(c => c.name),
        sfCount,
        sample 
      });
    } catch (error) {
      console.error('Debug SF structure error:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // Debug endpoint to check form collection fields (actual form data with consent)
  app.get('/api/debug/form-fields', async (req, res) => {
    try {
      const client = new MongoClient(process.env.MONGODB_URI!);
      await client.connect();
      const usersDB = client.db('users');
      
      const formCollections = [
        'airbyte_raw_sf_fm_sf_subscribeshopstest',
        'airbyte_raw_sf_fm_sf_newnewslettersubscriptionsl',
        'airbyte_raw_sf_fm_sf_newslettersubscription',
        'airbyte_raw_sf_fm_sf_newslettersubscriptionbg',
        'airbyte_raw_sf_fm_sf_newslettersubscriptionro'
      ];
      
      const results: any[] = [];
      
      for (const colName of formCollections) {
        const sample = await usersDB.collection(colName).findOne({});
        const count = await usersDB.collection(colName).countDocuments();
        const fields = sample?._airbyte_data ? Object.keys(sample._airbyte_data) : [];
        results.push({
          collection: colName,
          count,
          fields,
          sampleData: sample?._airbyte_data
        });
      }
      
      await client.close();
      
      res.json({ 
        success: true, 
        formCollections: results
      });
    } catch (error: any) {
      console.error('Debug form fields error:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // Debug endpoint to check what newsletter users look like in database
  app.get('/api/debug/newsletter-user', async (req, res) => {
    try {
      const client = new MongoClient(process.env.MONGODB_URI!);
      await client.connect();
      const usersDB = client.db('users');
      
      // Get a sample newsletter user
      const sample = await usersDB.collection('all_users_newsletter').findOne({});
      const count = await usersDB.collection('all_users_newsletter').countDocuments();
      
      // Check how many have these fields with actual values (not null)
      const withConsentsTrue = await usersDB.collection('all_users_newsletter').countDocuments({
        'consents.consent_email': true
      });
      const withConsentsFalse = await usersDB.collection('all_users_newsletter').countDocuments({
        'consents.consent_email': false
      });
      const withPreferencesNotNull = await usersDB.collection('all_users_newsletter').countDocuments({
        'preferences.interests': { $ne: null, $exists: true }
      });
      const withPreferencesNull = await usersDB.collection('all_users_newsletter').countDocuments({
        'preferences.interests': null
      });
      const withAddress = await usersDB.collection('all_users_newsletter').countDocuments({
        'address.country': { $exists: true, $ne: null }
      });
      
      await client.close();
      
      res.json({ 
        success: true, 
        collection: 'all_users_newsletter',
        totalCount: count,
        consentsTrue: withConsentsTrue,
        consentsFalse: withConsentsFalse,
        preferencesNotNull: withPreferencesNotNull,
        preferencesNull: withPreferencesNull,
        withAddressCount: withAddress,
        sampleUser: sample
      });
    } catch (error: any) {
      console.error('Debug newsletter user error:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  });
  
  // Debug endpoint to check raw form data fields for consent/interests
  app.get('/api/debug/form-fields-sample', async (req, res) => {
    try {
      const client = new MongoClient(process.env.MONGODB_URI!);
      await client.connect();
      const usersDB = client.db('users');
      
      const formCollections = [
        'airbyte_raw_sf_fm_sf_newnewslettersubscriptionsl',
        'airbyte_raw_sf_fm_sf_newslettersubscription',
        'airbyte_raw_sf_fm_sf_newslettersubscriptionnoecomshopssl',
        'airbyte_raw_sf_fm_sf_newslettersubscriptionshopssl',
        'airbyte_raw_sf_fm_sf_subscribeshopstest',
        'airbyte_raw_sf_fm_sf_newslettersubscriptionbg',
        'airbyte_raw_sf_fm_sf_newslettersubscriptionro'
      ];
      
      // Form field mappings (same as in sitefinity-newsletter-service.ts)
      const FORM_FIELD_MAPPINGS: Record<string, { consentField: string; interestsField: string }> = {
        'airbyte_raw_sf_fm_sf_newnewslettersubscriptionsl': {
          consentField: 'checkboxes_field_controller_2',
          interestsField: 'checkboxes_field_controller'
        },
        'airbyte_raw_sf_fm_sf_newslettersubscription': {
          consentField: 'chckboxes_field_controller_2_0',
          interestsField: 'checkboxes_field_controller'
        },
        'airbyte_raw_sf_fm_sf_newslettersubscriptionnoecomshopssl': {
          consentField: 'chckboxes_field_controller_2_0',
          interestsField: 'checkboxes_field_controller'
        },
        'airbyte_raw_sf_fm_sf_newslettersubscriptionshopssl': {
          consentField: 'chckboxes_field_controller_2_0',
          interestsField: 'checkboxes_field_controller'
        },
        'airbyte_raw_sf_fm_sf_subscribeshopstest': {
          consentField: 'chckboxes_field_controller_2_0',
          interestsField: 'checkboxes_field_controller'
        },
        'airbyte_raw_sf_fm_sf_newslettersubscriptionbg': {
          consentField: 'chckboxes_field_controller_2_0',
          interestsField: 'checkboxes_field_controller'
        },
        'airbyte_raw_sf_fm_sf_newslettersubscriptionro': {
          consentField: 'chckboxes_field_controller_2_0',
          interestsField: 'checkboxes_field_controller'
        }
      };
      
      const results: any = {};
      
      for (const col of formCollections) {
        try {
          const sample = await usersDB.collection(col).findOne({});
          if (sample?._airbyte_data) {
            const data = sample._airbyte_data;
            const mapping = FORM_FIELD_MAPPINGS[col] || { consentField: 'checkboxes_field_controller', interestsField: 'checkboxes_field_controller_0' };
            
            // Find all checkbox fields
            const checkboxFields: Record<string, any> = {};
            for (const [key, value] of Object.entries(data)) {
              if (key.includes('checkbox') || key.includes('chckbox')) {
                checkboxFields[key] = value;
              }
            }
            
            // Show what the mapping would extract
            const extractedConsent = data[mapping.consentField];
            const extractedInterests = data[mapping.interestsField];
            
            results[col] = {
              allFields: Object.keys(data),
              checkboxFields,
              email: data.email_text_field_controller_0,
              mapping: mapping,
              extractedConsent: extractedConsent,
              extractedConsentType: typeof extractedConsent,
              extractedInterests: extractedInterests,
              extractedInterestsType: typeof extractedInterests,
              wouldConsentBeTrue: extractedConsent === 1 || extractedConsent === '1' || extractedConsent === true
            };
          }
        } catch (e) {
          results[col] = { error: 'Collection not found' };
        }
      }
      
      await client.close();
      
      res.json({ success: true, formData: results });
    } catch (error: any) {
      console.error('Debug form fields error:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // Debug endpoint to check form_entry collection (for language/country data)
  app.get('/api/debug/form-entry', async (req, res) => {
    try {
      const client = new MongoClient(process.env.MONGODB_URI!);
      await client.connect();
      const usersDB = client.db('users');
      
      // Get sample from form_entry collection
      const sample = await usersDB.collection('airbyte_raw_sf_form_entry').findOne({});
      const count = await usersDB.collection('airbyte_raw_sf_form_entry').countDocuments();
      const fields = sample?._airbyte_data ? Object.keys(sample._airbyte_data) : [];
      
      // Check how many have lnguage field
      const withLanguage = await usersDB.collection('airbyte_raw_sf_form_entry').countDocuments({
        '_airbyte_data.lnguage': { $exists: true, $ne: null, $ne: '' }
      });
      
      await client.close();
      
      res.json({ 
        success: true, 
        collection: 'airbyte_raw_sf_form_entry',
        totalCount: count,
        withLanguageCount: withLanguage,
        fields,
        sampleData: sample?._airbyte_data
      });
    } catch (error: any) {
      console.error('Debug form entry error:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
