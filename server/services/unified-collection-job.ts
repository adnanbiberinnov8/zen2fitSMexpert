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

  private async executeJob(jobId: string): Promise<void> {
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

      const result = await Promise.race([
        enhancedUserAggregationService.createUnifiedAllUsersCollection(),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Unified collection creation timed out after 60 seconds')), 60000)
        )
      ]);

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
    if (!this.currentJobId) return null;
    return this.jobs.get(this.currentJobId) || null;
  }

  getAllJobs(): JobProgress[] {
    return Array.from(this.jobs.values()).sort((a, b) => 
      new Date(b.startTime).getTime() - new Date(a.startTime).getTime()
    );
  }

  clearCompletedJobs(): void {
    for (const [jobId, job] of this.jobs.entries()) {
      if (job.status === 'completed' || job.status === 'failed') {
        this.jobs.delete(jobId);
      }
    }
  }
}

export const unifiedCollectionJobManager = new UnifiedCollectionJobManager();
export type { JobProgress };