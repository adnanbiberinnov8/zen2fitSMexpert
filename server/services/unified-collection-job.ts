import { enhancedUserAggregationService } from './enhanced-user-aggregation-service';

interface JobProgress {
  id: string;
  status: 'running' | 'completed' | 'failed';
  progress: number; // 0-100
  message: string;
  startTime: Date;
  endTime?: Date;
  result?: any;
  error?: string;
}

class UnifiedCollectionJobManager {
  private jobs = new Map<string, JobProgress>();
  private currentJobId: string | null = null;
  private isLocked = false;

  async startUnifiedCollectionJob(): Promise<{ jobId: string; message: string }> {
    // Check if a job is already running
    if (this.currentJobId && this.jobs.get(this.currentJobId)?.status === 'running') {
      return {
        jobId: this.currentJobId,
        message: 'Job already running'
      };
    }

    const jobId = `unified_${Date.now()}`;
    this.currentJobId = jobId;

    const job: JobProgress = {
      id: jobId,
      status: 'running',
      progress: 0,
      message: 'Starting unified collection generation...',
      startTime: new Date()
    };

    this.jobs.set(jobId, job);

    // Run job in background
    this.executeJob(jobId).catch(error => {
      console.error('Job execution failed:', error);
      this.updateJob(jobId, {
        status: 'failed',
        progress: 0,
        message: 'Job failed',
        error: error.message,
        endTime: new Date()
      });
    });

    return {
      jobId,
      message: 'Unified collection generation job started'
    };
  }

  async startEnhancedUnifiedCollectionJob(): Promise<{ jobId: string; message: string }> {
    // Check if a job is already running
    if (this.currentJobId && this.jobs.get(this.currentJobId)?.status === 'running') {
      return {
        jobId: this.currentJobId,
        message: 'Job already running'
      };
    }

    const jobId = `enhanced_${Date.now()}`;
    this.currentJobId = jobId;
    this.isLocked = true; // Acquire lock

    const job: JobProgress = {
      id: jobId,
      status: 'running',
      progress: 0,
      message: 'Starting enhanced 3-stage aggregation pipeline',
      startTime: new Date()
    };

    this.jobs.set(jobId, job);

    // Run enhanced job in background
    this.executeEnhancedJob(jobId).catch(error => {
      console.error('Enhanced job execution failed:', error);
      this.updateJob(jobId, {
        status: 'failed',
        progress: 0,
        message: 'Unified collection build failed',
        error: error.message,
        endTime: new Date()
      });
    });

    return {
      jobId,
      message: 'Unified collection build job started'
    };
  }

  private async executeEnhancedJob(jobId: string): Promise<void> {
    let builderService: UnifiedBuilderService | null = null;
    
    try {
      // Initial connection phase
      this.updateJob(jobId, {
        progress: 5,
        message: 'Connecting to MongoDB with optimized settings...'
      });

      // Create and connect the new builder service
      const mongoUri = process.env.MONGODB_URI;
      if (!mongoUri) {
        throw new Error('MONGODB_URI environment variable is not set');
      }

      builderService = new UnifiedBuilderService(mongoUri);
      await builderService.connect();

      this.updateJob(jobId, {
        progress: 10,
        message: 'Starting unified collection build with cursor streaming...'
      });

      // Run the new unified builder service
      const result = await builderService.buildUnifiedCollection(jobId);

      if (result.success) {
        this.updateJob(jobId, {
          status: 'completed',
          progress: 100,
          message: `Unified collection build completed! ${result.stats.totalProcessed} users processed, ${result.stats.sfUsersEnriched} SF users enriched, ${result.stats.duplicatesSkipped} duplicates skipped.`,
          result: result.stats,
          endTime: new Date()
        });
      } else {
        throw new Error('Unified collection build failed');
      }

      this.currentJobId = null;
      this.isLocked = false; // Release lock

    } catch (error) {
      this.updateJob(jobId, {
        status: 'failed',
        progress: 0,
        message: 'Unified collection build failed',
        error: error instanceof Error ? error.message : String(error),
        endTime: new Date()
      });
      this.currentJobId = null;
      this.isLocked = false;
      throw error;
    } finally {
      // Always disconnect the service
      if (builderService) {
        await builderService.disconnect();
      }
    }
  }

  private async executeJob(jobId: string): Promise<void> {
    let builderService: UnifiedBuilderService | null = null;
    
    try {
      this.updateJob(jobId, {
        progress: 10,
        message: 'Connecting to database...'
      });

      this.updateJob(jobId, {
        progress: 20,
        message: 'Fetching SF users...'
      });

      this.updateJob(jobId, {
        progress: 40,
        message: 'Fetching newsletter users...'
      });

      this.updateJob(jobId, {
        progress: 60,
        message: 'Processing duplicates...'
      });

      this.updateJob(jobId, {
        progress: 80,
        message: 'Creating unified collection...'
      });

      // Use the new unified builder service for legacy job too
      const mongoUri = process.env.MONGODB_URI;
      if (!mongoUri) {
        throw new Error('MONGODB_URI environment variable is not set');
      }

      builderService = new UnifiedBuilderService(mongoUri);
      await builderService.connect();
      
      const buildResult = await builderService.buildUnifiedCollection(jobId);
      const result = {
        totalUsers: buildResult.stats.totalProcessed,
        ...buildResult.stats
      };

      this.updateJob(jobId, {
        status: 'completed',
        progress: 100,
        message: `Successfully created unified collection with ${result.totalUsers} users`,
        result,
        endTime: new Date()
      });

      this.currentJobId = null;

    } catch (error) {
      this.updateJob(jobId, {
        status: 'failed',
        progress: 0,
        message: 'Failed to create unified collection',
        error: error instanceof Error ? error.message : String(error),
        endTime: new Date()
      });
      this.currentJobId = null;
      throw error;
    } finally {
      // Always disconnect the service
      if (builderService) {
        await builderService.disconnect();
      }
    }
  }

  private updateJob(jobId: string, updates: Partial<JobProgress>): void {
    const job = this.jobs.get(jobId);
    if (job) {
      Object.assign(job, updates);
      this.jobs.set(jobId, job);
    }
  }

  getJobStatus(jobId: string): JobProgress | null {
    return this.jobs.get(jobId) || null;
  }

  getCurrentJob(): JobProgress | null {
    // If we have a current job ID, return that job
    if (this.currentJobId) {
      return this.jobs.get(this.currentJobId) || null;
    }
    
    // If no current job ID, return the most recent job (for failed/completed jobs)
    const allJobs = Array.from(this.jobs.values()).sort((a, b) => 
      new Date(b.startTime).getTime() - new Date(a.startTime).getTime()
    );
    
    return allJobs.length > 0 ? allJobs[0] : null;
  }

  getAllJobs(): JobProgress[] {
    return Array.from(this.jobs.values()).sort((a, b) => 
      new Date(b.startTime).getTime() - new Date(a.startTime).getTime()
    );
  }

  clearCompletedJobs(): void {
    Array.from(this.jobs.entries()).forEach(([jobId, job]) => {
      if (job.status === 'completed' || job.status === 'failed') {
        this.jobs.delete(jobId);
      }
    });
  }
}

export const unifiedCollectionJobManager = new UnifiedCollectionJobManager();
export type { JobProgress };