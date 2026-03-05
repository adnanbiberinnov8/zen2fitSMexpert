import { Router } from 'express';
import { db } from '../db';
import { systemJobsTable } from '@shared/pg-schema';
import { eq, desc, and, sql, inArray, count } from 'drizzle-orm';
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
      offset = 0,
      includeFrequent = 'false'
    } = req.query;

    const conditions: any[] = [];

    if (status) {
      conditions.push(eq(systemJobsTable.status, status as string));
    }

    if (jobType) {
      conditions.push(eq(systemJobsTable.jobType, jobType as string));
    }

    // Filter out frequent jobs (5min/1hour interval) unless explicitly requested
    if (includeFrequent !== 'true') {
      conditions.push(
        sql`(${systemJobsTable.metadata} IS NULL OR NOT (${systemJobsTable.metadata}->>'interval' IN ('5min', '1hour')))`
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const jobs = await db
      .select()
      .from(systemJobsTable)
      .where(whereClause)
      .orderBy(desc(systemJobsTable.createdAt))
      .limit(Number(limit))
      .offset(Number(offset));

    const [totalResult] = await db
      .select({ c: count() })
      .from(systemJobsTable)
      .where(whereClause);

    const total = totalResult.c;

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

    const [job] = await db
      .select()
      .from(systemJobsTable)
      .where(eq(systemJobsTable.id, id))
      .limit(1);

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

    const [job] = await db
      .select({ logs: systemJobsTable.logs })
      .from(systemJobsTable)
      .where(eq(systemJobsTable.id, id))
      .limit(1);

    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found'
      });
    }

    res.json({
      success: true,
      data: {
        logs: (job.logs as any[]) || []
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

    const allowedJobTypes = [
      'segment_recalculation',
      'excel_import'
    ];
    if (!allowedJobTypes.includes(jobType)) {
      return res.status(400).json({
        success: false,
        error: `Invalid job type. Allowed values: ${allowedJobTypes.join(', ')}`
      });
    }

    let jobId: string;
    if (jobType === 'segment_recalculation') {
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

    const [job] = await db
      .select({
        status: systemJobsTable.status,
        progress: systemJobsTable.progress,
        result: systemJobsTable.result,
        error: systemJobsTable.error,
      })
      .from(systemJobsTable)
      .where(eq(systemJobsTable.id, id))
      .limit(1);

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

    const [job] = await db
      .select()
      .from(systemJobsTable)
      .where(eq(systemJobsTable.id, id))
      .limit(1);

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

    const currentLogs = ((job.logs as any[]) || []).slice();
    currentLogs.push({
      timestamp: new Date().toISOString(),
      level: 'warning',
      message: 'Job paused by user'
    });

    await db.update(systemJobsTable)
      .set({
        status: 'paused',
        logs: currentLogs,
        updatedAt: new Date(),
      })
      .where(eq(systemJobsTable.id, id));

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

    const [job] = await db
      .select()
      .from(systemJobsTable)
      .where(eq(systemJobsTable.id, id))
      .limit(1);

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

    const currentLogs = ((job.logs as any[]) || []).slice();
    currentLogs.push({
      timestamp: new Date().toISOString(),
      level: 'info',
      message: 'Job resumed by user'
    });

    await db.update(systemJobsTable)
      .set({
        status: 'processing',
        logs: currentLogs,
        updatedAt: new Date(),
      })
      .where(eq(systemJobsTable.id, id));

    // Re-trigger the job execution
    if (job.jobType === 'segment_recalculation') {
      scheduledJobsService.runSegmentRecalculation('manual').catch((err: any) => {
        console.error('Error resuming segment recalculation:', err);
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

    const [job] = await db
      .select()
      .from(systemJobsTable)
      .where(eq(systemJobsTable.id, id))
      .limit(1);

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

    const currentLogs = ((job.logs as any[]) || []).slice();
    currentLogs.push({
      timestamp: new Date().toISOString(),
      level: 'warning',
      message: 'Job cancelled by user'
    });

    await db.update(systemJobsTable)
      .set({
        status: 'cancelled',
        completedAt: new Date(),
        logs: currentLogs,
        updatedAt: new Date(),
      })
      .where(eq(systemJobsTable.id, id));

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

    const [job] = await db
      .select()
      .from(systemJobsTable)
      .where(eq(systemJobsTable.id, id))
      .limit(1);

    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found'
      });
    }

    if (job.status === 'processing' || job.status === 'pending' || job.status === 'paused') {
      return res.status(400).json({
        success: false,
        error: `Cannot delete job with status: ${job.status}. Please cancel it first.`
      });
    }

    await db.delete(systemJobsTable).where(eq(systemJobsTable.id, id));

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
 * DELETE /api/jobs/system/batch/by-type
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

    const result = await db
      .delete(systemJobsTable)
      .where(and(
        eq(systemJobsTable.jobType, jobType),
        inArray(systemJobsTable.status, ['completed', 'cancelled', 'failed'])
      ))
      .returning({ id: systemJobsTable.id });

    res.json({
      success: true,
      message: `Deleted ${result.length} jobs`,
      deletedCount: result.length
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
 * POST /api/jobs/system/abandoned-cart-check
 * Manually trigger abandoned cart detection
 */
router.post('/abandoned-cart-check', async (req, res) => {
  try {
    console.log('Manual abandoned cart check triggered...');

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
