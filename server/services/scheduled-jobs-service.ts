import * as cron from 'node-cron';
import { SystemJob } from '../models/SystemJob';
import { enhancedUserAggregationService } from './enhanced-user-aggregation-service';
import type { ScheduledTask } from 'node-cron';

class ScheduledJobsService {
  private jobs: Map<string, ScheduledTask> = new Map();

  /**
   * Initialize all scheduled jobs
   */
  init() {
    console.log('🕐 Initializing scheduled jobs...');
    
    // Schedule all_users_v2 generation for 05:00 daily
    this.scheduleAllUsersV2Generation();
    
    console.log('✅ Scheduled jobs initialized');
  }

  /**
   * Schedule all_users_v2 generation to run daily at 05:00
   */
  private scheduleAllUsersV2Generation() {
    // Cron expression: 0 5 * * * = At 05:00 every day
    const task = cron.schedule('0 5 * * *', async () => {
      console.log('🕐 Scheduled all_users_v2 generation starting...');
      await this.runAllUsersV2Generation('scheduled');
    }, {
      timezone: 'UTC'
    });

    this.jobs.set('all_users_v2_generation', task);
    console.log('✅ Scheduled all_users_v2 generation for 05:00 UTC daily');
  }

  /**
   * Run all_users_v2 generation job
   * Can be triggered manually or by scheduler
   */
  async runAllUsersV2Generation(triggeredBy: 'scheduled' | 'manual' = 'manual'): Promise<string> {
    // Create job record
    const job = new SystemJob({
      jobType: 'all_users_v2_generation',
      status: 'pending',
      triggeredBy,
      scheduledFor: triggeredBy === 'scheduled' ? new Date() : undefined,
      progress: 0,
      logs: []
    });

    await job.save();
    const jobId = (job._id as any).toString();

    // Run job asynchronously
    this.executeAllUsersV2Generation(jobId).catch(error => {
      console.error('Error in all_users_v2 generation:', error);
    });

    return jobId;
  }

  /**
   * Execute the all_users_v2 generation job
   */
  private async executeAllUsersV2Generation(jobId: string) {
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
        message: '🚀 Starting all_users_v2 collection generation...'
      });

      // Run the aggregation
      await SystemJob.findByIdAndUpdate(jobId, { progress: 20 });
      
      const result = await enhancedUserAggregationService.createEnhancedUnifiedCollection();
      
      await SystemJob.findByIdAndUpdate(jobId, { progress: 90 });

      const executionTimeMs = Date.now() - startTime;
      const executionTimeSec = Math.round(executionTimeMs / 1000);

      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'success',
        message: `✅ all_users_v2 generation completed successfully in ${executionTimeSec}s`,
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

      console.log(`✅ all_users_v2 generation job ${jobId} completed successfully`);

    } catch (error: any) {
      const executionTimeMs = Date.now() - startTime;
      
      await this.addJobLog(jobId, {
        timestamp: new Date(),
        level: 'error',
        message: `❌ all_users_v2 generation failed: ${error.message}`,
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

      console.error(`❌ all_users_v2 generation job ${jobId} failed:`, error);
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
