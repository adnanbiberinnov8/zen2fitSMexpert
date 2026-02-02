import * as cron from 'node-cron';
import mongoose from 'mongoose';
import { SystemJob } from '../models/SystemJob';
import { mongoSegmentationService } from './mongo-segmentation-service';
import { mongoDBIndexService } from './mongodb-index-service';
import { segmentHistoryService } from './segment-history-service';
import { storage } from '../storage';
import type { ScheduledTask } from 'node-cron';

class ScheduledJobsService {
  private jobs: Map<string, ScheduledTask> = new Map();

  /**
   * Initialize all scheduled jobs
   */
  init() {
    console.log('🕐 Initializing scheduled jobs...');
    
    // Schedule full segment recalculation (ALL segments daily at 05:20 UTC)
    this.scheduleFullSegmentRecalculationDaily();
    
    // Schedule interval-based segment recalculation (5min, 1hour)
    this.scheduleSegmentRecalculation5Min();
    this.scheduleSegmentRecalculation1Hour();
    
    // Schedule nightly user data refresh (dual-collection architecture)
    // 02:00 UTC - Generate newsletter users (every 5 days)
    // 03:00 UTC - Rebuild profile cache
    // 05:00 UTC - Generate loyalty users
    this.scheduleNightlyDataRefresh();
    
    // Schedule workflow message processing (every minute)
    this.scheduleWorkflowMessageProcessing();
    
    // Schedule segment entry processing (every 5 minutes)
    this.scheduleSegmentEntryProcessing();
    
    // Schedule segment exit check (every 10 minutes)
    this.scheduleSegmentExitProcessing();
    
    // Schedule pixel queue processing (every 5 seconds)
    this.schedulePixelQueueProcessing();
    
    // Schedule abandoned cart detection (every 15 minutes)
    this.scheduleAbandonedCartCheck();
    
    // Schedule unknown users cleanup (every 3 months - 1st at 3 AM)
    this.scheduleUnknownUsersCleanup();
    
    // Schedule segment history snapshots (daily at 05:00 UTC after segment recalculation)
    this.scheduleSegmentHistorySnapshot();

    // Schedule newsletter user order enrichment (daily at 04:00 UTC)
    this.scheduleNewsletterOrderEnrichment();

    // Schedule Sitefinity Newsletter users generation (daily at 03:30 UTC)
    this.scheduleSitefinityNewsletterGeneration();
    
    // Schedule daily ActiveCampaign exports for flagged segments (07:50 UTC after segment recalculation)
    this.scheduleDailyActiveCampaignExports();
    
    console.log('✅ Scheduled jobs initialized');
  }
  
  /**
   * Schedule newsletter user order enrichment to run daily at 04:00 UTC
   * This enriches newsletter users with their order/purchase data for segmentation
   */
  private scheduleNewsletterOrderEnrichment() {
    const task = cron.schedule('0 4 * * *', async () => {
      console.log('📦 Starting daily newsletter user order enrichment at 04:00 UTC...');
      await this.runNewsletterOrderEnrichment('scheduled');
    }, { timezone: 'UTC' });

    this.jobs.set('newsletter_order_enrichment', task);
    console.log('✅ Scheduled newsletter order enrichment for 04:00 UTC daily');
  }

  /**
   * Run newsletter order enrichment job
   * Can be triggered manually or by scheduler
   */
  async runNewsletterOrderEnrichment(triggeredBy: 'scheduled' | 'manual' = 'manual'): Promise<string> {
    const job = new SystemJob({
      jobType: 'newsletter_order_enrichment',
      status: 'pending',
      triggeredBy,
      scheduledFor: triggeredBy === 'scheduled' ? new Date() : undefined,
      progress: 0,
      logs: []
    });

    await job.save();
    const jobId = (job._id as any).toString();

    this.executeNewsletterOrderEnrichment(jobId).catch(error => {
      console.error('Error in newsletter order enrichment:', error);
    });

    return jobId;
  }

  /**
   * Execute the newsletter order enrichment job
   */
  private async executeNewsletterOrderEnrichment(jobId: string) {
    const startTime = Date.now();

    try {
      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'processing',
        startedAt: new Date(),
        progress: 5
      });

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: '📦 Starting newsletter user order enrichment...'
      });

      const { newsletterOrderEnrichmentService } = await import('./newsletter-order-enrichment-service.js');

      await SystemJob.findByIdAndUpdate(jobId, { progress: 10 });

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: 'Finding newsletter users with new orders...'
      });

      // Run incremental enrichment (only users with new orders)
      const stats = await newsletterOrderEnrichmentService.enrichUsersWithNewOrders();

      const executionTimeMs = Date.now() - startTime;
      const executionTimeSec = Math.round(executionTimeMs / 1000);

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'success',
        message: `✅ Newsletter order enrichment completed! ${stats.updated} users enriched, ${stats.skipped} skipped, ${stats.errors} errors. (${executionTimeSec}s)`
      });

      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'completed',
        completedAt: new Date(),
        progress: 100,
        result: {
          executionTimeMs,
          processed: stats.processed,
          updated: stats.updated,
          skipped: stats.skipped,
          errors: stats.errors
        }
      });

      console.log(`✅ Newsletter order enrichment job ${jobId} completed: ${stats.updated} users enriched`);

    } catch (error: any) {
      const executionTimeMs = Date.now() - startTime;

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `❌ Newsletter order enrichment failed: ${error.message}`,
        metadata: { error: error.stack }
      });

      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'failed',
        completedAt: new Date(),
        progress: 0,
        error: error.message,
        result: { executionTimeMs }
      });

      console.error(`❌ Newsletter order enrichment job ${jobId} failed:`, error);
    }
  }

  /**
   * Schedule Sitefinity Newsletter users generation to run daily at 03:30 UTC
   */
  private scheduleSitefinityNewsletterGeneration() {
    const task = cron.schedule('30 3 * * *', async () => {
      console.log('🕐 Scheduled Sitefinity Newsletter users generation starting at 03:30 UTC...');
      await this.runGenerateSitefinityNewsletterUsers('scheduled');
    }, { timezone: 'UTC' });

    this.jobs.set('sitefinity_newsletter_generation', task);
    console.log('✅ Scheduled Sitefinity Newsletter users generation for 03:30 UTC daily');
  }
  
  /**
   * Schedule daily ActiveCampaign exports for flagged segments
   * Runs at 06:00 UTC after segment recalculation (05:20) and history snapshot (05:45)
   */
  private scheduleDailyActiveCampaignExports() {
    const task = cron.schedule('0 6 * * *', async () => {
      console.log('📤 Starting daily ActiveCampaign exports for flagged segments...');
      await this.runDailyActiveCampaignExports();
    }, { timezone: 'UTC' });

    this.jobs.set('daily_activecampaign_export', task);
    console.log('✅ Scheduled daily ActiveCampaign exports for 06:00 UTC');
  }
  
  /**
   * Run daily ActiveCampaign exports for all segments with dailyActiveCampaignExport flag
   */
  private async runDailyActiveCampaignExports() {
    try {
      const { Segment } = await import('../models/Segment.js');
      const { ExportJob } = await import('../models/ExportJob.js');
      const { activeCampaignService } = await import('./activecampaign-service.js');
      const { enhancedUserAggregationService } = await import('./enhanced-user-aggregation-service.js');
      const { validateAndFormatPhone } = await import('./phone-validator.js');
      
      // Find all active segments with daily export flag enabled
      const segments = await Segment.find({
        isActive: true,
        dailyActiveCampaignExport: true
      });
      
      if (segments.length === 0) {
        console.log('📤 No segments flagged for daily ActiveCampaign export');
        return;
      }
      
      console.log(`📤 Found ${segments.length} segments flagged for daily ActiveCampaign export`);
      
      for (const segment of segments) {
        try {
          const segmentId = (segment as any)._id.toString();
          
          // Check for recent export jobs to prevent duplicates (within last 5 minutes)
          const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
          const recentJob = await ExportJob.findOne({
            segmentId: segmentId,
            createdAt: { $gte: fiveMinutesAgo },
            status: { $in: ['pending', 'processing'] }
          });
          
          if (recentJob) {
            console.log(`📤 Skipping export for segment: ${segment.name} - already has a recent job in progress`);
            continue;
          }
          
          // Note: Don't pre-check for users here - processActiveCampaignExport will recalculate
          // and has a fallback to pre-calculated userIds, then skips if truly empty
          console.log(`📤 Starting export for segment: ${segment.name} (${segmentId})`);
          
          // Create export job
          const job = new ExportJob({
            segmentId: segmentId,
            segmentName: segment.name,
            status: 'pending',
            totalContacts: 0,
            processedContacts: 0,
            successfulContacts: 0,
            failedContacts: 0,
            progress: 0,
            logs: [{
              timestamp: new Date(),
              level: 'info',
              message: 'Daily scheduled export job created, fetching segment contacts...'
            }],
            failedContactDetails: []
          });
          
          await job.save();
          
          // Process export with proper error handling
          try {
            await this.processActiveCampaignExport(segment, job, activeCampaignService, enhancedUserAggregationService, validateAndFormatPhone);
          } catch (exportError: any) {
            console.error(`❌ Export processing error for ${segment.name}:`, exportError.message);
            job.status = 'failed';
            job.logs.push({
              timestamp: new Date(),
              level: 'error',
              message: `Export processing failed: ${exportError.message}`
            });
            await job.save();
          }
          
        } catch (error: any) {
          console.error(`❌ Error starting export for segment ${segment.name}:`, error.message);
        }
      }
      
    } catch (error: any) {
      console.error('❌ Error running daily ActiveCampaign exports:', error.message);
    }
  }
  
  /**
   * Process ActiveCampaign export for a segment (background task)
   */
  private async processActiveCampaignExport(
    segment: any,
    job: any,
    activeCampaignService: any,
    enhancedUserAggregationService: any,
    validateAndFormatPhone: any
  ) {
    try {
      const { Segment } = await import('../models/Segment.js');
      
      let userIdsToExport: string[] = [];
      
      // Special handling for optouts segment - pull directly from optouts collection
      if (segment.name.toLowerCase() === 'optouts') {
        console.log(`📤 Processing optouts segment - pulling directly from optouts collection`);
        const usersDb = mongoose.connection.useDb('users', { useCache: true });
        const optouts = await usersDb.collection('optouts')
          .find({}, { projection: { email: 1, emailLower: 1 } })
          .toArray();
        userIdsToExport = optouts
          .map((o: any) => (o.emailLower || o.email || '').toLowerCase())
          .filter((e: string) => e);
        console.log(`📤 Found ${userIdsToExport.length} optouts to export`);
      } else {
        // Standard segment - recalculate using rules
        console.log(`📤 Recalculating segment ${segment.name} before export...`);
        console.log(`📤 Segment rules:`, JSON.stringify(segment.rules || [], null, 2));
        console.log(`📤 Segment has ${(segment.rules || []).length} rules`);
        
        const segmentResult = await mongoSegmentationService.calculateSegment(segment.rules || []);
        const freshUserIds = segmentResult.userIds;
        
        console.log(`📤 Recalculation result: ${freshUserIds?.length || 0} users found`);
        
        // If recalculation returns no users, fallback to pre-calculated userIds from segment
        userIdsToExport = freshUserIds || [];
        if (!freshUserIds || freshUserIds.length === 0) {
          console.log(`📤 Recalculation returned 0 users, checking pre-calculated userIds...`);
          if (segment.userIds && segment.userIds.length > 0) {
            console.log(`📤 Using pre-calculated userIds: ${segment.userIds.length} users`);
            userIdsToExport = segment.userIds;
          }
        }
      }
      
      // Guard against empty segments - skip export if no users
      if (!userIdsToExport || userIdsToExport.length === 0) {
        console.log(`📤 Segment ${segment.name} has no users, skipping export`);
        job.status = 'completed';
        job.totalContacts = 0;
        job.logs.push({
          timestamp: new Date(),
          level: 'info',
          message: 'Segment has no users to export'
        });
        await job.save();
        return;
      }
      
      // Get contacts using fresh user IDs from segment calculation
      const limitToUse = Math.min(userIdsToExport.length, 100000);
      
      const users = await enhancedUserAggregationService.getAggregatedUsers(
        0, limitToUse, '', { userIds: userIdsToExport }, 'createdAt', 'desc'
      );
      
      // Update job with total contacts
      job.totalContacts = users.users.length;
      job.status = 'processing';
      job.logs.push({
        timestamp: new Date(),
        level: 'info',
        message: `Found ${users.users.length} contacts to export`
      });
      await job.save();
      
      // Process contacts in batches
      const BATCH_SIZE = 50;
      const contacts = users.users;
      
      for (let i = 0; i < contacts.length; i += BATCH_SIZE) {
        const batch = contacts.slice(i, i + BATCH_SIZE);
        
        for (const user of batch) {
          try {
            const profile = (user as any).profile || {};
            const contact = (user as any).contact || {};
            const metadata = (user as any).metadata || {};
            const customFields = metadata.customFields || {};
            const rawSFData = (user as any).rawSFData || {};
            const sitefinityProfile = rawSFData.sitefinityProfile || {};
            const profileData = sitefinityProfile.profileData || {};
            
            const userCountry = customFields.country || sitefinityProfile.country || profile.country || profileData.country;
            const contactPhone = contact.phone;
            const userPhone = user.phone;
            const rawPhone = (contactPhone && contactPhone.trim()) ? contactPhone : (userPhone || '');
            const phoneValidation = validateAndFormatPhone(rawPhone, userCountry);
            const validatedPhone = phoneValidation?.valid ? phoneValidation.formatted : '';
            
            const contactData = {
              email: user.email,
              firstName: profile.firstName || user.firstName || '',
              lastName: profile.lastName || user.lastName || '',
              phone: validatedPhone
            };
            
            await activeCampaignService.createOrUpdateContact(contactData);
            job.successfulContacts++;
            
          } catch (error: any) {
            job.failedContacts++;
            job.failedContactDetails.push({
              email: user.email || 'unknown',
              error: error.message
            });
          }
          
          job.processedContacts++;
        }
        
        // Update progress
        job.progress = Math.round((job.processedContacts / job.totalContacts) * 100);
        await job.save();
        
        // Rate limiting delay
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      
      // Mark job as complete
      job.status = 'completed';
      job.logs.push({
        timestamp: new Date(),
        level: 'info',
        message: `Export completed: ${job.successfulContacts} successful, ${job.failedContacts} failed`
      });
      await job.save();
      
      // Update last export timestamp only after successful completion
      await Segment.updateOne(
        { _id: (segment as any)._id },
        { lastActiveCampaignExport: new Date() }
      );
      
      console.log(`✅ Completed daily export for segment ${segment.name}: ${job.successfulContacts}/${job.totalContacts} contacts`);
      
    } catch (error: any) {
      job.status = 'failed';
      job.logs.push({
        timestamp: new Date(),
        level: 'error',
        message: `Export failed: ${error.message}`
      });
      await job.save();
      console.error(`❌ Daily export failed for segment ${segment.name}:`, error.message);
    }
  }
  
  /**
   * Schedule segment history snapshots to run daily at 05:45 UTC
   * This runs AFTER segment recalculation (05:20) to capture accurate counts
   */
  private scheduleSegmentHistorySnapshot() {
    const task = cron.schedule('45 5 * * *', async () => {
      console.log('📸 Taking daily segment history snapshot...');
      try {
        const result = await segmentHistoryService.recordAllSegmentsSnapshot();
        console.log(`📸 Segment history snapshot completed: ${result.recorded} segments recorded`);
        if (result.errors.length > 0) {
          console.warn(`⚠️ Segment history snapshot had ${result.errors.length} errors:`, result.errors);
        }
      } catch (error: any) {
        console.error('❌ Error in segment history snapshot:', error.message);
      }
    }, { timezone: 'UTC' });

    this.jobs.set('segment_history_snapshot', task);
    console.log('✅ Scheduled daily segment history snapshot for 05:45 UTC');
  }
  
  /**
   * Schedule abandoned cart check to run every 15 minutes
   * Marks carts as 'abandoned' if they've been 'active' for over 1 hour
   */
  private scheduleAbandonedCartCheck() {
    const task = cron.schedule('*/15 * * * *', async () => {
      await this.processAbandonedCarts();
    }, { timezone: 'UTC' });

    this.jobs.set('abandoned_cart_check', task);
    console.log('✅ Scheduled abandoned cart check every 15 minutes');
  }
  
  /**
   * Process and mark abandoned carts
   * Finds carts with status 'active' that haven't been updated in 1 hour
   */
  private async processAbandonedCarts() {
    try {
      const { Cart } = await import('../models/Cart.js');
      
      // 1 hour ago
      const cutoffTime = new Date(Date.now() - 60 * 60 * 1000);
      
      const result = await Cart.updateMany(
        {
          status: 'active',
          updatedAt: { $lt: cutoffTime }
        },
        {
          $set: { status: 'abandoned' }
        }
      );
      
      if (result.modifiedCount > 0) {
        console.log(`🛒 Abandoned cart check: ${result.modifiedCount} carts marked as abandoned`);
      }
    } catch (error: any) {
      console.error('❌ Error processing abandoned carts:', error.message);
    }
  }
  
  /**
   * Manually run abandoned cart check
   * Returns the number of carts marked as abandoned
   */
  async runAbandonedCartCheck(): Promise<{ markedAbandoned: number }> {
    try {
      const { Cart } = await import('../models/Cart.js');
      
      // 1 hour ago
      const cutoffTime = new Date(Date.now() - 60 * 60 * 1000);
      
      const result = await Cart.updateMany(
        {
          status: 'active',
          updatedAt: { $lt: cutoffTime }
        },
        {
          $set: { status: 'abandoned' }
        }
      );
      
      console.log(`🛒 Manual abandoned cart check: ${result.modifiedCount} carts marked as abandoned`);
      return { markedAbandoned: result.modifiedCount };
    } catch (error: any) {
      console.error('❌ Error in manual abandoned cart check:', error.message);
      throw error;
    }
  }
  
  /**
   * Schedule unknown users cleanup to run every 3 months
   * Removes unknown users older than 3 months
   */
  private scheduleUnknownUsersCleanup() {
    const task = cron.schedule('0 3 1 */3 *', async () => {
      await this.cleanupUnknownUsers();
    }, { timezone: 'UTC' });

    this.jobs.set('unknown_users_cleanup', task);
    console.log('✅ Scheduled unknown users cleanup every 3 months (1st at 3 AM UTC)');
  }
  
  /**
   * Clean up unknown users older than 3 months
   */
  private async cleanupUnknownUsers() {
    try {
      const { UnknownUser } = await import('../models/UnknownUser.js');
      
      // 3 months ago
      const cutoffTime = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
      
      const result = await UnknownUser.deleteMany({
        lastSeenAt: { $lt: cutoffTime }
      });
      
      console.log(`🧹 Unknown users cleanup: ${result.deletedCount} users older than 3 months removed`);
    } catch (error: any) {
      console.error('❌ Error cleaning up unknown users:', error.message);
    }
  }
  
  /**
   * Manually run unknown users cleanup
   * Returns the number of unknown users removed
   */
  async runUnknownUsersCleanup(): Promise<{ deletedCount: number }> {
    try {
      const { UnknownUser } = await import('../models/UnknownUser.js');
      
      // 3 months ago
      const cutoffTime = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
      
      const result = await UnknownUser.deleteMany({
        lastSeenAt: { $lt: cutoffTime }
      });
      
      console.log(`🧹 Manual unknown users cleanup: ${result.deletedCount} users older than 3 months removed`);
      return { deletedCount: result.deletedCount };
    } catch (error: any) {
      console.error('❌ Error in manual unknown users cleanup:', error.message);
      throw error;
    }
  }
  
  /**
   * Schedule workflow message processing to run every minute
   */
  private scheduleWorkflowMessageProcessing() {
    const task = cron.schedule('* * * * *', async () => {
      await this.processWorkflowMessages();
    }, { timezone: 'UTC' });

    this.jobs.set('workflow_message_processing', task);
    console.log('✅ Scheduled workflow message processing every minute');
  }
  
  /**
   * Schedule segment entry processing to run every 5 minutes
   * This checks for new segment entries and triggers workflows
   */
  private scheduleSegmentEntryProcessing() {
    const task = cron.schedule('*/5 * * * *', async () => {
      await this.processSegmentEntries();
    }, { timezone: 'UTC' });

    this.jobs.set('segment_entry_processing', task);
    console.log('✅ Scheduled segment entry processing every 5 minutes');
  }
  
  /**
   * Process new segment entries and trigger workflows
   */
  private async processSegmentEntries() {
    try {
      const { workflowService } = await import('./workflow-service.js');
      const result = await workflowService.processSegmentEntries();
      
      if (result.processed > 0 || result.errors > 0) {
        console.log(`📊 Segment entry processing: ${result.processed} workflows triggered, ${result.errors} errors`);
      }
    } catch (error: any) {
      console.error('❌ Error processing segment entries:', error.message);
    }
  }
  
  /**
   * Schedule segment exit check to run every 10 minutes
   * This checks if users have left segments and handles grace period cancellations
   */
  private scheduleSegmentExitProcessing() {
    const task = cron.schedule('*/10 * * * *', async () => {
      await this.processSegmentExits();
    }, { timezone: 'UTC' });

    this.jobs.set('segment_exit_processing', task);
    console.log('✅ Scheduled segment exit check every 10 minutes');
  }
  
  /**
   * Check for users who have left segments and cancel after grace period
   */
  private async processSegmentExits() {
    try {
      console.log('🔄 Running segment exit check...');
      const { workflowService } = await import('./workflow-service.js');
      const result = await workflowService.processSegmentExits();
      
      console.log(`📊 Segment exit check: ${result.checked} checked, ${result.exited} exited, ${result.cancelled} cancelled`);
    } catch (error: any) {
      console.error('❌ Error processing segment exits:', error.message);
    }
  }
  
  /**
   * Schedule pixel queue processing to run every 5 seconds
   * Processes batches of incoming pixel requests (carts, orders, etc.)
   */
  private schedulePixelQueueProcessing() {
    // Use setInterval for sub-minute scheduling (every 5 seconds)
    const intervalId = setInterval(async () => {
      await this.processPixelQueue();
    }, 5000);
    
    // Store the interval so it can be cleared if needed
    (this.jobs as any).set('pixel_queue_processing', { stop: () => clearInterval(intervalId) });
    console.log('✅ Scheduled pixel queue processing every 5 seconds');
  }
  
  /**
   * Process pending pixel queue items in batches
   */
  private async processPixelQueue() {
    try {
      const { pixelQueueService } = await import('./pixel-queue-service.js');
      const result = await pixelQueueService.processBatch();
      
      if (result.processed > 0) {
        console.log(`📦 Pixel queue: ${result.succeeded} succeeded, ${result.failed} failed out of ${result.processed} processed`);
      }
    } catch (error: any) {
      console.error('❌ Error processing pixel queue:', error.message);
    }
  }
  
  /**
   * Process pending workflow messages
   */
  private async processWorkflowMessages() {
    try {
      const { workflowService } = await import('./workflow-service.js');
      const { sendTemplateEmail } = await import('./sendgrid.js');
      const { Workflow } = await import('../models/Workflow.js');
      
      const pendingMessages = await workflowService.getPendingMessages(50);
      
      if (pendingMessages.length === 0) {
        return;
      }
      
      console.log(`📧 [Scheduler] Processing ${pendingMessages.length} workflow messages...`);
      
      // Default sender settings (fallback if workflow doesn't have custom settings)
      const DEFAULT_FROM_EMAIL = 'no-reply@tom-tailor.store';
      const DEFAULT_FROM_NAME = 'Tom Tailor';
      
      // Cache workflow settings to avoid repeated DB queries
      const workflowCache: Record<string, { fromEmail?: string; fromName?: string }> = {};
      
      let sentCount = 0;
      let failedCount = 0;
      for (const message of pendingMessages) {
        try {
          // First, atomically claim the message to prevent race conditions
          const claimed = await workflowService.claimMessage(message._id);
          if (!claimed) {
            console.log(`⏭️ [Scheduler] Message ${message._id} already claimed, skipping`);
            continue;
          }
          
          // Get workflow settings (cached)
          if (!workflowCache[message.workflowId]) {
            const workflow = await Workflow.findById(message.workflowId).lean();
            workflowCache[message.workflowId] = {
              fromEmail: workflow?.fromEmail,
              fromName: workflow?.fromName,
            };
          }
          const workflowSettings = workflowCache[message.workflowId];
          
          // Use workflow settings if available, otherwise use defaults
          const fromEmail = workflowSettings.fromEmail || DEFAULT_FROM_EMAIL;
          const fromName = workflowSettings.fromName || DEFAULT_FROM_NAME;
          
          console.log(`📤 [Scheduler] Sending workflow email: to=${message.userEmail}, from=${fromEmail}, templateId=${message.sendgridTemplateId}, stepIndex=${message.stepIndex}, workflowId=${message.workflowId}`);
          
          const result = await sendTemplateEmail({
            to: message.userEmail,
            templateId: message.sendgridTemplateId,
            dynamicTemplateData: message.personalizations || {},
            from: { 
              email: fromEmail, 
              name: fromName
            },
            subject: message.subject,
            asmGroupId: message.asmGroupId,
          });
          
          if (result.success && result.messageId) {
            await workflowService.markMessageSent(message._id, result.messageId);
            console.log(`✅ [Scheduler] Sent workflow message to ${message.userEmail} (messageId: ${result.messageId})`);
            sentCount++;
          } else {
            await workflowService.markMessageFailed(message._id, result.error || 'Unknown error');
            console.error(`❌ [Scheduler] FAILED to send workflow message: to=${message.userEmail}, stepIndex=${message.stepIndex}, workflowId=${message.workflowId}, error=${result.error}`);
            failedCount++;
          }
        } catch (error: any) {
          await workflowService.markMessageFailed(message._id, error.message);
          console.error(`❌ [Scheduler] ERROR sending workflow message: to=${message.userEmail}, stepIndex=${message.stepIndex}, workflowId=${message.workflowId}, error=${error.message}`, error.stack);
          failedCount++;
        }
      }
      
      console.log(`📊 [Scheduler] Workflow messages processed: ${sentCount} sent, ${failedCount} failed, ${pendingMessages.length} total checked`);
    } catch (error: any) {
      console.error('❌ Error processing workflow messages:', error.message);
    }
  }
  
  /**
   * Schedule nightly user data refresh for dual-collection architecture
   * Runs in sequence: cache rebuild → loyalty users → newsletter users
   */
  private scheduleNightlyDataRefresh() {
    // 03:00 UTC - Rebuild SF profile cache
    const cacheTask = cron.schedule('0 3 * * *', async () => {
      console.log('🕐 Scheduled profile cache rebuild starting at 03:00 UTC...');
      await this.runRebuildProfileCache('scheduled');
    }, { timezone: 'UTC' });
    this.jobs.set('nightly_cache_rebuild', cacheTask);
    console.log('✅ Scheduled profile cache rebuild for 03:00 UTC daily');
    
    // 05:00 UTC - Generate loyalty users (5am daily)
    const loyaltyTask = cron.schedule('0 5 * * *', async () => {
      console.log('🕐 Scheduled loyalty users generation starting at 05:00 UTC (5am)...');
      await this.runGenerateLoyaltyUsers('scheduled');
    }, { timezone: 'UTC' });
    this.jobs.set('nightly_loyalty_users', loyaltyTask);
    console.log('✅ Scheduled loyalty users generation for 05:00 UTC daily');
    
    // 02:00 UTC - Generate newsletter users (every 5 days)
    const newsletterTask = cron.schedule('0 2 */5 * *', async () => {
      console.log('🕐 Scheduled newsletter users generation starting at 02:00 UTC (every 5 days)...');
      await this.runGenerateNewsletterUsers('scheduled');
    }, { timezone: 'UTC' });
    this.jobs.set('nightly_newsletter_users', newsletterTask);
    console.log('✅ Scheduled newsletter users generation for 02:00 UTC every 5 days');
  }

  /**
   * Schedule full segment recalculation to run daily at 05:20 UTC
   * This recalculates ALL segments (not just those with 'daily' interval)
   */
  private scheduleFullSegmentRecalculationDaily() {
    // Cron expression: 20 5 * * * = At 05:20 every day
    const task = cron.schedule('20 5 * * *', async () => {
      console.log('🕐 Scheduled full segment recalculation (ALL segments) starting...');
      await this.runSegmentRecalculation('scheduled');
    }, {
      timezone: 'UTC'
    });

    this.jobs.set('segment_recalculation_daily', task);
    console.log('✅ Scheduled daily segment recalculation (ALL segments) for 05:20 UTC');
  }

  /**
   * Schedule segment recalculation every 5 minutes for '5min' segments
   */
  private scheduleSegmentRecalculation5Min() {
    const task = cron.schedule('*/5 * * * *', async () => {
      await this.runSegmentRecalculationByInterval('5min', 'scheduled');
    }, {
      timezone: 'UTC'
    });

    this.jobs.set('segment_recalculation_5min', task);
    console.log('✅ Scheduled 5-minute segment recalculation');
  }

  /**
   * Schedule segment recalculation every hour for '1hour' segments
   */
  private scheduleSegmentRecalculation1Hour() {
    const task = cron.schedule('0 * * * *', async () => {
      await this.runSegmentRecalculationByInterval('1hour', 'scheduled');
    }, {
      timezone: 'UTC'
    });

    this.jobs.set('segment_recalculation_1hour', task);
    console.log('✅ Scheduled hourly segment recalculation');
  }

  /**
   * Run segment recalculation for specific interval
   * For 5min/1hour intervals: executes silently without creating SystemJob records
   * For daily interval: creates SystemJob record for visibility in jobs list
   */
  async runSegmentRecalculationByInterval(
    interval: '5min' | '1hour' | 'daily',
    triggeredBy: 'scheduled' | 'manual' = 'manual'
  ): Promise<string | void> {
    try {
      const { Segment } = await import('../models/Segment.js');
      
      // Find segments with the specified refresh interval
      const segments = await Segment.find({ 
        isActive: true,
        $or: [
          { refreshInterval: interval },
          // Also include segments without refreshInterval set if this is daily (for backwards compatibility)
          ...(interval === 'daily' ? [{ refreshInterval: { $exists: false } }] : [])
        ]
      });

      if (segments.length === 0) {
        return;
      }

      // For 5min and 1hour intervals, execute silently without creating SystemJob records
      // This keeps the jobs list clean while still running the recalculations
      const isFrequentInterval = interval === '5min' || interval === '1hour';
      
      let jobId: string | null = null;
      
      if (!isFrequentInterval) {
        // Create a SystemJob record only for daily/manual recalculations
        const job = new SystemJob({
          jobType: 'segment_recalculation',
          status: 'processing',
          triggeredBy,
          scheduledFor: triggeredBy === 'scheduled' ? new Date() : undefined,
          progress: 0,
          metadata: { interval },
          logs: [{
            timestamp: new Date(),
            level: 'info',
            message: `🔄 Starting ${interval} segment recalculation for ${segments.length} segments`
          }]
        });
        await job.save();
        jobId = (job._id as any).toString();
      }

      console.log(`🔄 Recalculating ${segments.length} segments with ${interval} interval...`);

      let processed = 0;
      let errors: string[] = [];

      for (const segment of segments) {
        try {
          const segmentId = (segment._id as any).toString();
          // Pass segment rules array, not segment ID
          const result = await mongoSegmentationService.calculateSegment(segment.rules);
          
          // Update the segment with the new user count and userIds
          await Segment.findByIdAndUpdate(segmentId, {
            userIds: result.userIds,
            userCount: result.userCount,
            lastCalculated: new Date()
          });
          
          console.log(`✅ Recalculated segment ${segment.name}: ${result.userCount} users`);
          processed++;
          
          // Capture snapshot after each recalculation
          try {
            await segmentHistoryService.recordSnapshotAfterRecalculation({
              segmentId,
              segmentName: segment.name,
              userCount: result.userCount,
              userIds: result.userIds,
            });
          } catch (snapshotErr: any) {
            console.warn(`⚠️ Failed to record snapshot for ${segment.name}:`, snapshotErr.message);
          }

          // Update job progress (only if we created a job record)
          if (jobId) {
            await SystemJob.findByIdAndUpdate(jobId, {
              progress: Math.round((processed / segments.length) * 100),
              logs: { 
                $push: { 
                  timestamp: new Date(), 
                  level: 'info', 
                  message: `✅ Recalculated ${segment.name}: ${result.userCount} users` 
                } 
              }
            });
          }
        } catch (error: any) {
          console.error(`❌ Error recalculating segment ${segment.name}:`, error.message);
          errors.push(`${segment.name}: ${error.message}`);
        }
      }

      // Mark job as completed (only if we created a job record)
      if (jobId) {
        await SystemJob.findByIdAndUpdate(jobId, {
          status: 'completed',
          progress: 100,
          completedAt: new Date(),
          result: {
            segmentsProcessed: processed,
            errors: errors.length,
            interval
          },
          $push: {
            logs: {
              timestamp: new Date(),
              level: 'info',
              message: `✅ Completed ${interval} segment recalculation: ${processed} segments processed`
            }
          }
        });
      }

      console.log(`✅ Completed ${interval} segment recalculation for ${segments.length} segments`);
      return jobId || undefined;
    } catch (error: any) {
      console.error(`❌ Error in ${interval} segment recalculation:`, error.message);
    }
  }

  /**
   * Run generate users job (wraps existing unified collection job manager)
   * Can be triggered manually or by scheduler
   */
  async runGenerateUsers(triggeredBy: 'scheduled' | 'manual' = 'manual'): Promise<string> {
    const job = new SystemJob({
      jobType: 'generate_users',
      status: 'pending',
      triggeredBy,
      scheduledFor: triggeredBy === 'scheduled' ? new Date() : undefined,
      progress: 0,
      logs: []
    });

    await job.save();
    const jobId = (job._id as any).toString();

    this.executeGenerateUsers(jobId).catch(error => {
      console.error('Error in generate users:', error);
    });

    return jobId;
  }

  /**
   * Run loyalty users generation only (Phase 1)
   */
  async runGenerateLoyaltyUsers(triggeredBy: 'scheduled' | 'manual' = 'manual'): Promise<string> {
    const job = new SystemJob({
      jobType: 'generate_loyalty_users',
      status: 'pending',
      triggeredBy,
      scheduledFor: triggeredBy === 'scheduled' ? new Date() : undefined,
      progress: 0,
      logs: []
    });

    await job.save();
    const jobId = (job._id as any).toString();

    this.executeGenerateLoyaltyUsers(jobId).catch(error => {
      console.error('Error in generate loyalty users:', error);
    });

    return jobId;
  }

  /**
   * Run newsletter users generation only (Phase 2)
   */
  async runGenerateNewsletterUsers(triggeredBy: 'scheduled' | 'manual' = 'manual'): Promise<string> {
    const job = new SystemJob({
      jobType: 'generate_newsletter_users',
      status: 'pending',
      triggeredBy,
      scheduledFor: triggeredBy === 'scheduled' ? new Date() : undefined,
      progress: 0,
      logs: []
    });

    await job.save();
    const jobId = (job._id as any).toString();

    this.executeGenerateNewsletterUsers(jobId).catch(error => {
      console.error('Error in generate newsletter users:', error);
    });

    return jobId;
  }

  /**
   * Rebuild SF profile cache only
   */
  async runRebuildProfileCache(triggeredBy: 'scheduled' | 'manual' = 'manual'): Promise<string> {
    const job = new SystemJob({
      jobType: 'rebuild_profile_cache',
      status: 'pending',
      triggeredBy,
      scheduledFor: triggeredBy === 'scheduled' ? new Date() : undefined,
      progress: 0,
      logs: []
    });

    await job.save();
    const jobId = (job._id as any).toString();

    this.executeRebuildProfileCache(jobId).catch(error => {
      console.error('Error in rebuild profile cache:', error);
    });

    return jobId;
  }

  /**
   * Execute the generate users job
   * Calls the UnifiedBuilderService directly (same logic as /users "Generate Unified" button)
   */
  private async executeGenerateUsers(jobId: string) {
    const startTime = Date.now();
    let builderService: any = null;

    try {
      // Update job to processing
      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'processing',
        startedAt: new Date(),
        progress: 5
      });

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: '🚀 Starting user generation (unified collection)...'
      });

      // Import UnifiedBuilderService (same as the existing job manager uses)
      const { UnifiedBuilderService } = await import('./unified-builder-service');
      
      const mongoUri = process.env.MONGODB_URI;
      if (!mongoUri) {
        throw new Error('MONGODB_URI environment variable is not set');
      }

      // Update progress: Connecting
      await SystemJob.findByIdAndUpdate(jobId, { progress: 10 });
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: 'Connecting to MongoDB with optimized settings...'
      });

      // Create and connect the builder service
      builderService = new UnifiedBuilderService(mongoUri);
      await builderService.connect();

      // Update progress: Building collection
      await SystemJob.findByIdAndUpdate(jobId, { progress: 15 });
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: 'Starting unified collection build with cursor streaming...'
      });

      // Run the unified builder service (EXACT same logic as the external job manager)
      const result = await builderService.buildUnifiedCollection(jobId);

      const executionTimeMs = Date.now() - startTime;
      const executionTimeSec = Math.round(executionTimeMs / 1000);

      if (result.success) {
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'success',
          message: `✅ User generation completed! ${result.stats.totalProcessed} users processed, ${result.stats.sfUsersEnriched} SF users enriched, ${result.stats.duplicatesSkipped} duplicates skipped. (${executionTimeSec}s)`
        });

        // Update job to completed
        await SystemJob.findByIdAndUpdate(jobId, {
          status: 'completed',
          completedAt: new Date(),
          progress: 100,
          result: {
            executionTimeMs,
            ...result.stats
          }
        });

        console.log(`✅ Generate users job ${jobId} completed successfully`);
      } else {
        throw new Error('Unified collection build failed');
      }

    } catch (error: any) {
      const executionTimeMs = Date.now() - startTime;
      
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `❌ User generation failed: ${error.message}`,
        metadata: { error: error.stack }
      });

      // Update job to failed
      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'failed',
        completedAt: new Date(),
        progress: 0,
        error: error.message,
        result: {
          executionTimeMs
        }
      });

      console.error(`❌ Generate users job ${jobId} failed:`, error);
    } finally {
      if (builderService) {
        await builderService.disconnect();
      }
    }
  }

  private async executeGenerateLoyaltyUsers(jobId: string) {
    const startTime = Date.now();
    let builderService: any = null;

    try {
      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'processing',
        startedAt: new Date(),
        progress: 5
      });

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: '🚀 Starting LOYALTY users generation (optimized)...'
      });

      const { UnifiedBuilderService } = await import('./unified-builder-service');
      const mongoUri = process.env.MONGODB_URI;
      if (!mongoUri) throw new Error('MONGODB_URI environment variable is not set');

      builderService = new UnifiedBuilderService(mongoUri);
      await builderService.connect();

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: 'Connected. Processing loyalty users with 10k batch size...'
      });

      const result = await builderService.generateLoyaltyUsers(jobId);
      const executionTimeMs = Date.now() - startTime;
      const executionTimeMin = (executionTimeMs / 1000 / 60).toFixed(1);

      if (result.success) {
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'success',
          message: `✅ Loyalty generation complete: ${result.stats.loyaltyUsers} users, ${result.stats.enriched} enriched in ${executionTimeMin} minutes`
        });

        await SystemJob.findByIdAndUpdate(jobId, {
          status: 'completed',
          completedAt: new Date(),
          progress: 100,
          result: { executionTimeMs, ...result.stats }
        });
      } else {
        throw new Error('Loyalty generation failed');
      }
    } catch (error: any) {
      const executionTimeMs = Date.now() - startTime;
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `❌ Loyalty generation failed: ${error.message}`
      });
      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'failed',
        completedAt: new Date(),
        error: error.message,
        result: { executionTimeMs }
      });
    } finally {
      if (builderService) await builderService.disconnect();
    }
  }

  private async executeGenerateNewsletterUsers(jobId: string) {
    const startTime = Date.now();
    let builderService: any = null;

    try {
      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'processing',
        startedAt: new Date(),
        progress: 5
      });

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: '🚀 Starting NEWSLETTER users generation (optimized)...'
      });

      const { UnifiedBuilderService } = await import('./unified-builder-service');
      const mongoUri = process.env.MONGODB_URI;
      if (!mongoUri) throw new Error('MONGODB_URI environment variable is not set');

      builderService = new UnifiedBuilderService(mongoUri);
      await builderService.connect();

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: 'Connected. Processing newsletter users with deduplication...'
      });

      const result = await builderService.generateNewsletterUsers(jobId);
      const executionTimeMs = Date.now() - startTime;
      const executionTimeMin = (executionTimeMs / 1000 / 60).toFixed(1);

      if (result.success) {
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'success',
          message: `✅ Newsletter generation complete: ${result.stats.newsletterUsers} users, ${result.stats.duplicatesSkipped} skipped in ${executionTimeMin} minutes`
        });

        await SystemJob.findByIdAndUpdate(jobId, {
          status: 'completed',
          completedAt: new Date(),
          progress: 100,
          result: { executionTimeMs, ...result.stats }
        });
      } else {
        throw new Error('Newsletter generation failed');
      }
    } catch (error: any) {
      const executionTimeMs = Date.now() - startTime;
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `❌ Newsletter generation failed: ${error.message}`
      });
      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'failed',
        completedAt: new Date(),
        error: error.message,
        result: { executionTimeMs }
      });
    } finally {
      if (builderService) await builderService.disconnect();
    }
  }

  private async executeRebuildProfileCache(jobId: string) {
    const startTime = Date.now();
    let builderService: any = null;

    try {
      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'processing',
        startedAt: new Date(),
        progress: 5
      });

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: '🚀 Starting SF profile cache rebuild...'
      });

      const { UnifiedBuilderService } = await import('./unified-builder-service');
      const mongoUri = process.env.MONGODB_URI;
      if (!mongoUri) throw new Error('MONGODB_URI environment variable is not set');

      builderService = new UnifiedBuilderService(mongoUri);
      await builderService.connect();

      const profileCount = await builderService.rebuildProfileCache();
      const executionTimeMs = Date.now() - startTime;
      const executionTimeSec = Math.round(executionTimeMs / 1000);

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'success',
        message: `✅ Profile cache rebuilt: ${profileCount} profiles cached in ${executionTimeSec}s`
      });

      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'completed',
        completedAt: new Date(),
        progress: 100,
        result: { executionTimeMs, profileCount }
      });
    } catch (error: any) {
      const executionTimeMs = Date.now() - startTime;
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `❌ Profile cache rebuild failed: ${error.message}`
      });
      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'failed',
        completedAt: new Date(),
        error: error.message,
        result: { executionTimeMs }
      });
    } finally {
      if (builderService) await builderService.disconnect();
    }
  }

  /**
   * Run segment recalculation job
   * Can be triggered manually or by scheduler
   */
  async runSegmentRecalculation(triggeredBy: 'scheduled' | 'manual' = 'manual'): Promise<string> {
    // Create job record
    const job = new SystemJob({
      jobType: 'segment_recalculation',
      status: 'pending',
      triggeredBy,
      scheduledFor: triggeredBy === 'scheduled' ? new Date() : undefined,
      progress: 0,
      logs: []
    });

    await job.save();
    const jobId = (job._id as any).toString();

    // Run job asynchronously
    this.executeSegmentRecalculation(jobId).catch(error => {
      console.error('Error in segment recalculation:', error);
    });

    return jobId;
  }

  /**
   * Execute the segment recalculation job
   */
  private async executeSegmentRecalculation(jobId: string) {
    const startTime = Date.now();

    try {
      // Update job to processing
      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'processing',
        startedAt: new Date(),
        progress: 10
      });

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: '🚀 Starting segment recalculation...'
      });

      // Ensure indexes are created/updated before running segment queries
      try {
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'info',
          message: '🔧 Ensuring MongoDB indexes are up to date...'
        });
        const indexResults = await mongoDBIndexService.createUserCollectionIndexes();
        const created = indexResults.filter(r => r.status === 'created').length;
        const existing = indexResults.filter(r => r.status === 'exists').length;
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'info',
          message: `✅ Index check complete: ${created} created, ${existing} already exist`
        });
      } catch (indexError: any) {
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'warning',
          message: `⚠️ Index creation warning: ${indexError.message}`
        });
      }

      // Get all active segments via storage layer with pagination
      const allSegments: any[] = [];
      const pageSize = 100;
      let skip = 0;
      let hasMore = true;
      
      while (hasMore) {
        const page = await storage.getAllSegments(pageSize, skip);
        allSegments.push(...page);
        hasMore = page.length === pageSize;
        skip += pageSize;
      }
      
      const segments = allSegments.filter(s => s.isActive !== false);
      const totalSegments = segments.length;

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: `📊 Found ${totalSegments} active segments to recalculate`
      });

      let recalculated = 0;
      let failed = 0;
      const segmentResults: any[] = [];

      // Recalculate each segment
      for (let i = 0; i < segments.length; i++) {
        const segment = segments[i];
        const progress = 10 + Math.round((i / totalSegments) * 80);
        await SystemJob.findByIdAndUpdate(jobId, { progress });

        try {
          if (segment.rules && segment.rules.length > 0) {
            const segmentStartTime = Date.now();
            const result = await mongoSegmentationService.calculateSegment(segment.rules);
            const segmentExecutionTime = Date.now() - segmentStartTime;
            
            // Update via storage layer to ensure consistency
            await storage.updateSegment(segment._id, {
              userIds: result.userIds,
              userCount: result.userCount,
              lastCalculated: new Date()
            });

            segmentResults.push({
              name: segment.name,
              userCount: result.userCount,
              executionTime: segmentExecutionTime
            });

            recalculated++;

            await this.addJobLog(jobId, {
              timestamp: new Date(),
              level: 'info',
              message: `✅ Recalculated "${segment.name}" - ${result.userCount} users in ${segmentExecutionTime}ms`
            });
          }
        } catch (error: any) {
          failed++;
          await this.addJobLog(jobId, {
            timestamp: new Date(),
            level: 'error',
            message: `❌ Failed to recalculate "${segment.name}": ${error.message}`
          });
        }
      }

      await SystemJob.findByIdAndUpdate(jobId, { progress: 90 });

      // Take snapshot for analytics after recalculation
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: '📸 Taking segment history snapshot for analytics...'
      });

      let snapshotRecorded = 0;
      try {
        const snapshotResult = await segmentHistoryService.recordAllSegmentsSnapshot();
        snapshotRecorded = snapshotResult.recorded;
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'info',
          message: `📸 Snapshot complete: ${snapshotResult.recorded} segments recorded`
        });
        if (snapshotResult.errors.length > 0) {
          await this.addJobLog(jobId, {
            timestamp: new Date(),
            level: 'warning',
            message: `⚠️ Snapshot had ${snapshotResult.errors.length} errors`
          });
        }
      } catch (snapshotError: any) {
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'warning',
          message: `⚠️ Snapshot failed: ${snapshotError.message}`
        });
      }

      await SystemJob.findByIdAndUpdate(jobId, { progress: 95 });

      const executionTimeMs = Date.now() - startTime;
      const executionTimeSec = Math.round(executionTimeMs / 1000);

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'success',
        message: `✅ Segment recalculation completed in ${executionTimeSec}s - ${recalculated} succeeded, ${failed} failed, ${snapshotRecorded} snapshots`,
        metadata: {
          totalSegments,
          recalculated,
          failed,
          snapshotRecorded,
          topSegments: segmentResults.slice(0, 5)
        }
      });

      // Update job to completed
      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'completed',
        completedAt: new Date(),
        progress: 100,
        result: {
          totalSegments,
          recalculated,
          failed,
          snapshotRecorded,
          executionTimeMs,
          segments: segmentResults
        }
      });

      console.log(`✅ Segment recalculation job ${jobId} completed successfully`);

    } catch (error: any) {
      const executionTimeMs = Date.now() - startTime;
      
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `❌ Segment recalculation failed: ${error.message}`,
        metadata: { error: error.stack }
      });

      // Update job to failed
      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'failed',
        completedAt: new Date(),
        progress: 0,
        error: error.message,
        result: {
          executionTimeMs
        }
      });

      console.error(`❌ Segment recalculation job ${jobId} failed:`, error);
    }
  }


  /**
   * Run Sitefinity newsletter users generation
   */
  async runGenerateSitefinityNewsletterUsers(triggeredBy: 'scheduled' | 'manual' = 'manual'): Promise<string> {
    const job = new SystemJob({
      jobType: 'generate_sitefinity_newsletter',
      status: 'pending',
      triggeredBy,
      scheduledFor: triggeredBy === 'scheduled' ? new Date() : undefined,
      progress: 0,
      logs: []
    });

    await job.save();
    const jobId = (job._id as any).toString();

    this.executeGenerateSitefinityNewsletter(jobId).catch(error => {
      console.error('Error in generate Sitefinity newsletter users:', error);
    });

    return jobId;
  }

  private async executeGenerateSitefinityNewsletter(jobId: string) {
    const startTime = Date.now();
    let service: any = null;

    try {
      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'processing',
        startedAt: new Date(),
        progress: 5
      });

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: '🚀 Starting SITEFINITY Newsletter users generation...'
      });

      const { SitefinityNewsletterService } = await import('./sitefinity-newsletter-service');
      const mongoUri = process.env.MONGODB_URI;
      if (!mongoUri) throw new Error('MONGODB_URI environment variable is not set');

      service = new SitefinityNewsletterService(mongoUri);
      await service.connect();

      const result = await service.generateSitefinityNewsletterUsers(jobId);

      const executionTimeMs = Date.now() - startTime;
      const executionTimeSec = Math.round(executionTimeMs / 1000);

      if (result.success) {
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'success',
          message: `✅ Sitefinity Newsletter generation completed! ${result.stats.totalUsers} users, ${result.stats.duplicatesSkipped} duplicates skipped. (${executionTimeSec}s)`
        });

        await SystemJob.findByIdAndUpdate(jobId, {
          status: 'completed',
          completedAt: new Date(),
          progress: 100,
          result: {
            executionTimeMs,
            totalUsers: result.stats.totalUsers,
            duplicatesSkipped: result.stats.duplicatesSkipped,
            invalidSkipped: result.stats.invalidSkipped,
            errors: result.stats.errors
          }
        });

        console.log(`✅ Sitefinity newsletter job ${jobId} completed successfully`);
      } else {
        throw new Error('Sitefinity newsletter generation failed');
      }

    } catch (error: any) {
      const executionTimeMs = Date.now() - startTime;
      
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `❌ Sitefinity newsletter generation failed: ${error.message}`,
        metadata: { error: error.stack }
      });

      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'failed',
        completedAt: new Date(),
        progress: 0,
        error: error.message,
        result: { executionTimeMs }
      });

      console.error(`❌ Sitefinity newsletter job ${jobId} failed:`, error);
    } finally {
      if (service) {
        await service.disconnect().catch(() => {});
      }
    }
  }

  /**
   * Add log entry to job
   */
  private async addJobLog(jobId: string, log: {
    timestamp: Date;
    level: 'info' | 'success' | 'warning' | 'error';
    message: string;
    metadata?: Record<string, any>;
  }) {
    try {
      await SystemJob.findByIdAndUpdate(jobId, {
        $push: { logs: log }
      });
    } catch (error) {
      console.error('Error adding job log:', error);
    }
  }

  /**
   * Stop all scheduled jobs (for graceful shutdown)
   */
  stopAll() {
    console.log('🛑 Stopping all scheduled jobs...');
    this.jobs.forEach((task, name) => {
      task.stop();
      console.log(`⏹️  Stopped job: ${name}`);
    });
    this.jobs.clear();
  }
}

export const scheduledJobsService = new ScheduledJobsService();
