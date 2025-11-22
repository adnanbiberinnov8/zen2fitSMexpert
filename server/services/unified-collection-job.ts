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
    try {
      console.log('🚀 Starting enhanced 3-stage aggregation pipeline...');
      
      // Run the enhanced user aggregation service with progress callbacks
      const result = await enhancedUserAggregationService.createEnhancedUnifiedCollection({
        onProgress: async (progress: number, message: string) => {
          this.updateJob(jobId, {
            progress,
            message
          });
        },
        onLog: async (message: string, level?: 'info' | 'success' | 'warning' | 'error') => {
          console.log(`[${level || 'info'}] ${message}`);
        }
      });

      if (result.success) {
        this.updateJob(jobId, {
          status: 'completed',
          progress: 100,
          message: `Enhanced aggregation completed! ${result.totalUsers.toLocaleString()} total users (${result.loyaltyUsers.toLocaleString()} loyalty + ${result.newsletterUsers.toLocaleString()} newsletter), ${result.profilesEnriched.toLocaleString()} profiles enriched`,
          result: {
            totalUsers: result.totalUsers,
            loyaltyUsers: result.loyaltyUsers,
            newsletterUsers: result.newsletterUsers,
            profilesEnriched: result.profilesEnriched,
            duplicatesSkipped: result.duplicatesSkipped
          },
          endTime: new Date()
        });
      } else {
        throw new Error('Enhanced aggregation failed');
      }

      this.currentJobId = null;
      this.isLocked = false;

    } catch (error) {
      console.error('❌ Enhanced aggregation failed:', error);
      this.updateJob(jobId, {
        status: 'failed',
        progress: 0,
        message: 'Enhanced aggregation failed',
        error: error instanceof Error ? error.message : String(error),
        endTime: new Date()
      });
      this.currentJobId = null;
      this.isLocked = false;
      throw error;
    }
  }

  private async executeJob(jobId: string): Promise<void> {
    try {
      console.log('🚀 Starting unified collection generation...');
      
      // Run the enhanced user aggregation service with progress callbacks
      const result = await enhancedUserAggregationService.createEnhancedUnifiedCollection({
        onProgress: async (progress: number, message: string) => {
          this.updateJob(jobId, {
            progress,
            message
          });
        },
        onLog: async (message: string, level?: 'info' | 'success' | 'warning' | 'error') => {
          console.log(`[${level || 'info'}] ${message}`);
        }
      });

      if (result.success) {
        this.updateJob(jobId, {
          status: 'completed',
          progress: 100,
          message: `Successfully created unified collection with ${result.totalUsers.toLocaleString()} users (${result.loyaltyUsers.toLocaleString()} loyalty + ${result.newsletterUsers.toLocaleString()} newsletter)`,
          result: {
            totalUsers: result.totalUsers,
            loyaltyUsers: result.loyaltyUsers,
            newsletterUsers: result.newsletterUsers,
            profilesEnriched: result.profilesEnriched,
            duplicatesSkipped: result.duplicatesSkipped
          },
          endTime: new Date()
        });
      } else {
        throw new Error('Unified collection generation failed');
      }

      this.currentJobId = null;

    } catch (error) {
      console.error('❌ Unified collection generation failed:', error);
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