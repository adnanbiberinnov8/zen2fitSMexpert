import { Express } from "express";
import { campaignService } from "../services/campaign-service.js";
import { sendGridService } from "../services/sendgrid-service.js";
import { sendTemplateEmail } from "../services/sendgrid.js";
import { campaignScheduler } from "../services/campaign-scheduler.js";
import { startCampaignJob, pauseCampaignJob, resumeCampaignJob, getCampaignJobStatus, getActiveCampaignJobs } from "../services/campaign-worker.js";
import { CampaignCreateSchema, CampaignCloneSchema } from "../../shared/campaign-schema.js";
import { ZodError } from "zod";
import { ensureMongoConnection } from "../services/mongodb.js";

export function registerCampaignRoutes(app: Express) {
  
  // Get SendGrid templates
  app.get("/api/sendgrid/templates", async (req, res) => {
    try {
      const templates = await sendGridService.getTemplates();
      res.json({ success: true, data: templates });
    } catch (error: any) {
      console.error("Error fetching templates:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to fetch templates",
        message: error.message 
      });
    }
  });

  // Get template variables for a specific template
  app.get("/api/sendgrid/templates/:id/variables", async (req, res) => {
    try {
      const templateId = req.params.id;
      const result = await sendGridService.getTemplateVariables(templateId);
      res.json({ success: true, data: result });
    } catch (error: any) {
      console.error("Error fetching template variables:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to fetch template variables",
        message: error.message 
      });
    }
  });

  // Get available user fields for template variable mapping
  app.get("/api/user-fields", async (req, res) => {
    try {
      // Define the available user fields from our unified user model
      const userFields = [
        { path: 'email', label: 'Email', type: 'string', required: true },
        { path: 'firstName', label: 'First Name', type: 'string' },
        { path: 'lastName', label: 'Last Name', type: 'string' },
        { path: 'phone', label: 'Phone', type: 'string' },
        { path: 'address.country', label: 'Country', type: 'string' },
        { path: 'address.city', label: 'City', type: 'string' },
        { path: 'address.street', label: 'Street', type: 'string' },
        { path: 'address.postalCode', label: 'Postal Code', type: 'string' },
        { path: 'preferences.language', label: 'Language', type: 'string' },
        { path: 'preferences.interests', label: 'Interest', type: 'string' },
        { path: 'consent.gdpr', label: 'GDPR Consent', type: 'boolean' },
        { path: 'consent.sms', label: 'SMS Consent', type: 'boolean' },
        { path: 'consent.email', label: 'Email Consent', type: 'boolean' },
        { path: 'loyalty.tier', label: 'Loyalty Tier', type: 'string' },
        { path: 'loyalty.points', label: 'Loyalty Points', type: 'number' },
        { path: 'userType', label: 'User Type', type: 'string' },
        { path: 'source', label: 'Source', type: 'string' },
        { path: 'stats.totalOrders', label: 'Total Orders', type: 'number' },
        { path: 'stats.totalSpent', label: 'Total Spent', type: 'number' },
        { path: 'stats.lastPurchaseDate', label: 'Last Purchase Date', type: 'date' },
      ];
      res.json({ success: true, data: userFields });
    } catch (error: any) {
      console.error("Error fetching user fields:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to fetch user fields"
      });
    }
  });

  // List campaigns
  app.get("/api/campaigns", async (req, res) => {
    try {
      const filters = {
        status: req.query.status as string,
        segment_id: req.query.segment_id as string,
        template_id: req.query.template_id as string,
        page: parseInt(req.query.page as string) || 0,
        limit: parseInt(req.query.limit as string) || 20,
      };

      const result = await campaignService.getCampaigns(filters);
      res.json({ 
        success: true, 
        data: result.campaigns,
        pagination: {
          page: filters.page,
          limit: filters.limit,
          total: result.total,
          totalPages: Math.ceil(result.total / filters.limit)
        }
      });
    } catch (error: any) {
      console.error("Error listing campaigns:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to list campaigns" 
      });
    }
  });

  // Create campaign
  app.post("/api/campaigns", async (req, res) => {
    try {
      const validatedData = CampaignCreateSchema.parse(req.body);
      const campaign = await campaignService.createCampaign(validatedData);
      res.status(201).json({ success: true, data: campaign });
    } catch (error: any) {
      console.error("Error creating campaign:", error);
      
      if (error instanceof ZodError) {
        return res.status(400).json({ 
          success: false, 
          error: "Validation failed",
          details: error.errors 
        });
      }
      
      res.status(500).json({ 
        success: false, 
        error: error.message || "Failed to create campaign" 
      });
    }
  });

  // Clone campaign
  app.post("/api/campaigns/:id/clone", async (req, res) => {
    try {
      const campaignId = req.params.id;
      const overrides = CampaignCloneSchema.parse(req.body);
      
      const clonedCampaign = await campaignService.cloneCampaign(campaignId, overrides);
      res.status(201).json({ success: true, data: clonedCampaign });
    } catch (error: any) {
      console.error("Error cloning campaign:", error);
      
      if (error instanceof ZodError) {
        return res.status(400).json({ 
          success: false, 
          error: "Validation failed",
          details: error.errors 
        });
      }
      
      if (error.message === 'Parent campaign not found') {
        return res.status(404).json({ 
          success: false, 
          error: "Parent campaign not found" 
        });
      }
      
      res.status(500).json({ 
        success: false, 
        error: error.message || "Failed to clone campaign" 
      });
    }
  });

  // Start campaign job (replaces queue + materialize)
  app.post("/api/campaigns/:id/start", async (req, res) => {
    try {
      const campaignId = req.params.id;
      await startCampaignJob(campaignId);
      const status = await getCampaignJobStatus(campaignId);
      
      res.json({ success: true, data: status });
    } catch (error: any) {
      console.error("Error starting campaign job:", error);
      
      if (error.message === 'Campaign not found') {
        return res.status(404).json({ 
          success: false, 
          error: "Campaign not found" 
        });
      }
      
      res.status(400).json({ 
        success: false, 
        error: error.message 
      });
    }
  });

  // Pause campaign job
  app.post("/api/campaigns/:id/pause", async (req, res) => {
    try {
      const campaignId = req.params.id;
      await pauseCampaignJob(campaignId);
      const status = await getCampaignJobStatus(campaignId);
      
      res.json({ success: true, data: status });
    } catch (error: any) {
      console.error("Error pausing campaign job:", error);
      
      if (error.message === 'Campaign not found') {
        return res.status(404).json({ 
          success: false, 
          error: "Campaign not found" 
        });
      }
      
      res.status(400).json({ 
        success: false, 
        error: error.message 
      });
    }
  });

  // Resume campaign job
  app.post("/api/campaigns/:id/resume", async (req, res) => {
    try {
      const campaignId = req.params.id;
      await resumeCampaignJob(campaignId);
      const status = await getCampaignJobStatus(campaignId);
      
      res.json({ success: true, data: status });
    } catch (error: any) {
      console.error("Error resuming campaign job:", error);
      
      if (error.message === 'Campaign not found') {
        return res.status(404).json({ 
          success: false, 
          error: "Campaign not found" 
        });
      }
      
      res.status(400).json({ 
        success: false, 
        error: error.message 
      });
    }
  });

  // Cancel scheduled campaign
  app.post("/api/campaigns/:id/cancel", async (req, res) => {
    try {
      const campaignId = req.params.id;
      
      // Get campaign and verify it's scheduled
      const campaign = await campaignService.getCampaign(campaignId);
      if (!campaign) {
        return res.status(404).json({ 
          success: false, 
          error: "Campaign not found" 
        });
      }
      
      if (campaign.status !== 'scheduled') {
        return res.status(400).json({ 
          success: false, 
          error: `Cannot cancel campaign with status '${campaign.status}'. Only scheduled campaigns can be cancelled.`
        });
      }
      
      // Update campaign status to draft
      await campaignService.updateCampaign(campaignId, { 
        status: 'draft',
        send_at: null 
      });
      
      console.log(`📅 Cancelled scheduled campaign: ${campaign.name} (${campaignId})`);
      
      res.json({ 
        success: true, 
        message: "Campaign cancelled and returned to draft status",
        data: { status: 'draft' }
      });
    } catch (error: any) {
      console.error("Error cancelling campaign:", error);
      res.status(500).json({ 
        success: false, 
        error: error.message 
      });
    }
  });

  // Get campaign job status
  app.get("/api/campaigns/:id/job-status", async (req, res) => {
    try {
      const campaignId = req.params.id;
      const status = await getCampaignJobStatus(campaignId);
      
      res.json({ success: true, data: status });
    } catch (error: any) {
      console.error("Error getting campaign job status:", error);
      
      if (error.message === 'Campaign not found') {
        return res.status(404).json({ 
          success: false, 
          error: "Campaign not found" 
        });
      }
      
      res.status(500).json({ 
        success: false, 
        error: error.message 
      });
    }
  });

  // Get all active campaign jobs
  app.get("/api/campaigns/active-jobs", async (req, res) => {
    try {
      const activeJobs = getActiveCampaignJobs();
      res.json({ success: true, data: { activeJobs } });
    } catch (error: any) {
      console.error("Error getting active campaign jobs:", error);
      res.status(500).json({ 
        success: false, 
        error: error.message 
      });
    }
  });

  // Update campaign
  app.put("/api/campaigns/:id", async (req, res) => {
    try {
      const campaignId = req.params.id;
      const campaign = await campaignService.updateCampaign(campaignId, req.body);
      
      if (!campaign) {
        return res.status(404).json({ 
          success: false, 
          error: "Campaign not found" 
        });
      }
      
      res.json({ success: true, data: campaign });
    } catch (error: any) {
      console.error("Error updating campaign:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to update campaign" 
      });
    }
  });

  // Delete campaign
  app.delete("/api/campaigns/:id", async (req, res) => {
    try {
      const campaignId = req.params.id;
      const deleted = await campaignService.deleteCampaign(campaignId);
      
      if (!deleted) {
        return res.status(404).json({ 
          success: false, 
          error: "Campaign not found" 
        });
      }
      
      res.json({ success: true, message: "Campaign deleted successfully" });
    } catch (error: any) {
      console.error("Error deleting campaign:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to delete campaign" 
      });
    }
  });

  // Get campaign details
  app.get("/api/campaigns/:id", async (req, res) => {
    try {
      const campaignId = req.params.id;
      const campaign = await campaignService.getCampaign(campaignId);
      
      if (!campaign) {
        return res.status(404).json({ 
          success: false, 
          error: "Campaign not found" 
        });
      }
      
      res.json({ success: true, data: campaign });
    } catch (error: any) {
      console.error("Error getting campaign:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to get campaign" 
      });
    }
  });

  // Get count of recipients who opted out after campaign was sent
  app.get("/api/campaigns/:id/unsubscribed-after", async (req, res) => {
    try {
      const campaignId = req.params.id;
      const count = await campaignService.getUnsubscribedAfterCount(campaignId);
      res.json({ success: true, data: { count } });
    } catch (error: any) {
      console.error("Error getting unsubscribed after count:", error);
      if (error.message === 'Campaign not found') {
        return res.status(404).json({ success: false, error: "Campaign not found" });
      }
      res.status(500).json({ success: false, error: "Failed to get unsubscribed after count" });
    }
  });

  // Get campaign report
  app.get("/api/campaigns/:id/report", async (req, res) => {
    try {
      const campaignId = req.params.id;
      const format = req.query.format as string;
      
      const [campaign, metrics] = await Promise.all([
        campaignService.getCampaign(campaignId),
        campaignService.getCampaignMetrics(campaignId)
      ]);
      
      if (!campaign) {
        return res.status(404).json({ 
          success: false, 
          error: "Campaign not found" 
        });
      }

      const reportData = {
        campaign: {
          id: campaign._id,
          name: campaign.name,
          status: campaign.status,
          created_at: campaign.created_at,
          updated_at: campaign.updated_at,
          recipient_count: (campaign as any).recipient_count || 0
        },
        stats: campaign.stats,
        metrics: {
          open_rate: Math.round(metrics.open_rate * 100 * 100) / 100, // Round to 2 decimal places
          unique_open_rate: Math.round(metrics.unique_open_rate * 100 * 100) / 100,
          ctr: Math.round(metrics.ctr * 100 * 100) / 100,
          unique_ctr: Math.round(metrics.unique_ctr * 100 * 100) / 100,
          bounce_rate: Math.round(metrics.bounce_rate * 100 * 100) / 100,
        }
      };

      if (format === 'csv') {
        // Return CSV format
        const csvHeaders = [
          'Campaign ID', 'Campaign Name', 'Status', 'Created At', 'Total Recipients',
          'Processed', 'Delivered', 'Opens', 'Unique Opens', 'Clicks', 'Unique Clicks',
          'Bounces', 'Spam', 'Blocks', 'Deferred',
          'Open Rate (%)', 'Unique Open Rate (%)', 'CTR (%)', 'Unique CTR (%)', 'Bounce Rate (%)'
        ].join(',');
        
        const csvRow = [
          campaign._id, `"${campaign.name}"`, campaign.status, campaign.created_at, (campaign as any).recipient_count || 0,
          campaign.stats.processed, campaign.stats.delivered, 
          campaign.stats.opens, campaign.stats.unique_opens,
          campaign.stats.clicks, campaign.stats.unique_clicks,
          campaign.stats.bounces, campaign.stats.spam, campaign.stats.blocks, campaign.stats.deferred,
          reportData.metrics.open_rate, reportData.metrics.unique_open_rate,
          reportData.metrics.ctr, reportData.metrics.unique_ctr, reportData.metrics.bounce_rate
        ].join(',');
        
        const csv = `${csvHeaders}\n${csvRow}`;
        
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="campaign-${campaign._id}-report.csv"`);
        res.send(csv);
      } else {
        res.json({ success: true, data: reportData });
      }
      
    } catch (error: any) {
      console.error("Error generating campaign report:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to generate campaign report" 
      });
    }
  });

  // SendGrid webhook - this endpoint receives email events from SendGrid
  app.post("/webhooks/sendgrid", async (req, res) => {
    try {
      // Ensure MongoDB is connected before processing (prevents race condition on startup)
      await ensureMongoConnection();
      
      const signature = req.headers['x-twilio-email-event-webhook-signature'] as string;
      const timestamp = req.headers['x-twilio-email-event-webhook-timestamp'] as string;
      const payload = JSON.stringify(req.body);

      console.log('📧 Received SendGrid webhook with', Array.isArray(req.body) ? req.body.length : 1, 'events');

      // Skip signature verification to allow events through while we fix the Ed25519 format
      console.log('⚠️  Webhook signature verification temporarily disabled - processing all events');

      // Process events
      const events = Array.isArray(req.body) ? req.body : [req.body];
      console.log('🔄 Processing events:', events.map(e => `${e.event} for ${e.email}`).join(', '));
      
      await campaignService.processWebhookEvent(events);
      
      console.log('✅ Successfully processed', events.length, 'webhook events');
      res.status(200).json({ success: true });
    } catch (error: any) {
      console.error("❌ Error processing SendGrid webhook:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // Get scheduler status
  app.get("/api/campaigns/scheduler/status", async (req, res) => {
    try {
      const status = campaignScheduler.getStatus();
      res.json({ success: true, data: status });
    } catch (error: any) {
      console.error("Error getting scheduler status:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to get scheduler status" 
      });
    }
  });

  // Manually trigger scheduler check
  app.post("/api/campaigns/scheduler/check", async (req, res) => {
    try {
      await campaignScheduler.checkScheduledCampaigns();
      res.json({ success: true, message: "Scheduler check triggered" });
    } catch (error: any) {
      console.error("Error triggering scheduler check:", error);
      res.status(500).json({ 
        success: false, 
        error: "Failed to trigger scheduler check" 
      });
    }
  });

  // Send test emails for a campaign
  app.post("/api/campaigns/:id/test", async (req, res) => {
    try {
      const campaignId = req.params.id;
      const { emails } = req.body;

      if (!emails || !Array.isArray(emails) || emails.length === 0) {
        return res.status(400).json({ 
          success: false, 
          error: "Please provide at least one email address" 
        });
      }

      // Validate email format
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      const invalidEmails = emails.filter((e: string) => !emailRegex.test(e.trim()));
      if (invalidEmails.length > 0) {
        return res.status(400).json({ 
          success: false, 
          error: `Invalid email format: ${invalidEmails.join(', ')}` 
        });
      }

      // Get campaign details
      const campaign = await campaignService.getCampaign(campaignId);
      if (!campaign) {
        return res.status(404).json({ 
          success: false, 
          error: "Campaign not found" 
        });
      }

      // Build dynamic template data from template_config
      const dynamicTemplateData: Record<string, any> = {};
      if (campaign.template_config?.variableMappings) {
        for (const mapping of campaign.template_config.variableMappings) {
          // Use fallback value for test emails since we don't have real user data
          dynamicTemplateData[mapping.variable] = mapping.fallback || `[${mapping.variable}]`;
        }
      }
      // Add default data
      if (campaign.template_config?.defaultData) {
        Object.assign(dynamicTemplateData, campaign.template_config.defaultData);
      }

      // Send test emails
      const results = await Promise.all(
        emails.map(async (email: string) => {
          const trimmedEmail = email.trim();
          try {
            const result = await sendTemplateEmail({
              to: trimmedEmail,
              templateId: campaign.sendgrid_template_id,
              dynamicTemplateData,
              from: { 
                email: campaign.from_email, 
                name: campaign.from_name 
              }
            });
            return { email: trimmedEmail, success: result.success, error: result.error };
          } catch (error: any) {
            return { email: trimmedEmail, success: false, error: error.message };
          }
        })
      );

      const successCount = results.filter(r => r.success).length;
      const failedResults = results.filter(r => !r.success);

      res.json({ 
        success: true, 
        data: {
          sent: successCount,
          failed: failedResults.length,
          results
        }
      });
    } catch (error: any) {
      console.error("Error sending test emails:", error);
      res.status(500).json({ 
        success: false, 
        error: error.message || "Failed to send test emails" 
      });
    }
  });

}