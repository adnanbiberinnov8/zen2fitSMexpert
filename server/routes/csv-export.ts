import { Router } from 'express';
import { csvExportService } from '../services/csv-export-service';
import * as fs from 'fs';
import * as path from 'path';

const router = Router();

router.post('/segments/:segmentId', async (req, res) => {
  try {
    const { segmentId } = req.params;
    
    const job = await csvExportService.startSegmentExport(segmentId);
    
    res.json({
      success: true,
      data: {
        jobId: job._id,
        status: job.status,
        message: 'CSV export job started. Check the Jobs dashboard for progress.'
      }
    });
  } catch (error: any) {
    console.error('Error starting CSV export:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

router.post('/users', async (req, res) => {
  try {
    const { filters } = req.body;
    
    const job = await csvExportService.startUsersExport(filters);
    
    res.json({
      success: true,
      data: {
        jobId: job._id,
        status: job.status,
        message: 'CSV export job started. Check the Jobs dashboard for progress.'
      }
    });
  } catch (error: any) {
    console.error('Error starting CSV export:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

router.get('/jobs', async (req, res) => {
  try {
    const { limit = 50, offset = 0, status } = req.query;
    
    const result = await csvExportService.getJobs({
      limit: Number(limit),
      offset: Number(offset),
      status: status as string | undefined
    });
    
    res.json({
      success: true,
      data: {
        jobs: result.jobs,
        pagination: {
          total: result.total,
          limit: Number(limit),
          offset: Number(offset),
          hasMore: Number(offset) + result.jobs.length < result.total
        }
      }
    });
  } catch (error: any) {
    console.error('Error fetching CSV export jobs:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

router.get('/jobs/:jobId', async (req, res) => {
  try {
    const { jobId } = req.params;
    
    const job = await csvExportService.getJob(jobId);
    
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
    console.error('Error fetching CSV export job:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

router.get('/jobs/:jobId/download', async (req, res) => {
  try {
    const { jobId } = req.params;
    
    const job = await csvExportService.getJob(jobId);
    
    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found'
      });
    }
    
    if (job.status !== 'completed') {
      return res.status(400).json({
        success: false,
        error: 'Export is not complete yet'
      });
    }
    
    const filePath = csvExportService.getFilePath(job);
    
    if (!filePath) {
      return res.status(404).json({
        success: false,
        error: 'Export file not found or has expired'
      });
    }
    
    const fileName = job.fileName || 'export.csv';
    
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Length', job.fileSize || 0);
    
    const fileStream = fs.createReadStream(filePath);
    fileStream.pipe(res);
    
  } catch (error: any) {
    console.error('Error downloading CSV export:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

router.delete('/jobs/:jobId', async (req, res) => {
  try {
    const { jobId } = req.params;
    
    const deleted = await csvExportService.deleteJob(jobId);
    
    if (!deleted) {
      return res.status(404).json({
        success: false,
        error: 'Job not found'
      });
    }
    
    res.json({
      success: true,
      message: 'Job deleted successfully'
    });
  } catch (error: any) {
    console.error('Error deleting CSV export job:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

router.post('/jobs/:jobId/cancel', async (req, res) => {
  try {
    const { jobId } = req.params;
    
    const job = await csvExportService.cancelJob(jobId);
    
    if (!job) {
      return res.status(404).json({
        success: false,
        error: 'Job not found'
      });
    }
    
    res.json({
      success: true,
      data: job,
      message: 'Job cancelled successfully'
    });
  } catch (error: any) {
    console.error('Error cancelling CSV export job:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

router.post('/cleanup', async (req, res) => {
  try {
    const deleted = await csvExportService.cleanupExpiredJobs();
    
    res.json({
      success: true,
      message: `Cleaned up ${deleted} expired jobs`
    });
  } catch (error: any) {
    console.error('Error cleaning up CSV export jobs:', error);
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

export default router;
