import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { segmentationService } from "./services/segmentation";
import { postgresSegmentationService } from "./services/postgres-segmentation";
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
import { PostgresUserService } from "./services/postgres-user-service";
import { progressiveSyncService } from "./services/progressive-sync";
import { GoogleSheetsEnrichmentService } from "./services/google-sheets-enrichment.js";

const API_KEY = process.env.CDP_API_KEY || process.env.API_KEY || "default_key";

// Initialize PostgreSQL user service
const postgresUserService = new PostgresUserService();

// Middleware to check API key for webhook endpoints
function requireApiKey(req: any, res: any, next: any) {
  const apiKey = req.headers['x-api-key'] || req.query.apiKey;
  if (apiKey !== API_KEY) {
    return res.status(401).json({ success: false, error: "Invalid API key" });
  }
  next();
}

export async function registerRoutes(app: Express): Promise<Server> {
  // Dashboard stats endpoint (PostgreSQL primary)
  app.get("/api/dashboard/stats", async (req, res) => {
    try {
      // Use PostgreSQL count for stats
      const totalUsers = await postgresUserService.getUserCount();
      
      // If PostgreSQL has users, show PostgreSQL-based stats with enriched data
      if (totalUsers > 0) {
        // Get enriched phone/name coverage from PostgreSQL
        const coverageStats = await postgresUserService.getDataCoverageStats();
        
        // Get additional stats from MongoDB for segments, events, etc.
        try {
          const mongoStats = await storage.getDashboardStats();
          const stats = {
            totalUsers, // PostgreSQL count
            totalEvents: mongoStats.totalEvents || 0,
            totalPurchases: mongoStats.totalPurchases || 0,
            totalRevenue: mongoStats.totalRevenue || 0,
            activeSegments: mongoStats.activeSegments || 0,
            userGrowth: mongoStats.userGrowth || 0,
            purchaseGrowth: mongoStats.purchaseGrowth || 0,
            revenueGrowth: mongoStats.revenueGrowth || 0,
            // Add enriched coverage stats
            phoneCoverage: coverageStats.phoneCoverage,
            nameCoverage: coverageStats.nameCoverage,
            usersWithPhone: coverageStats.usersWithPhone,
            usersWithName: coverageStats.usersWithName
          };
          res.json({ success: true, data: stats });
        } catch (mongoError) {
          // If MongoDB fails, return basic PostgreSQL stats with enriched coverage
          const stats = {
            totalUsers,
            totalEvents: 0,
            totalPurchases: 0,
            totalRevenue: 0,
            activeSegments: 0,
            userGrowth: 0,
            purchaseGrowth: 0,
            revenueGrowth: 0,
            // Add enriched coverage stats
            phoneCoverage: coverageStats.phoneCoverage,
            nameCoverage: coverageStats.nameCoverage,
            usersWithPhone: coverageStats.usersWithPhone,
            usersWithName: coverageStats.usersWithName
          };
          res.json({ success: true, data: stats });
        }
      } else {
        // If PostgreSQL is empty, use MongoDB stats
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

  // Clear PostgreSQL users table (for debugging)
  app.delete("/api/users/clear", async (req, res) => {
    try {
      const result = await db.delete(usersTable);
      res.json({ 
        success: true, 
        message: "PostgreSQL users table cleared" 
      });
    } catch (error) {
      console.error("Error clearing users table:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to clear users table" 
      });
    }
  });

  // Sync users from MongoDB to PostgreSQL
  app.post("/api/users/sync", async (req, res) => {
    try {
      console.log('Starting user sync from MongoDB to PostgreSQL...');
      const result = await postgresUserService.syncFromMongoDB();
      
      res.json({ 
        success: true, 
        data: result,
        message: `Sync completed: ${result.synced} users synced, ${result.skipped} skipped, ${result.errors} errors`
      });
    } catch (error) {
      console.error("Error syncing users:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to sync users from MongoDB",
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

  // Get sync status
  app.get("/api/users/sync-status", async (req, res) => {
    try {
      const lastSyncTime = await postgresUserService.getLastSyncTime();
      const pgCount = await postgresUserService.getUserCount();
      
      // Get MongoDB count for comparison (just for sync status)
      let mongoCount = 55000; // SF users collection size
      
      res.json({
        success: true,
        data: {
          lastSyncTime,
          postgresCount: pgCount,
          mongoCount: mongoCount,
          needsSync: pgCount === 0 || (mongoCount > 0 && pgCount < mongoCount)
        }
      });
    } catch (error) {
      console.error("Error getting sync status:", error);
      res.status(500).json({ success: false, error: "Failed to get sync status" });
    }
  });

  // User endpoints (PostgreSQL primary)
  app.get("/api/users", async (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || 10;
      const skip = parseInt(req.query.skip as string) || 0;
      
      // Always use PostgreSQL as primary database
      const result = await postgresUserService.getAllUsers({
        limit,
        skip,
        search: req.query.search as string,
        sortBy: req.query.sortBy as string,
        sortOrder: req.query.sortOrder as "asc" | "desc",
        hasPhone: req.query.hasPhone === "true" ? true : req.query.hasPhone === "false" ? false : undefined,
        hasName: req.query.hasName === "true" ? true : req.query.hasName === "false" ? false : undefined,
        emailConsent: req.query.emailConsent === "true" ? true : req.query.emailConsent === "false" ? false : undefined,
        smsConsent: req.query.smsConsent === "true" ? true : req.query.smsConsent === "false" ? false : undefined,
        country: req.query.country as string,
        source: req.query.source as string,
        dateRange: req.query.dateRange as string,
      });

      res.json({ 
        success: true, 
        data: result.users,
        stats: { total: result.total, displayed: result.users.length, source: 'postgresql' }
      });
    } catch (error) {
      console.error("Error fetching users:", error);
      res.status(500).json({ success: false, error: "Failed to fetch users" });
    }
  });

  app.get("/api/users/search", async (req, res) => {
    try {
      const query = req.query.query as string;
      if (!query) {
        return res.status(400).json({ success: false, error: "Search query required" });
      }
      
      // Use PostgreSQL for search
      const result = await postgresUserService.getAllUsers({
        limit: 50,
        skip: 0,
        search: query
      });
      
      res.json({ success: true, data: result.users });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to search users" });
    }
  });

  app.get("/api/users/:id", async (req, res) => {
    try {
      // Use PostgreSQL as primary database
      const user = await postgresUserService.getUser(req.params.id);
      
      if (!user) {
        return res.status(404).json({ success: false, error: "User not found" });
      }
      res.json({ success: true, data: user });
    } catch (error) {
      res.status(500).json({ success: false, error: "Failed to fetch user" });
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
      
      // Calculate segment users
      await segmentationService.updateSegmentUsers(segment._id!);
      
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
      
      // Recalculate segment users if rules changed - now uses PostgreSQL
      if (updates.rules) {
        console.log(`♻️ Recalculating segment ${req.params.id} with enriched data`);
        const result = await postgresSegmentationService.calculateSegment(updates.rules);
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

  // Segment preview endpoint - now uses PostgreSQL with enriched data
  app.post("/api/segments/preview", async (req, res) => {
    try {
      const { rules } = req.body;
      if (!rules || !Array.isArray(rules)) {
        return res.status(400).json({ success: false, error: "Rules array is required" });
      }
      
      console.log(`🔍 Previewing segment with ${rules.length} rules using enriched PostgreSQL data`);
      
      // Use PostgreSQL segmentation service with enriched profile data
      const result = await postgresSegmentationService.calculateSegment(rules);
      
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

  // Recalculate all segments endpoint - now uses PostgreSQL with enriched data  
  app.post("/api/segments/recalculate", async (req, res) => {
    try {
      console.log("🔄 Recalculating all segments with enriched PostgreSQL data");
      
      const segments = await storage.getAllSegments();
      let recalculated = 0;
      
      for (const segment of segments) {
        if (segment.rules && segment.rules.length > 0) {
          const result = await postgresSegmentationService.calculateSegment(segment.rules);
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
          segment.userIds.map(userId => storage.getUser(userId))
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

  app.get("/api/export/segments/:id", async (req, res) => {
    try {
      const format = req.query.format as string || 'json';
      const segment = await storage.getSegment(req.params.id);
      
      if (!segment) {
        return res.status(404).json({ success: false, error: "Segment not found" });
      }
      
      // Calculate segment users using segmentation service
      const { segmentationService } = await import('./services/segmentation');
      const segmentResult = await segmentationService.calculateSegment(segment.rules);
      
      if (segmentResult.userIds.length === 0) {
        return res.status(404).json({ success: false, error: "No users found in segment" });
      }
      
      // Fetch users for export (limit to 5000 for performance)
      const exportLimit = Math.min(segmentResult.userIds.length, 5000);
      const userIdsToExport = segmentResult.userIds.slice(0, exportLimit);
      
      const users = [];
      for (const userId of userIdsToExport) {
        const user = await storage.getUser(userId);
        if (user) {
          users.push(user);
        }
      }
      
      if (format === 'csv') {
        const fields = ['_id', 'username', 'email', 'firstName', 'lastName', 'phone', 'country'];
        const csvHeaders = fields.join(',');
        const csvData = users.map(user => 
          fields.map(field => {
            let value = (user as any)[field] || '';
            // Handle nested address fields
            if (field === 'country' && user.address?.country) {
              value = user.address.country;
            }
            // Escape CSV special characters
            if (typeof value === 'string' && (value.includes(',') || value.includes('"') || value.includes('\n'))) {
              value = `"${value.replace(/"/g, '""')}"`;
            }
            return value;
          }).join(',')
        );
        const csv = [csvHeaders, ...csvData].join('\n');
        
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=${segment.name.replace(/[^a-zA-Z0-9]/g, '_')}_users.csv`);
        res.send(csv);
      } else {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename=${segment.name.replace(/[^a-zA-Z0-9]/g, '_')}_users.json`);
        res.json({ 
          success: true, 
          data: {
            segment: {
              id: segment._id,
              name: segment.name,
              description: segment.description,
              totalUsers: segmentResult.userCount,
              exportedUsers: users.length
            },
            users: users
          }
        });
      }
    } catch (error) {
      console.error('Error exporting segment:', error);
      res.status(500).json({ success: false, error: "Failed to export segment" });
    }
  });

  // Database sync routes
  app.post('/api/sync/sf-users', async (req, res) => {
    try {
      const { totalUsers = 1000, batchSize = 100 } = req.body;
      
      console.log(`Starting SF users sync: ${totalUsers} users, batch size: ${batchSize}`);
      
      // Direct import and sync without dynamic import
      const { User } = await import('./models/User');
      const { AirbyteContactService } = await import('./services/airbyte-adapter');
      
      const airbyteService = new AirbyteContactService();
      
      // MongoDB is already connected via the main app, no need to reconnect
      
      // Clear existing users from app database
      console.log('Clearing existing users...');
      await User.deleteMany({});
      
      let synced = 0;
      let skip = 0;
      
      while (synced < totalUsers) {
        const remainingUsers = totalUsers - synced;
        const currentBatchSize = Math.min(batchSize, remainingUsers);
        
        console.log(`Fetching batch ${Math.floor(skip / batchSize) + 1}: ${currentBatchSize} users (skip: ${skip})`);
        
        // Get enriched users from SF collections
        const sfUsers = await airbyteService.getAllUsers(currentBatchSize, skip);
        
        console.log(`SF Users returned: ${sfUsers.length}`);
        if (sfUsers.length > 0) {
          console.log('Sample SF user structure:', Object.keys(sfUsers[0]));
        }
        
        if (sfUsers.length === 0) {
          console.log('No more users found, ending sync');
          break;
        }
        
        // Transform SF users to app User model format with enriched data
        const appUsers = sfUsers.map(sfUser => {
          const rawData = sfUser.rawData?.sfUser || {};
          const sitefinityData = sfUser.rawData?.sitefinityProfile || {};
          const userProfileData = sfUser.rawData?.userProfile || {};
          
          return {
            username: sfUser.username,
            email: sfUser.email,
            firstName: sitefinityData.first_name || sfUser.firstName || '',
            lastName: sitefinityData.last_name || sfUser.lastName || '',
            phone: sitefinityData.phone || sfUser.phone || '',
            dateOfBirth: sfUser.dateOfBirth,
            address: {
              street: sfUser.address?.street || '',
              city: sfUser.address?.city || '',
              state: sfUser.address?.state || '',
              zipCode: sfUser.address?.zipCode || '',
              country: sitefinityData.nationality || sfUser.address?.country || ''
            },
            preferences: {
              categories: sfUser.preferences?.categories || [],
              newsletter: sfUser.preferences?.newsletter !== false,
              marketing: sfUser.preferences?.marketing || false
            },
            // Store enriched profile data
            profile: {
              company: sitefinityData.company || '',
              jobTitle: sitefinityData.job_title || '',
              industry: sitefinityData.industry || '',
              language: sitefinityData.preferred_language || 'en',
              bio: sitefinityData.about || ''
            },
            // Store original SF data for reference
            metadata: {
              originalSFId: sfUser._id,
              syncedAt: new Date(),
              source: 'sf_enriched_3table_join',
              dataCompleteness: {
                hasPhone: !!(sitefinityData.phone || sfUser.phone),
                hasName: !!(sitefinityData.first_name || sitefinityData.last_name),
                hasCompany: !!sitefinityData.company,
                hasJobTitle: !!sitefinityData.job_title
              }
            },
            // Keep raw SF data for debugging
            rawSFData: {
              sfUser: rawData,
              sitefinityProfile: sitefinityData,
              userProfile: userProfileData
            }
          };
        });
        
        // Bulk insert to app database
        console.log(`Inserting ${appUsers.length} users to app database...`);
        console.log('Sample user data:', JSON.stringify(appUsers[0], null, 2));
        
        const insertResult = await User.insertMany(appUsers);
        console.log(`Successfully inserted ${insertResult.length} users`);
        
        synced += sfUsers.length;
        skip += currentBatchSize;
        
        console.log(`Synced ${synced} users so far...`);
        
        // Small delay to prevent overwhelming the database
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      
      console.log(`✅ Sync completed! ${synced} SF users saved to application database`);
      
      res.json({ 
        success: true, 
        message: `Successfully synced ${synced} SF users to application database` 
      });
    } catch (error) {
      console.error('Error syncing SF users:', error);
      res.status(500).json({ 
        success: false, 
        error: `Failed to sync SF users: ${error.message}` 
      });
    }
  });

  app.get('/api/sync/status', async (req, res) => {
    try {
      const totalUsers = await storage.getUserCount();
      const { User } = await import('./models/User');
      const appUsers = await User.countDocuments();
      
      res.json({
        success: true,
        data: {
          sfUsersAvailable: totalUsers,
          appUsersSynced: appUsers,
          lastSyncTime: new Date().toISOString()
        }
      });
    } catch (error) {
      console.error('Error getting sync status:', error);
      res.status(500).json({ success: false, error: 'Failed to get sync status' });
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

  const httpServer = createServer(app);
  return httpServer;
}
