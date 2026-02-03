import { Router } from 'express';
import { SystemJob } from '../models/SystemJob';
import { scheduledJobsService } from '../services/scheduled-jobs-service';
import { mongoDBIndexService } from '../services/mongodb-index-service';

const router = Router();

/**
 * GET /api/jobs/system
 * List all system jobs with pagination and filtering
 */
router.get('/', async (req, res) => {
  try {
    const { 
      status, 
      jobType, 
      limit = 50, 
      offset = 0,
      includeFrequent = 'false' // By default, exclude 5-minute and hourly scheduled jobs
    } = req.query;

    const query: any = {};
    
    if (status) {
      query.status = status;
    }
    
    if (jobType) {
      query.jobType = jobType;
    }
    
    // Exclude 5-minute and hourly interval jobs unless explicitly requested
    if (includeFrequent !== 'true') {
      // Exclude jobs with metadata.interval of '5min' or '1hour'
      query['metadata.interval'] = { $nin: ['5min', '1hour'] };
    }

    const jobs = await SystemJob.find(query)
      .sort({ createdAt: -1 })
      .limit(Number(limit))
      .skip(Number(offset))
      .lean();

    const total = await SystemJob.countDocuments(query);

    res.json({
      success: true,
      data: {
        jobs,
        pagination: {
          total,
          limit: Number(limit),
          offset: Number(offset),
          hasMore: Number(offset) + jobs.length < total
        }
      }
    });
  } catch (error: any) {
    console.error('Error fetching system jobs:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/jobs/system/indexes/create
 * Create MongoDB indexes for user collections to improve query performance
 */
router.post('/indexes/create', async (req, res) => {
  try {
    console.log('🔧 Starting index creation for user collections...');
    
    const results = await mongoDBIndexService.createUserCollectionIndexes();
    
    const created = results.filter(r => r.status === 'created').length;
    const exists = results.filter(r => r.status === 'exists').length;
    const failed = results.filter(r => r.status === 'failed').length;
    
    console.log(`✅ Index creation complete: ${created} created, ${exists} existing, ${failed} failed`);
    
    res.json({
      success: true,
      message: `Index creation complete: ${created} created, ${exists} existing, ${failed} failed`,
      data: results
    });
  } catch (error: any) {
    console.error('Error creating indexes:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/jobs/system/indexes
 * Get current index stats for user collections
 */
router.get('/indexes', async (req, res) => {
  try {
    const stats = await mongoDBIndexService.getIndexStats();
    
    res.json({
      success: true,
      data: stats
    });
  } catch (error: any) {
    console.error('Error getting index stats:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/jobs/system/:id
 * Get system job details by ID
 */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const job = await SystemJob.findById(id).lean();

    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found'
      });
    }

    res.json({
      success: true,
      data: job
    });
  } catch (error: any) {
    console.error('Error fetching system job:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/jobs/system/:id/logs
 * Get system job logs
 */
router.get('/:id/logs', async (req, res) => {
  try {
    const { id } = req.params;

    const job = await SystemJob.findById(id).select('logs').lean();

    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found'
      });
    }

    res.json({
      success: true,
      data: {
        logs: job.logs || []
      }
    });
  } catch (error: any) {
    console.error('Error fetching system job logs:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/jobs/system/trigger
 * Manually trigger a system job
 */
router.post('/trigger', async (req, res) => {
  try {
    const { jobType } = req.body;

    if (!jobType) {
      return res.status(400).json({
        success: false,
        error: 'jobType is required'
      });
    }

    // Validate jobType against allowed values
    const allowedJobTypes = [
      'segment_recalculation',
      'generate_users',
      'generate_loyalty_users',
      'generate_newsletter_users',
      'generate_sitefinity_newsletter',
      'rebuild_profile_cache',
      'newsletter_order_enrichment'
    ];
    if (!allowedJobTypes.includes(jobType)) {
      return res.status(400).json({
        success: false,
        error: `Invalid job type. Allowed values: ${allowedJobTypes.join(', ')}`
      });
    }

    // Trigger the appropriate job based on type
    let jobId: string;
    if (jobType === 'segment_recalculation') {
      jobId = await scheduledJobsService.runSegmentRecalculation('manual');
    } else if (jobType === 'generate_users') {
      jobId = await scheduledJobsService.runGenerateUsers('manual');
    } else if (jobType === 'generate_loyalty_users') {
      jobId = await scheduledJobsService.runGenerateLoyaltyUsers('manual');
    } else if (jobType === 'generate_newsletter_users') {
      jobId = await scheduledJobsService.runGenerateNewsletterUsers('manual');
    } else if (jobType === 'generate_sitefinity_newsletter') {
      jobId = await scheduledJobsService.runGenerateSitefinityNewsletterUsers('manual');
    } else if (jobType === 'rebuild_profile_cache') {
      jobId = await scheduledJobsService.runRebuildProfileCache('manual');
    } else if (jobType === 'newsletter_order_enrichment') {
      jobId = await scheduledJobsService.runNewsletterOrderEnrichment('manual');
    } else {
      return res.status(400).json({
        success: false,
        error: 'Job type not implemented'
      });
    }

    res.json({
      success: true,
      data: {
        jobId,
        message: 'Job triggered successfully'
      }
    });
  } catch (error: any) {
    console.error('Error triggering system job:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * GET /api/jobs/system/:id/status
 * Get system job status (for polling)
 */
router.get('/:id/status', async (req, res) => {
  try {
    const { id } = req.params;

    const job = await SystemJob.findById(id)
      .select('status progress currentPhase result error')
      .lean();

    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found'
      });
    }

    res.json({
      success: true,
      data: job
    });
  } catch (error: any) {
    console.error('Error fetching system job status:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/jobs/system/:id/pause
 * Pause a running system job
 */
router.post('/:id/pause', async (req, res) => {
  try {
    const { id } = req.params;

    const job = await SystemJob.findById(id);

    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found'
      });
    }

    if (job.status !== 'processing') {
      return res.status(400).json({
        success: false,
        error: `Cannot pause job with status: ${job.status}. Only processing jobs can be paused.`
      });
    }

    job.status = 'paused';
    job.pausedAt = new Date();
    job.logs.push({
      timestamp: new Date(),
      level: 'warning',
      message: '⏸️ Job paused by user'
    });
    await job.save();

    res.json({
      success: true,
      message: 'Job paused successfully'
    });
  } catch (error: any) {
    console.error('Error pausing system job:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/jobs/system/:id/resume
 * Resume a paused system job
 */
router.post('/:id/resume', async (req, res) => {
  try {
    const { id } = req.params;

    const job = await SystemJob.findById(id);

    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found'
      });
    }

    if (job.status !== 'paused') {
      return res.status(400).json({
        success: false,
        error: `Cannot resume job with status: ${job.status}. Only paused jobs can be resumed.`
      });
    }

    job.status = 'processing';
    job.pausedAt = undefined;
    job.logs.push({
      timestamp: new Date(),
      level: 'info',
      message: '▶️ Job resumed by user'
    });
    await job.save();

    // Re-trigger the job execution from checkpoint
    // Note: For now, resume will start from beginning. TODO: Implement checkpoint-based resume
    if (job.jobType === 'segment_recalculation') {
      scheduledJobsService.runSegmentRecalculation('manual').catch((err: any) => {
        console.error('Error resuming segment recalculation:', err);
      });
    } else if (job.jobType === 'generate_users') {
      scheduledJobsService.runGenerateUsers('manual').catch((err: any) => {
        console.error('Error resuming generate users:', err);
      });
    } else if (job.jobType === 'generate_loyalty_users') {
      scheduledJobsService.runGenerateLoyaltyUsers('manual').catch((err: any) => {
        console.error('Error resuming loyalty users:', err);
      });
    } else if (job.jobType === 'generate_newsletter_users') {
      scheduledJobsService.runGenerateNewsletterUsers('manual').catch((err: any) => {
        console.error('Error resuming newsletter users:', err);
      });
    } else if (job.jobType === 'rebuild_profile_cache') {
      scheduledJobsService.runRebuildProfileCache('manual').catch((err: any) => {
        console.error('Error resuming profile cache rebuild:', err);
      });
    } else if (job.jobType === 'newsletter_order_enrichment') {
      scheduledJobsService.runNewsletterOrderEnrichment('manual').catch((err: any) => {
        console.error('Error resuming newsletter order enrichment:', err);
      });
    }

    res.json({
      success: true,
      message: 'Job resumed successfully'
    });
  } catch (error: any) {
    console.error('Error resuming system job:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/jobs/system/:id/cancel
 * Cancel a system job
 */
router.post('/:id/cancel', async (req, res) => {
  try {
    const { id } = req.params;

    const job = await SystemJob.findById(id);

    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found'
      });
    }

    if (job.status === 'completed' || job.status === 'cancelled') {
      return res.status(400).json({
        success: false,
        error: `Cannot cancel job with status: ${job.status}`
      });
    }

    job.status = 'cancelled';
    job.cancelledAt = new Date();
    job.completedAt = new Date();
    job.logs.push({
      timestamp: new Date(),
      level: 'warning',
      message: '🛑 Job cancelled by user'
    });
    await job.save();

    res.json({
      success: true,
      message: 'Job cancelled successfully'
    });
  } catch (error: any) {
    console.error('Error cancelling system job:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * DELETE /api/jobs/system/:id
 * Delete a system job by ID
 */
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const job = await SystemJob.findById(id);

    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found'
      });
    }

    // Only allow deletion of completed, cancelled, or failed jobs
    if (job.status === 'processing' || job.status === 'pending' || job.status === 'paused') {
      return res.status(400).json({
        success: false,
        error: `Cannot delete job with status: ${job.status}. Please cancel it first.`
      });
    }

    await SystemJob.findByIdAndDelete(id);

    res.json({
      success: true,
      message: 'Job deleted successfully'
    });
  } catch (error: any) {
    console.error('Error deleting system job:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * DELETE /api/jobs/system/batch
 * Delete multiple system jobs by job type
 */
router.delete('/batch/by-type', async (req, res) => {
  try {
    const { jobType } = req.body;

    if (!jobType) {
      return res.status(400).json({
        success: false,
        error: 'jobType is required'
      });
    }

    // Only allow deletion of completed, cancelled, or failed jobs
    const result = await SystemJob.deleteMany({
      jobType,
      status: { $in: ['completed', 'cancelled', 'failed'] }
    });

    res.json({
      success: true,
      message: `Deleted ${result.deletedCount} jobs`,
      deletedCount: result.deletedCount
    });
  } catch (error: any) {
    console.error('Error batch deleting system jobs:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/jobs/system/newsletter-order-enrichment/backfill
 * Run full backfill of order data for ALL newsletter users
 * Use this for initial setup or to reprocess all users
 */
router.post('/newsletter-order-enrichment/backfill', async (req, res) => {
  try {
    console.log('📦 Full newsletter order enrichment backfill triggered...');

    const { newsletterOrderEnrichmentService } = await import('../services/newsletter-order-enrichment-service.js');
    const batchSize = req.body.batchSize || 500;

    // Run in background since this can take a long time
    const result = await newsletterOrderEnrichmentService.enrichAllNewsletterUsers(batchSize);

    res.json({
      success: true,
      message: `Newsletter order enrichment backfill completed`,
      data: result
    });
  } catch (error: any) {
    console.error('Error running newsletter order enrichment backfill:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

/**
 * POST /api/jobs/system/abandoned-cart-check
 * Manually trigger abandoned cart detection
 * Marks carts as 'abandoned' if they've been 'active' for over 1 hour
 */
router.post('/abandoned-cart-check', async (req, res) => {
  try {
    console.log('🛒 Manual abandoned cart check triggered...');
    
    const result = await scheduledJobsService.runAbandonedCartCheck();
    
    res.json({
      success: true,
      message: `Marked ${result.markedAbandoned} carts as abandoned`,
      data: result
    });
  } catch (error: any) {
    console.error('Error running abandoned cart check:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

export default router;
