import * as cron from 'node-cron';
import { db } from '../db';
import {
  systemJobsTable,
  segmentsTable,
  segmentHistoryTable,
  cartsTable,
  exportJobsTable,
  usersTable,
  systemSettingsTable,
} from '@shared/pg-schema';
import { eq, and, lt, lte, sql, inArray } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { segmentationService } from './segmentation-service.js';
import { segmentHistoryService } from './segment-history-service';
import { desc, count } from 'drizzle-orm';
import type { ScheduledTask } from 'node-cron';

type LogEntry = {
  timestamp: Date;
  level: 'info' | 'success' | 'warning' | 'error';
  message: string;
  metadata?: Record<string, any>;
};

class ScheduledJobsService {
  private jobs: Map<string, ScheduledTask> = new Map();

  /**
   * Initialize all scheduled jobs
   */
  init() {
    console.log('Initializing scheduled jobs...');

    // Schedule full segment recalculation (ALL segments daily at 05:20 UTC)
    this.scheduleFullSegmentRecalculationDaily();

    // Schedule interval-based segment recalculation (5min, 1hour)
    this.scheduleSegmentRecalculation5Min();
    this.scheduleSegmentRecalculation1Hour();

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

    // Schedule segment history snapshots (daily at 05:45 UTC after segment recalculation)
    this.scheduleSegmentHistorySnapshot();

    // Schedule daily ActiveCampaign exports for flagged segments (06:00 UTC after segment recalculation)
    this.scheduleDailyActiveCampaignExports();

    // Schedule daily Instagram token refresh (04:00 UTC)
    this.scheduleInstagramTokenRefresh();

    console.log('Scheduled jobs initialized');
  }

  /**
   * Schedule daily ActiveCampaign exports for flagged segments
   * Runs at 06:00 UTC after segment recalculation (05:20) and history snapshot (05:45)
   */
  private scheduleDailyActiveCampaignExports() {
    const task = cron.schedule('0 6 * * *', async () => {
      console.log('Starting daily ActiveCampaign exports for flagged segments...');
      await this.runDailyActiveCampaignExports();
    }, { timezone: 'UTC' });

    this.jobs.set('daily_activecampaign_export', task);
    console.log('Scheduled daily ActiveCampaign exports for 06:00 UTC');
  }

  /**
   * Run daily ActiveCampaign exports for all segments with dailyActiveCampaignExport flag
   */
  private async runDailyActiveCampaignExports() {
    try {
      const { activeCampaignService } = await import('./activecampaign-service.js');
      const { validateAndFormatPhone } = await import('./phone-validator.js');

      // Find all active segments with daily export flag enabled
      const segments = await db.select()
        .from(segmentsTable)
        .where(and(
          eq(segmentsTable.isActive, true),
          eq(segmentsTable.dailyActiveCampaignExport, true)
        ));

      if (segments.length === 0) {
        console.log('No segments flagged for daily ActiveCampaign export');
        return;
      }

      console.log(`Found ${segments.length} segments flagged for daily ActiveCampaign export`);

      for (const segment of segments) {
        try {
          // Check for recent export jobs to prevent duplicates (within last 5 minutes)
          const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);
          const recentJobs = await db.select()
            .from(exportJobsTable)
            .where(and(
              eq(exportJobsTable.segmentId, segment.id),
              lte(fiveMinutesAgo, exportJobsTable.createdAt),
              inArray(exportJobsTable.status, ['pending', 'processing'])
            ))
            .limit(1);

          if (recentJobs.length > 0) {
            console.log(`Skipping export for segment: ${segment.name} - already has a recent job in progress`);
            continue;
          }

          console.log(`Starting export for segment: ${segment.name} (${segment.id})`);

          // Create export job
          const jobId = nanoid();
          const [job] = await db.insert(exportJobsTable).values({
            id: jobId,
            segmentId: segment.id,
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
            }] as any,
            failedContactDetails: [] as any,
          }).returning();

          // Process export with proper error handling
          try {
            await this.processActiveCampaignExport(segment, job, activeCampaignService, validateAndFormatPhone);
          } catch (exportError: any) {
            console.error(`Export processing error for ${segment.name}:`, exportError.message);
            const currentJob = await db.select().from(exportJobsTable).where(eq(exportJobsTable.id, jobId));
            if (currentJob[0]) {
              const logs = (currentJob[0].logs as any[]) || [];
              logs.push({
                timestamp: new Date(),
                level: 'error',
                message: `Export processing failed: ${exportError.message}`
              });
              await db.update(exportJobsTable)
                .set({ status: 'failed', logs: logs as any, updatedAt: new Date() })
                .where(eq(exportJobsTable.id, jobId));
            }
          }

        } catch (error: any) {
          console.error(`Error starting export for segment ${segment.name}:`, error.message);
        }
      }

    } catch (error: any) {
      console.error('Error running daily ActiveCampaign exports:', error.message);
    }
  }

  /**
   * Process ActiveCampaign export for a segment (background task)
   */
  private async processActiveCampaignExport(
    segment: any,
    job: any,
    activeCampaignService: any,
    validateAndFormatPhone: any
  ) {
    const jobId = job.id;
    let jobLogs = (job.logs as any[]) || [];
    let processedContacts = 0;
    let successfulContacts = 0;
    let failedContacts = 0;
    let failedContactDetails: any[] = (job.failedContactDetails as any[]) || [];

    try {
      let userIdsToExport: string[] = [];

      // Standard segment - recalculate using rules
      console.log(`Recalculating segment ${segment.name} before export...`);
      const segmentResult = await segmentationService.calculateSegment(segment.rules || []);
      userIdsToExport = segmentResult.userIds || [];

      // Guard against empty segments
      if (userIdsToExport.length === 0) {
        console.log(`Segment ${segment.name} has no users, skipping export`);
        jobLogs.push({
          timestamp: new Date(),
          level: 'info',
          message: 'Segment has no users to export'
        });
        await db.update(exportJobsTable)
          .set({ status: 'completed', totalContacts: 0, logs: jobLogs as any, updatedAt: new Date() })
          .where(eq(exportJobsTable.id, jobId));
        return;
      }

      // Get user data directly from usersTable
      const limitToUse = Math.min(userIdsToExport.length, 100000);
      const batchIds = userIdsToExport.slice(0, limitToUse);
      const users = await this.fetchUsersByIds(batchIds);

      const totalContacts = users.length;
      jobLogs.push({
        timestamp: new Date(),
        level: 'info',
        message: `Found ${totalContacts} contacts to export`
      });
      await db.update(exportJobsTable)
        .set({ totalContacts, status: 'processing', logs: jobLogs as any, updatedAt: new Date() })
        .where(eq(exportJobsTable.id, jobId));

      // Process contacts in batches
      const BATCH_SIZE = 50;
      for (let i = 0; i < users.length; i += BATCH_SIZE) {
        const batch = users.slice(i, i + BATCH_SIZE);

        for (const user of batch) {
          try {
            const profile = (user.profile as any) || {};
            const metadata = (user.metadata as any) || {};
            const customFields = (user.customFields as any) || metadata.customFields || {};
            const rawSFData = (user.rawSFData as any) || {};
            const sitefinityProfile = rawSFData.sitefinityProfile || {};
            const profileData = sitefinityProfile.profileData || {};

            const userCountry = user.country || customFields.country || sitefinityProfile.country || profile.country || profileData.country;
            const rawPhone = (user.phone && user.phone.trim()) ? user.phone : '';
            const phoneValidation = validateAndFormatPhone(rawPhone, userCountry);
            const validatedPhone = phoneValidation?.valid ? phoneValidation.formatted : '';

            const contactData = {
              email: user.email,
              firstName: profile.firstName || user.firstName || '',
              lastName: profile.lastName || user.lastName || '',
              phone: validatedPhone
            };

            await activeCampaignService.createOrUpdateContact(contactData);
            successfulContacts++;

          } catch (error: any) {
            failedContacts++;
            failedContactDetails.push({
              email: user.email || 'unknown',
              error: error.message
            });
          }

          processedContacts++;
        }

        // Update progress
        const progress = Math.round((processedContacts / totalContacts) * 100);
        await db.update(exportJobsTable)
          .set({
            processedContacts,
            successfulContacts,
            failedContacts,
            failedContactDetails: failedContactDetails as any,
            progress,
            updatedAt: new Date(),
          })
          .where(eq(exportJobsTable.id, jobId));

        // Rate limiting delay
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      // Mark job as complete
      jobLogs.push({
        timestamp: new Date(),
        level: 'info',
        message: `Export completed: ${successfulContacts} successful, ${failedContacts} failed`
      });
      await db.update(exportJobsTable)
        .set({
          status: 'completed',
          processedContacts,
          successfulContacts,
          failedContacts,
          failedContactDetails: failedContactDetails as any,
          logs: jobLogs as any,
          completedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(exportJobsTable.id, jobId));

      // Update last export timestamp on segment
      await db.update(segmentsTable)
        .set({ lastActiveCampaignExport: new Date(), updatedAt: new Date() })
        .where(eq(segmentsTable.id, segment.id));

      console.log(`Completed daily export for segment ${segment.name}: ${successfulContacts}/${totalContacts} contacts`);

    } catch (error: any) {
      jobLogs.push({
        timestamp: new Date(),
        level: 'error',
        message: `Export failed: ${error.message}`
      });
      await db.update(exportJobsTable)
        .set({ status: 'failed', logs: jobLogs as any, updatedAt: new Date() })
        .where(eq(exportJobsTable.id, jobId));
      console.error(`Daily export failed for segment ${segment.name}:`, error.message);
    }
  }

  /**
   * Fetch users by IDs in batches from usersTable
   */
  private async fetchUsersByIds(userIds: string[]): Promise<any[]> {
    if (userIds.length === 0) return [];
    const BATCH_SIZE = 5000;
    const allUsers: any[] = [];

    for (let i = 0; i < userIds.length; i += BATCH_SIZE) {
      const batch = userIds.slice(i, i + BATCH_SIZE);
      const users = await db.select()
        .from(usersTable)
        .where(inArray(usersTable.id, batch));
      allUsers.push(...users);
    }

    return allUsers;
  }

  /**
   * Schedule segment history snapshots to run daily at 05:45 UTC
   * This runs AFTER segment recalculation (05:20) to capture accurate counts
   */
  private scheduleSegmentHistorySnapshot() {
    const task = cron.schedule('45 5 * * *', async () => {
      console.log('Taking daily segment history snapshot...');
      try {
        const result = await segmentHistoryService.recordAllSegmentsSnapshot();
        console.log(`Segment history snapshot completed: ${result.recorded} segments recorded`);
        if (result.errors.length > 0) {
          console.warn(`Segment history snapshot had ${result.errors.length} errors:`, result.errors);
        }
      } catch (error: any) {
        console.error('Error in segment history snapshot:', error.message);
      }
    }, { timezone: 'UTC' });

    this.jobs.set('segment_history_snapshot', task);
    console.log('Scheduled daily segment history snapshot for 05:45 UTC');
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
    console.log('Scheduled abandoned cart check every 15 minutes');
  }

  /**
   * Process and mark abandoned carts
   * Finds carts with status 'active' that haven't been updated in 1 hour
   */
  private async processAbandonedCarts() {
    try {
      // 1 hour ago
      const cutoffTime = new Date(Date.now() - 60 * 60 * 1000);

      const result = await db.update(cartsTable)
        .set({ status: 'abandoned', updatedAt: new Date() })
        .where(and(
          eq(cartsTable.status, 'active'),
          lt(cartsTable.updatedAt, cutoffTime)
        ))
        .returning({ id: cartsTable.id });

      if (result.length > 0) {
        console.log(`Abandoned cart check: ${result.length} carts marked as abandoned`);
      }
    } catch (error: any) {
      console.error('Error processing abandoned carts:', error.message);
    }
  }

  /**
   * Manually run abandoned cart check
   * Returns the number of carts marked as abandoned
   */
  async runAbandonedCartCheck(): Promise<{ markedAbandoned: number }> {
    try {
      const cutoffTime = new Date(Date.now() - 60 * 60 * 1000);

      const result = await db.update(cartsTable)
        .set({ status: 'abandoned', updatedAt: new Date() })
        .where(and(
          eq(cartsTable.status, 'active'),
          lt(cartsTable.updatedAt, cutoffTime)
        ))
        .returning({ id: cartsTable.id });

      console.log(`Manual abandoned cart check: ${result.length} carts marked as abandoned`);
      return { markedAbandoned: result.length };
    } catch (error: any) {
      console.error('Error in manual abandoned cart check:', error.message);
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
    console.log('Scheduled workflow message processing every minute');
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
    console.log('Scheduled segment entry processing every 5 minutes');
  }

  /**
   * Process new segment entries and trigger workflows
   */
  private async processSegmentEntries() {
    try {
      const { workflowService } = await import('./workflow-service.js');
      const result = await workflowService.processSegmentEntries();

      if (result.processed > 0 || result.errors > 0) {
        console.log(`Segment entry processing: ${result.processed} workflows triggered, ${result.errors} errors`);
      }
    } catch (error: any) {
      console.error('Error processing segment entries:', error.message);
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
    console.log('Scheduled segment exit check every 10 minutes');
  }

  /**
   * Check for users who have left segments and cancel after grace period
   */
  private async processSegmentExits() {
    try {
      console.log('Running segment exit check...');
      const { workflowService } = await import('./workflow-service.js');
      const result = await workflowService.processSegmentExits();

      console.log(`Segment exit check: ${result.checked} checked, ${result.exited} exited, ${result.cancelled} cancelled`);
    } catch (error: any) {
      console.error('Error processing segment exits:', error.message);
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
    console.log('Scheduled pixel queue processing every 5 seconds');
  }

  /**
   * Process pending pixel queue items in batches
   */
  private async processPixelQueue() {
    try {
      const { pixelQueueService } = await import('./pixel-queue-service.js');
      const result = await pixelQueueService.processBatch();

      if (result.processed > 0) {
        console.log(`Pixel queue: ${result.succeeded} succeeded, ${result.failed} failed out of ${result.processed} processed`);
      }
    } catch (error: any) {
      console.error('Error processing pixel queue:', error.message);
    }
  }

  /**
   * Process pending workflow messages
   */
  private async processWorkflowMessages() {
    try {
      const { workflowService } = await import('./workflow-service.js');
      const { sendTemplateEmail } = await import('./sendgrid.js');

      const pendingMessages = await workflowService.getPendingMessages(50);

      if (pendingMessages.length === 0) {
        return;
      }

      console.log(`[Scheduler] Processing ${pendingMessages.length} workflow messages...`);

      // Load brand settings for default sender
      let brandFromEmail = 'no-reply@example.com';
      let brandFromName = 'Brand';
      try {
        const [brandRow] = await db.select().from(systemSettingsTable).where(eq(systemSettingsTable.key, 'brand')).limit(1);
        if (brandRow?.value && typeof brandRow.value === 'object') {
          const bv = brandRow.value as Record<string, string>;
          if (bv.fromEmail) brandFromEmail = bv.fromEmail;
          if (bv.fromName) brandFromName = bv.fromName;
        }
      } catch {}
      const DEFAULT_FROM_EMAIL = brandFromEmail;
      const DEFAULT_FROM_NAME = brandFromName;

      // Cache workflow settings to avoid repeated DB queries
      const workflowCache: Record<string, { fromEmail?: string; fromName?: string }> = {};

      let sentCount = 0;
      let failedCount = 0;
      for (const message of pendingMessages) {
        try {
          // First, atomically claim the message to prevent race conditions
          const claimed = await workflowService.claimMessage(message.id);
          if (!claimed) {
            console.log(`[Scheduler] Message ${message.id} already claimed, skipping`);
            continue;
          }

          // Get workflow settings (cached)
          if (!workflowCache[message.workflowId]) {
            const workflows = await db.select()
              .from(segmentsTable) // workflowService handles its own queries; we use cached version
              .limit(0); // placeholder - actual workflow lookup via workflowService
            // Use workflowService for lookup instead
            try {
              const { workflowsTable } = await import('@shared/pg-schema');
              const wfRows = await db.select().from(workflowsTable).where(eq(workflowsTable.id, message.workflowId));
              const workflow = wfRows[0] as any;
              workflowCache[message.workflowId] = {
                fromEmail: workflow?.fromEmail,
                fromName: workflow?.fromName,
              };
            } catch {
              workflowCache[message.workflowId] = {};
            }
          }
          const workflowSettings = workflowCache[message.workflowId];

          // Use workflow settings if available, otherwise use defaults
          const fromEmail = workflowSettings.fromEmail || DEFAULT_FROM_EMAIL;
          const fromName = workflowSettings.fromName || DEFAULT_FROM_NAME;

          console.log(`[Scheduler] Sending workflow email: to=${message.userEmail}, from=${fromEmail}, templateId=${message.sendgridTemplateId}, stepIndex=${message.stepIndex}, workflowId=${message.workflowId}`);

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
            await workflowService.markMessageSent(message.id, result.messageId);
            console.log(`[Scheduler] Sent workflow message to ${message.userEmail} (messageId: ${result.messageId})`);
            sentCount++;
          } else {
            await workflowService.markMessageFailed(message.id, result.error || 'Unknown error');
            console.error(`[Scheduler] FAILED to send workflow message: to=${message.userEmail}, stepIndex=${message.stepIndex}, workflowId=${message.workflowId}, error=${result.error}`);
            failedCount++;
          }
        } catch (error: any) {
          await workflowService.markMessageFailed(message.id, error.message);
          console.error(`[Scheduler] ERROR sending workflow message: to=${message.userEmail}, stepIndex=${message.stepIndex}, workflowId=${message.workflowId}, error=${error.message}`, error.stack);
          failedCount++;
        }
      }

      console.log(`[Scheduler] Workflow messages processed: ${sentCount} sent, ${failedCount} failed, ${pendingMessages.length} total checked`);
    } catch (error: any) {
      console.error('Error processing workflow messages:', error.message);
    }
  }

  /**
   * Schedule full segment recalculation to run daily at 05:20 UTC
   * This recalculates ALL segments (not just those with 'daily' interval)
   */
  private scheduleFullSegmentRecalculationDaily() {
    const task = cron.schedule('20 5 * * *', async () => {
      console.log('Scheduled full segment recalculation (ALL segments) starting...');
      await this.runSegmentRecalculation('scheduled');
    }, {
      timezone: 'UTC'
    });

    this.jobs.set('segment_recalculation_daily', task);
    console.log('Scheduled daily segment recalculation (ALL segments) for 05:20 UTC');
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
    console.log('Scheduled 5-minute segment recalculation');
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
    console.log('Scheduled hourly segment recalculation');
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
      // Find segments with the specified refresh interval
      const segments = await db.select()
        .from(segmentsTable)
        .where(and(
          eq(segmentsTable.isActive, true),
          eq(segmentsTable.refreshInterval, interval)
        ));

      if (segments.length === 0) {
        return;
      }

      // For 5min and 1hour intervals, execute silently without creating SystemJob records
      const isFrequentInterval = interval === '5min' || interval === '1hour';

      let jobId: string | null = null;

      if (!isFrequentInterval) {
        // Create a SystemJob record only for daily/manual recalculations
        jobId = nanoid();
        await db.insert(systemJobsTable).values({
          id: jobId,
          jobType: 'segment_recalculation',
          status: 'processing',
          progress: 0,
          logs: [{
            timestamp: new Date(),
            level: 'info',
            message: `Starting ${interval} segment recalculation for ${segments.length} segments`
          }] as any,
        });
      }

      console.log(`Recalculating ${segments.length} segments with ${interval} interval...`);

      let processed = 0;
      let errors: string[] = [];

      for (const segment of segments) {
        try {
          const result = await segmentationService.calculateSegment(segment.rules as any[] || []);

          // Update the segment with the new user count
          await db.update(segmentsTable)
            .set({
              userCount: result.userCount,
              lastCalculated: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(segmentsTable.id, segment.id));

          console.log(`Recalculated segment ${segment.name}: ${result.userCount} users`);
          processed++;

          // Capture snapshot after each recalculation
          try {
            await segmentHistoryService.recordSnapshotAfterRecalculation({
              segmentId: segment.id,
              segmentName: segment.name,
              userCount: result.userCount,
              userIds: result.userIds,
            });
          } catch (snapshotErr: any) {
            console.warn(`Failed to record snapshot for ${segment.name}:`, snapshotErr.message);
          }

          // Update job progress (only if we created a job record)
          if (jobId) {
            const currentJob = await db.select().from(systemJobsTable).where(eq(systemJobsTable.id, jobId));
            if (currentJob[0]) {
              const currentLogs = (currentJob[0].logs as any[]) || [];
              currentLogs.push({
                timestamp: new Date(),
                level: 'info',
                message: `Recalculated ${segment.name}: ${result.userCount} users`
              });
              await db.update(systemJobsTable)
                .set({
                  progress: Math.round((processed / segments.length) * 100),
                  logs: currentLogs as any,
                  updatedAt: new Date(),
                })
                .where(eq(systemJobsTable.id, jobId));
            }
          }
        } catch (error: any) {
          console.error(`Error recalculating segment ${segment.name}:`, error.message);
          errors.push(`${segment.name}: ${error.message}`);
        }
      }

      // Mark job as completed (only if we created a job record)
      if (jobId) {
        const currentJob = await db.select().from(systemJobsTable).where(eq(systemJobsTable.id, jobId));
        if (currentJob[0]) {
          const currentLogs = (currentJob[0].logs as any[]) || [];
          currentLogs.push({
            timestamp: new Date(),
            level: 'info',
            message: `Completed ${interval} segment recalculation: ${processed} segments processed`
          });
          await db.update(systemJobsTable)
            .set({
              status: 'completed',
              progress: 100,
              completedAt: new Date(),
              result: {
                segmentsProcessed: processed,
                errors: errors.length,
                interval
              } as any,
              logs: currentLogs as any,
              updatedAt: new Date(),
            })
            .where(eq(systemJobsTable.id, jobId));
        }
      }

      console.log(`Completed ${interval} segment recalculation for ${segments.length} segments`);
      return jobId || undefined;
    } catch (error: any) {
      console.error(`Error in ${interval} segment recalculation:`, error.message);
    }
  }

  /**
   * Run segment recalculation job
   * Can be triggered manually or by scheduler
   */
  async runSegmentRecalculation(triggeredBy: 'scheduled' | 'manual' = 'manual'): Promise<string> {
    const jobId = nanoid();
    await db.insert(systemJobsTable).values({
      id: jobId,
      jobType: 'segment_recalculation',
      status: 'pending',
      progress: 0,
      logs: [] as any,
    });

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
      await db.update(systemJobsTable)
        .set({ status: 'processing', startedAt: new Date(), progress: 10, updatedAt: new Date() })
        .where(eq(systemJobsTable.id, jobId));

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: 'Starting segment recalculation...'
      });

      // Get all active segments directly from Drizzle
      const segments = await db.select().from(segmentsTable).where(sql`${segmentsTable.isActive} IS NOT FALSE`);
      const totalSegments = segments.length;

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: `Found ${totalSegments} active segments to recalculate`
      });

      let recalculated = 0;
      let failed = 0;
      const segmentResults: any[] = [];

      // Recalculate each segment
      for (let i = 0; i < segments.length; i++) {
        const segment = segments[i];
        const progress = 10 + Math.round((i / totalSegments) * 80);
        await db.update(systemJobsTable)
          .set({ progress, updatedAt: new Date() })
          .where(eq(systemJobsTable.id, jobId));

        try {
          if (segment.rules && (segment.rules as any[]).length > 0) {
            const segmentStartTime = Date.now();
            const result = await segmentationService.calculateSegment(segment.rules as any[]);
            const segmentExecutionTime = Date.now() - segmentStartTime;

            // Update segment directly via Drizzle
            await db.update(segmentsTable).set({
              userIds: result.userIds,
              userCount: result.userCount,
              lastCalculated: new Date(),
              updatedAt: new Date(),
            }).where(eq(segmentsTable.id, segment.id));

            segmentResults.push({
              name: segment.name,
              userCount: result.userCount,
              executionTime: segmentExecutionTime
            });

            recalculated++;

            await this.addJobLog(jobId, {
              timestamp: new Date(),
              level: 'info',
              message: `Recalculated "${segment.name}" - ${result.userCount} users in ${segmentExecutionTime}ms`
            });
          }
        } catch (error: any) {
          failed++;
          await this.addJobLog(jobId, {
            timestamp: new Date(),
            level: 'error',
            message: `Failed to recalculate "${segment.name}": ${error.message}`
          });
        }
      }

      await db.update(systemJobsTable)
        .set({ progress: 90, updatedAt: new Date() })
        .where(eq(systemJobsTable.id, jobId));

      // Take snapshot for analytics after recalculation
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'info',
        message: 'Taking segment history snapshot for analytics...'
      });

      let snapshotRecorded = 0;
      try {
        const snapshotResult = await segmentHistoryService.recordAllSegmentsSnapshot();
        snapshotRecorded = snapshotResult.recorded;
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'info',
          message: `Snapshot complete: ${snapshotResult.recorded} segments recorded`
        });
        if (snapshotResult.errors.length > 0) {
          await this.addJobLog(jobId, {
            timestamp: new Date(),
            level: 'warning',
            message: `Snapshot had ${snapshotResult.errors.length} errors`
          });
        }
      } catch (snapshotError: any) {
        await this.addJobLog(jobId, {
          timestamp: new Date(),
          level: 'warning',
          message: `Snapshot failed: ${snapshotError.message}`
        });
      }

      await db.update(systemJobsTable)
        .set({ progress: 95, updatedAt: new Date() })
        .where(eq(systemJobsTable.id, jobId));

      const executionTimeMs = Date.now() - startTime;
      const executionTimeSec = Math.round(executionTimeMs / 1000);

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'success',
        message: `Segment recalculation completed in ${executionTimeSec}s - ${recalculated} succeeded, ${failed} failed, ${snapshotRecorded} snapshots`,
        metadata: {
          totalSegments,
          recalculated,
          failed,
          snapshotRecorded,
          topSegments: segmentResults.slice(0, 5)
        }
      });

      // Update job to completed
      await db.update(systemJobsTable)
        .set({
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
          } as any,
          updatedAt: new Date(),
        })
        .where(eq(systemJobsTable.id, jobId));

      console.log(`Segment recalculation job ${jobId} completed successfully`);

    } catch (error: any) {
      const executionTimeMs = Date.now() - startTime;

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `Segment recalculation failed: ${error.message}`,
        metadata: { error: error.stack }
      });

      // Update job to failed
      await db.update(systemJobsTable)
        .set({
          status: 'failed',
          completedAt: new Date(),
          progress: 0,
          error: error.message,
          result: { executionTimeMs } as any,
          updatedAt: new Date(),
        })
        .where(eq(systemJobsTable.id, jobId));

      console.error(`Segment recalculation job ${jobId} failed:`, error);
    }
  }

  /**
   * Add log entry to job
   */
  private async addJobLog(jobId: string, log: LogEntry) {
    try {
      const rows = await db.select({ logs: systemJobsTable.logs })
        .from(systemJobsTable)
        .where(eq(systemJobsTable.id, jobId));

      if (rows[0]) {
        const currentLogs = (rows[0].logs as any[]) || [];
        currentLogs.push(log);
        await db.update(systemJobsTable)
          .set({ logs: currentLogs as any, updatedAt: new Date() })
          .where(eq(systemJobsTable.id, jobId));
      }
    } catch (error) {
      console.error('Error adding job log:', error);
    }
  }

  /**
   * Stop all scheduled jobs (for graceful shutdown)
   */
  stopAll() {
    console.log('Stopping all scheduled jobs...');
    this.jobs.forEach((task, name) => {
      task.stop();
      console.log(`Stopped job: ${name}`);
    });
    this.jobs.clear();
  }

  private scheduleInstagramTokenRefresh() {
    const task = cron.schedule('0 4 * * *', async () => {
      console.log('Starting daily Instagram token refresh...');
      try {
        const { instagramService } = await import('./instagram-service.js');
        await instagramService.refreshExpiringTokens();
        console.log('Instagram token refresh completed');
      } catch (error) {
        console.error('Instagram token refresh failed:', error);
      }
    }, { timezone: 'UTC' });
    this.jobs.set('instagram-token-refresh', task);
    console.log('Scheduled daily Instagram token refresh for 04:00 UTC');
  }
}

export const scheduledJobsService = new ScheduledJobsService();
