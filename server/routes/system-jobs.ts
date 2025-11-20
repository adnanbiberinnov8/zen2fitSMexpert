import { Router } from 'express';
import { SystemJob } from '../models/SystemJob';
import { scheduledJobsService } from '../services/scheduled-jobs-service';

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
      offset = 0 
    } = req.query;

    const query: any = {};
    
    if (status) {
      query.status = status;
    }
    
    if (jobType) {
      query.jobType = jobType;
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
    const allowedJobTypes = ['all_users_v2_generation', 'segment_recalculation'];
    if (!allowedJobTypes.includes(jobType)) {
      return res.status(400).json({
        success: false,
        error: `Invalid job type. Allowed values: ${allowedJobTypes.join(', ')}`
      });
    }

    // Trigger the appropriate job based on type
    let jobId: string;
    if (jobType === 'all_users_v2_generation') {
      jobId = await scheduledJobsService.runAllUsersV2Generation('manual');
    } else if (jobType === 'segment_recalculation') {
      jobId = await scheduledJobsService.runSegmentRecalculation('manual');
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

export default router;
