import { enhancedMongoUserService } from './enhanced-mongo-user-service';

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
    this.isLocked = true;

    const job: JobProgress = {
      id: jobId,
      status: 'running',
      progress: 0,
      message: 'Starting aggregation script to create all_users collection',
      startTime: new Date()
    };

    this.jobs.set(jobId, job);

    // Run job in background
    this.executeJob(jobId).catch(error => {
      console.error('Job execution failed:', error);
      this.updateJob(jobId, {
        status: 'failed',
        progress: 0,
        message: 'Failed to create aggregation',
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
      console.log('🔄 Starting aggregation script to create all_users collection');
      
      this.updateJob(jobId, {
        progress: 10,
        message: 'Creating flattened users collection...'
      });
      
      // Use the EXACT same logic as /api/users/recreate-aggregation
      const result = await enhancedMongoUserService.createFlattenedUsersCollection();
      
      console.log('✅ Aggregation completed successfully:', result);
      
      this.updateJob(jobId, {
        status: 'completed',
        progress: 100,
        message: `Successfully created 'all_users' collection with ${result.processedUsers} users`,
        result: {
          processedUsers: result.processedUsers
        },
        endTime: new Date()
      });

      this.currentJobId = null;
      this.isLocked = false;

    } catch (error) {
      console.error('❌ Error creating aggregation:', error);
      this.updateJob(jobId, {
        status: 'failed',
        progress: 0,
        message: 'Failed to create aggregation',
        error: error instanceof Error ? error.message : String(error),
        endTime: new Date()
      });
      this.currentJobId = null;
      this.isLocked = false;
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