import * as cron from 'node-cron';
import { SystemJob } from '../models/SystemJob';
import { enhancedUserAggregationService } from './enhanced-user-aggregation-service';
import { mongoSegmentationService } from './mongo-segmentation-service';
import { storage } from '../storage';
import type { ScheduledTask } from 'node-cron';

class ScheduledJobsService {
  private jobs: Map<string, ScheduledTask> = new Map();

  /**
   * Initialize all scheduled jobs
   */
  async init() {
    console.log('🕐 Initializing scheduled jobs...');
    
    // Schedule unified collection generation for 04:00 daily (before 5am)
    this.scheduleUnifiedCollectionGeneration();
    
    // Schedule segment recalculation for 06:00 daily
    this.scheduleSegmentRecalculation();
    
    console.log('✅ Scheduled jobs initialized');

    // Check for missed jobs and run them if needed
    await this.checkAndRunMissedJobs();
  }

  /**
   * Check if any scheduled jobs were missed today and run them
   */
  private async checkAndRunMissedJobs() {
    console.log('🔍 Checking for missed scheduled jobs...');
    
    try {
      const now = new Date();
      const utcHour = now.getUTCHours();
      const utcMinutes = now.getUTCMinutes();
      
      // Get start of today in UTC
      const todayUTC = new Date(Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
        0, 0, 0, 0
      ));

      // Check unified collection generation (scheduled for 04:00 UTC)
      if (utcHour > 4 || (utcHour === 4 && utcMinutes > 5)) {
        // It's past 04:05 UTC, check if job ran today
        const unifiedJobToday = await SystemJob.findOne({
          jobType: 'unified_collection_generation',
          triggeredBy: 'scheduled',
          createdAt: { $gte: todayUTC }
        });

        if (!unifiedJobToday) {
          console.log('⚠️  Missed unified collection generation job detected - running now...');
          await this.runUnifiedCollectionGeneration('scheduled');
        } else {
          console.log('✅ Unified collection generation already ran today');
        }
      }

      // Check segment recalculation (scheduled for 06:00 UTC)
      if (utcHour > 6 || (utcHour === 6 && utcMinutes > 5)) {
        // It's past 06:05 UTC, check if job ran today
        const segmentJobToday = await SystemJob.findOne({
          jobType: 'segment_recalculation',
          triggeredBy: 'scheduled',
          createdAt: { $gte: todayUTC }
        });

        if (!segmentJobToday) {
          console.log('⚠️  Missed segment recalculation job detected - running now...');
          await this.runSegmentRecalculation('scheduled');
        } else {
          console.log('✅ Segment recalculation already ran today');
        }
      }

      console.log('✅ Missed job check completed');
    } catch (error) {
      console.error('❌ Error checking for missed jobs:', error);
    }
  }

  /**
   * Schedule unified collection generation to run daily at 04:00
   */
  private scheduleUnifiedCollectionGeneration() {
    // Cron expression: 0 4 * * * = At 04:00 every day
    const task = cron.schedule('0 4 * * *', async () => {
      console.log('🕐 Scheduled unified collection generation starting...');
      await this.runUnifiedCollectionGeneration('scheduled');
    }, {
      timezone: 'UTC'
    });

    this.jobs.set('unified_collection_generation', task);
    console.log('✅ Scheduled unified collection generation for 04:00 UTC daily');
  }

  /**
   * Schedule segment recalculation to run daily at 06:00
   */
  private scheduleSegmentRecalculation() {
    // Cron expression: 0 6 * * * = At 06:00 every day
    const task = cron.schedule('0 6 * * *', async () => {
      console.log('🕐 Scheduled segment recalculation starting...');
      await this.runSegmentRecalculation('scheduled');
    }, {
      timezone: 'UTC'
    });

    this.jobs.set('segment_recalculation', task);
    console.log('✅ Scheduled segment recalculation for 06:00 UTC daily');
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

      const executionTimeMs = Date.now() - startTime;
      const executionTimeSec = Math.round(executionTimeMs / 1000);

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'success',
        message: `✅ Segment recalculation completed in ${executionTimeSec}s - ${recalculated} succeeded, ${failed} failed`,
        metadata: {
          totalSegments,
          recalculated,
          failed,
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
   * Run unified collection generation (same as "Generate Unified" button)
   * This uses the WORKING unified-collection-job manager
   */
  async runUnifiedCollectionGeneration(triggeredBy: 'scheduled' | 'manual' = 'manual'): Promise<string> {
    // Create job record
    const job = new SystemJob({
      jobType: 'unified_collection_generation',
      status: 'pending',
      triggeredBy,
      scheduledFor: triggeredBy === 'scheduled' ? new Date() : undefined,
      progress: 0,
      logs: []
    });

    await job.save();
    const jobId = (job._id as any).toString();

    // Run job asynchronously
    this.executeUnifiedCollectionGeneration(jobId).catch(error => {
      console.error('Error in unified collection generation:', error);
    });

    return jobId;
  }

  /**
   * Execute the unified collection generation job
   * Calls enhanced aggregation service directly with log callbacks
   */
  private async executeUnifiedCollectionGeneration(jobId: string) {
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
        message: '🚀 Starting unified collection generation...'
      });

      // Call enhanced aggregation service directly with progress callbacks
      const result = await enhancedUserAggregationService.createEnhancedUnifiedCollection({
        onProgress: async (progress: number, message: string) => {
          await SystemJob.findByIdAndUpdate(jobId, { progress });
          await this.addJobLog(jobId, {
            timestamp: new Date(),
            level: 'info',
            message: `📊 ${message}`
          });
        },
        onLog: async (message: string, level: 'info' | 'success' | 'warning' | 'error' = 'info') => {
          await this.addJobLog(jobId, {
            timestamp: new Date(),
            level,
            message
          });
        }
      });

      const executionTimeMs = Date.now() - startTime;
      const executionTimeSec = Math.round(executionTimeMs / 1000);

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'success',
        message: `✅ Unified collection generation completed successfully in ${executionTimeSec}s`,
        metadata: {
          totalUsers: result.totalUsers,
          sfUsers: result.loyaltyUsers,
          newsletterUsers: result.newsletterUsers,
          profilesEnriched: result.profilesEnriched,
          duplicatesSkipped: result.duplicatesSkipped
        }
      });

      // Update job to completed
      await SystemJob.findByIdAndUpdate(jobId, {
        status: 'completed',
        completedAt: new Date(),
        progress: 100,
        result: {
          totalUsers: result.totalUsers,
          sfUsers: result.loyaltyUsers,
          newsletterUsers: result.newsletterUsers,
          executionTimeMs,
          profilesEnriched: result.profilesEnriched,
          duplicatesSkipped: result.duplicatesSkipped
        }
      });

      console.log(`✅ Unified collection generation job ${jobId} completed successfully`);

    } catch (error: any) {
      const executionTimeMs = Date.now() - startTime;
      
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `❌ Unified collection generation failed: ${error.message}`,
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

      console.error(`❌ Unified collection generation job ${jobId} failed:`, error);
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
