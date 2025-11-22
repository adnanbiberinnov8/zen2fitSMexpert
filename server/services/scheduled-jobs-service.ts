import * as cron from 'node-cron';
import { SystemJob } from '../models/SystemJob';
import { mongoSegmentationService } from './mongo-segmentation-service';
import { storage } from '../storage';
import type { ScheduledTask } from 'node-cron';

class ScheduledJobsService {
  private jobs: Map<string, ScheduledTask> = new Map();

  /**
   * Initialize all scheduled jobs
   */
  init() {
    console.log('🕐 Initializing scheduled jobs...');
    
    // Schedule segment recalculation for 06:00 daily
    this.scheduleSegmentRecalculation();
    
    console.log('✅ Scheduled jobs initialized');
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
   * Run generate users job (wraps existing unified collection job manager)
   * Can be triggered manually or by scheduler
   */
  async runGenerateUsers(triggeredBy: 'scheduled' | 'manual' = 'manual'): Promise<string> {
    // Create job record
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

    // Run job asynchronously
    this.executeGenerateUsers(jobId).catch(error => {
      console.error('Error in generate users:', error);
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
      // Always disconnect the service
      if (builderService) {
        await builderService.disconnect();
      }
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
