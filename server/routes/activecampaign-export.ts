import type { Express } from "express";
import { ExportJob } from "../models/ExportJob";
import { Segment } from "../models/Segment";
import { activeCampaignService } from "../services/activecampaign-service";
import { enhancedUserAggregationService } from "../services/enhanced-user-aggregation-service";
import { validateAndFormatPhone } from "../services/phone-validator";
import { mongoSegmentationService } from "../services/mongo-segmentation-service";

export function setupActiveCampaignExportRoutes(app: Express) {
  /**
   * Start export job for a segment
   * POST /api/export/activecampaign/:segmentId
   */
  app.post("/api/export/activecampaign/:segmentId", async (req, res) => {
    try {
      const { segmentId } = req.params;

      // Get segment
      const segment = await Segment.findById(segmentId);
      if (!segment) {
        return res.status(404).json({
          success: false,
          error: "Segment not found"
        });
      }

      // Recalculate segment to get fresh user IDs before creating job
      console.log(`📤 Recalculating segment ${segment.name} before manual export...`);
      const segmentResult = await mongoSegmentationService.calculateSegment(segment.rules || []);
      let userIdsToExport = segmentResult.userIds || [];
      
      // Fallback to pre-calculated userIds if recalculation returns empty
      if (userIdsToExport.length === 0 && segment.userIds && segment.userIds.length > 0) {
        console.log(`📤 Recalculation returned 0 users, using pre-calculated userIds: ${segment.userIds.length}`);
        userIdsToExport = segment.userIds;
      }
      
      // Check if we have users to export
      if (userIdsToExport.length === 0) {
        return res.status(400).json({
          success: false,
          error: "Segment has no users to export after recalculation."
        });
      }
      
      console.log(`📤 Found ${userIdsToExport.length} users to export for segment ${segment.name}`);

      // Create export job
      const job = new ExportJob({
        segmentId: (segment as any)._id.toString(),
        segmentName: segment.name,
        status: 'pending',
        totalContacts: 0,
        processedContacts: 0,
        successfulContacts: 0,
        failedContacts: 0,
        progress: 0,
        logs: [{
          timestamp: new Date(),
          level: 'info',
          message: 'Export job created, fetching segment contacts...'
        }],
        failedContactDetails: []
      });

      await job.save();

      // Capture userIds for background task (already calculated above)
      const exportUserIds = userIdsToExport;
      
      // Start export in background
      (async () => {
        try {
          // Get contacts using the pre-calculated userIds from segment recalculation
          const limitToUse = Math.min(exportUserIds.length, 100000);
          
          console.log('🔍 Fetching users for export with pre-calculated userIds:', exportUserIds.length);
          
          const users = await enhancedUserAggregationService.getAggregatedUsers(
            0, // page (first page)
            limitToUse, // limit (number of users)
            '', // searchTerm
            {
              userIds: exportUserIds // Use pre-calculated userIds
            }, // filters
            'createdAt', // sortBy
            'desc' // sortOrder
          );

          console.log('✅ Fetched users:', users.users.length);
          console.log('👤 First user sample:', users.users[0]);

          // Track phone validation statistics
          let phoneStats = {
            total: 0,
            valid: 0,
            invalid: 0,
            typosFixed: 0,
            countryCodesAdded: 0
          };

          const contacts = users.users.map(user => {
            // Extract Enhanced V2 schema data
            const profile = (user as any).profile || {};
            const contact = (user as any).contact || {};
            const metadata = (user as any).metadata || {};
            const customFields = metadata.customFields || {};
            const rawSFData = (user as any).rawSFData || {};
            const sitefinityProfile = rawSFData.sitefinityProfile || {};
            const profileData = sitefinityProfile.profileData || {};
            
            // Get user's country for phone validation (check customFields first, then sitefinityProfile)
            const userCountry = customFields.country || sitefinityProfile.country || profile.country || profileData.country;
            
            // Validate and format phone number (handle empty string fallback correctly)
            const contactPhone = contact.phone;
            const userPhone = user.phone;
            const rawPhone = (contactPhone && contactPhone.trim()) ? contactPhone : (userPhone || '');
            const phoneValidation = validateAndFormatPhone(rawPhone, userCountry);
            const validatedPhone = phoneValidation?.valid ? phoneValidation.formatted : '';
            
            // Track phone validation statistics
            if (rawPhone) {
              phoneStats.total++;
              if (phoneValidation?.valid) {
                phoneStats.valid++;
                if (phoneValidation.typoFixed) phoneStats.typosFixed++;
                if (phoneValidation.countryCodeAdded) phoneStats.countryCodesAdded++;
              } else {
                phoneStats.invalid++;
              }
            }
            
            // Get data from Enhanced V2 schema (direct fields) or legacy structures
            const address = (user as any).address || {};
            const consents = (user as any).consents || {};
            const preferences = (user as any).preferences || {};
            
            // Country: check address.country first, then customFields, then sitefinityProfile
            const country = address.country || customFields.country || sitefinityProfile.country || profileData.Country;
            
            // Consent email: check consents.consent_email first, then legacy fields
            const consent = consents.consent_email !== undefined ? consents.consent_email : 
                           (customFields.consent !== undefined ? customFields.consent : sitefinityProfile.consent);
            
            // SMS consent: check consents.consent_sms first, then legacy fields
            const consentSms = consents.consent_sms !== undefined ? consents.consent_sms :
                              (customFields.consent_sms !== undefined ? customFields.consent_sms : sitefinityProfile.consent_sms);
            
            // Interests: check preferences.interests first, then legacy numeric Interest field
            const interests = preferences.interests || customFields.Interests || profileData.Interests;
            
            // Map Interest field - handle multiple formats:
            // - Numeric codes: 0/1 = both, 2 = woman, 3 = man
            // - Text values: "Women", "Men", "Women and Men"
            // - tt* format: "ttWomanInterest", "ttManInterest", "ttWomanManInterest"
            let interestValue = '';
            if (interests) {
              const strInterests = String(interests).toLowerCase();
              
              // If already in tt* format, use as-is
              if (strInterests.includes('ttwoman') || strInterests.includes('ttman')) {
                interestValue = interests;
              }
              // Map numeric codes
              else if (interests === '0' || interests === 0 || interests === '1' || interests === 1) {
                interestValue = 'ttWomanInterest,ttManInterest';
              } else if (interests === '2' || interests === 2) {
                interestValue = 'ttWomanInterest';
              } else if (interests === '3' || interests === 3) {
                interestValue = 'ttManInterest';
              }
              // Map text values
              else if (strInterests === 'women and men' || strInterests === 'woman and man') {
                interestValue = 'ttWomanInterest,ttManInterest';
              } else if (strInterests === 'women' || strInterests === 'woman') {
                interestValue = 'ttWomanInterest';
              } else if (strInterests === 'men' || strInterests === 'man') {
                interestValue = 'ttManInterest';
              }
            }
            
            // Build custom fields array for ActiveCampaign
            const fieldValues = [];
            
            // Language = Country in CDP (lowercase format)
            if (country) {
              fieldValues.push({
                field: 'Language',
                value: country.toLowerCase()
              });
            }
            
            // GDPR Consent
            if (consent !== undefined) {
              const gdprValue = consent === '1' || consent === 1 || consent === true;
              fieldValues.push({
                field: 'GDPR Consent',
                value: gdprValue ? '1' : '0'
              });
            }
            
            // SMS Consent (check multiple possible sources)
            const smsValue = consentSms === '1' || consentSms === 1 || consentSms === true;
            fieldValues.push({
              field: 'SMS Consent',
              value: smsValue ? '1' : '0'
            });
            
            // Interest
            if (interestValue) {
              fieldValues.push({
                field: 'Interest',
                value: interestValue
              });
            }
            
            console.log('📋 Built fieldValues for', user.email, ':', fieldValues);
            
            return {
              userId: (user as any).userId || user._id || user.email,
              email: user.email,
              firstName: profile.firstName || user.firstName || '',
              lastName: profile.lastName || user.lastName || '',
              phone: validatedPhone,
              fieldValues
            };
          }).filter(c => c.email); // Only contacts with email

          // Log phone validation statistics
          await ExportJob.findByIdAndUpdate((job as any)._id, {
            $push: {
              logs: {
                timestamp: new Date(),
                level: 'info',
                message: `📞 Phone Validation: ${phoneStats.total} processed, ${phoneStats.valid} valid, ${phoneStats.invalid} invalid${phoneStats.typosFixed > 0 ? `, ${phoneStats.typosFixed} typos fixed` : ''}${phoneStats.countryCodesAdded > 0 ? `, ${phoneStats.countryCodesAdded} country codes added` : ''}`
              }
            }
          });

          // Start ActiveCampaign export with segment name for tagging
          await activeCampaignService.exportSegmentContacts(
            (job as any)._id.toString(), 
            contacts,
            segment.name // Pass segment name to be added as a tag
          );
        } catch (error: any) {
          console.error('Background export error:', error);
          await ExportJob.findByIdAndUpdate((job as any)._id, {
            status: 'failed',
            completedAt: new Date()
          });
        }
      })();

      res.json({
        success: true,
        data: {
          job: {
            _id: (job as any)._id.toString(),
            segmentId: job.segmentId,
            segmentName: job.segmentName,
            status: job.status,
            totalContacts: job.totalContacts,
            processedContacts: job.processedContacts,
            successfulContacts: job.successfulContacts,
            failedContacts: job.failedContacts,
            progress: job.progress,
            startedAt: job.startedAt,
            completedAt: job.completedAt,
            createdAt: job.createdAt,
            updatedAt: job.updatedAt
          }
        },
        message: 'Export job started successfully'
      });

    } catch (error: any) {
      console.error('Error starting export:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Failed to start export'
      });
    }
  });

  /**
   * Get all export jobs
   * GET /api/export/activecampaign/jobs
   */
  app.get("/api/export/activecampaign/jobs", async (req, res) => {
    try {
      const { limit = 50, skip = 0, status, segmentId } = req.query;

      // Build filter
      const filter: any = {};
      if (status) filter.status = status;
      if (segmentId) filter.segmentId = segmentId;

      const jobs = await ExportJob.find(filter)
        .sort({ createdAt: -1 })
        .limit(Number(limit))
        .skip(Number(skip))
        .lean();

      const total = await ExportJob.countDocuments(filter);

      res.json({
        success: true,
        data: {
          jobs,
          total,
          limit: Number(limit),
          skip: Number(skip)
        }
      });
    } catch (error: any) {
      console.error('Error fetching export jobs:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Failed to fetch export jobs'
      });
    }
  });

  /**
   * Get export job status
   * GET /api/export/activecampaign/jobs/:jobId
   */
  app.get("/api/export/activecampaign/jobs/:jobId", async (req, res) => {
    try {
      const { jobId } = req.params;

      const job = await ExportJob.findById(jobId);
      if (!job) {
        return res.status(404).json({
          success: false,
          error: "Export job not found"
        });
      }

      res.json({
        success: true,
        data: {
          job: {
            _id: (job as any)._id.toString(),
            segmentId: job.segmentId,
            segmentName: job.segmentName,
            status: job.status,
            totalContacts: job.totalContacts,
            processedContacts: job.processedContacts,
            successfulContacts: job.successfulContacts,
            failedContacts: job.failedContacts,
            progress: job.progress,
            startedAt: job.startedAt,
            completedAt: job.completedAt,
            createdAt: job.createdAt,
            updatedAt: job.updatedAt
          }
        }
      });

    } catch (error: any) {
      console.error('Error getting export job:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Failed to get export job'
      });
    }
  });

  /**
   * Get export job logs
   * GET /api/export/activecampaign/jobs/:jobId/logs
   */
  app.get("/api/export/activecampaign/jobs/:jobId/logs", async (req, res) => {
    try {
      const { jobId } = req.params;
      const { level, limit = 100 } = req.query;

      const job = await ExportJob.findById(jobId);
      if (!job) {
        return res.status(404).json({
          success: false,
          error: "Export job not found"
        });
      }

      let logs = job.logs;

      // Filter by level if provided
      if (level && typeof level === 'string') {
        logs = logs.filter(log => log.level === level);
      }

      // Limit results
      const limitNum = parseInt(limit as string, 10);
      logs = logs.slice(-limitNum);

      res.json({
        success: true,
        data: { logs }
      });

    } catch (error: any) {
      console.error('Error getting export job logs:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Failed to get export job logs'
      });
    }
  });

  /**
   * List all export jobs for a segment
   * GET /api/export/activecampaign/segment/:segmentId/jobs
   */
  app.get("/api/export/activecampaign/segment/:segmentId/jobs", async (req, res) => {
    try {
      const { segmentId } = req.params;

      const jobs = await ExportJob.find({ segmentId })
        .sort({ createdAt: -1 })
        .limit(20);

      res.json({
        success: true,
        data: jobs.map(job => ({
          _id: (job as any)._id.toString(),
          segmentId: job.segmentId,
          segmentName: job.segmentName,
          status: job.status,
          totalContacts: job.totalContacts,
          processedContacts: job.processedContacts,
          successfulContacts: job.successfulContacts,
          failedContacts: job.failedContacts,
          progress: job.progress,
          startedAt: job.startedAt,
          completedAt: job.completedAt,
          createdAt: job.createdAt
        }))
      });

    } catch (error: any) {
      console.error('Error getting export jobs:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Failed to get export jobs'
      });
    }
  });

  /**
   * Cancel/stop an export job
   * POST /api/export/activecampaign/jobs/:jobId/cancel
   */
  app.post("/api/export/activecampaign/jobs/:jobId/cancel", async (req, res) => {
    try {
      const { jobId } = req.params;

      const job = await ExportJob.findById(jobId);
      if (!job) {
        return res.status(404).json({
          success: false,
          error: "Export job not found"
        });
      }

      // Only allow cancelling jobs that are pending or processing
      if (job.status !== 'pending' && job.status !== 'processing') {
        return res.status(400).json({
          success: false,
          error: `Cannot cancel job with status: ${job.status}`
        });
      }

      // Update job status to cancelled
      const updatedJob = await ExportJob.findByIdAndUpdate(
        jobId,
        {
          status: 'cancelled',
          completedAt: new Date(),
          $push: {
            logs: {
              timestamp: new Date(),
              level: 'warning',
              message: '⚠️ Export job cancelled by user'
            }
          }
        },
        { new: true }
      );

      res.json({
        success: true,
        data: {
          job: updatedJob
        },
        message: "Export job cancelled successfully"
      });
    } catch (error: any) {
      console.error('Error cancelling export job:', error);
      res.status(500).json({
        success: false,
        error: error.message || "Failed to cancel export job"
      });
    }
  });

  /**
   * Retry failed contacts from a job
   * POST /api/export/activecampaign/jobs/:jobId/retry
   */
  app.post("/api/export/activecampaign/jobs/:jobId/retry", async (req, res) => {
    try {
      const { jobId } = req.params;

      const job = await ExportJob.findById(jobId);
      if (!job) {
        return res.status(404).json({
          success: false,
          error: "Export job not found"
        });
      }

      if (job.failedContacts === 0) {
        return res.status(400).json({
          success: false,
          error: "No failed contacts to retry"
        });
      }

      // Update job status to processing BEFORE starting retry
      // This ensures client sees state change immediately
      const updatedJob = await ExportJob.findByIdAndUpdate(
        jobId,
        {
          status: 'processing',
          logs: [
            ...job.logs,
            {
              timestamp: new Date(),
              level: 'info',
              message: `Retrying ${job.failedContacts} failed contacts...`
            }
          ]
        },
        { new: true } // Return updated document
      );

      // Start retry job in background - uses stored failed contact details
      const retryJobId = await activeCampaignService.retryFailedContacts(jobId);

      res.json({
        success: true,
        data: {
          retryJobId,
          job: updatedJob ? {
            _id: (updatedJob as any)._id.toString(),
            segmentId: updatedJob.segmentId,
            segmentName: updatedJob.segmentName,
            status: updatedJob.status,
            totalContacts: updatedJob.totalContacts,
            processedContacts: updatedJob.processedContacts,
            successfulContacts: updatedJob.successfulContacts,
            failedContacts: updatedJob.failedContacts,
            progress: updatedJob.progress,
            startedAt: updatedJob.startedAt,
            completedAt: updatedJob.completedAt,
            createdAt: updatedJob.createdAt,
            updatedAt: updatedJob.updatedAt
          } : null
        },
        message: 'Retry job started successfully'
      });

    } catch (error: any) {
      console.error('Error retrying export:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Failed to retry export'
      });
    }
  });

  /**
   * Pause an export job
   * POST /api/export/activecampaign/jobs/:jobId/pause
   */
  app.post("/api/export/activecampaign/jobs/:jobId/pause", async (req, res) => {
    try {
      const { jobId } = req.params;

      const job = await ExportJob.findById(jobId);
      if (!job) {
        return res.status(404).json({
          success: false,
          error: "Export job not found"
        });
      }

      // Only allow pausing jobs that are processing
      if (job.status !== 'processing') {
        return res.status(400).json({
          success: false,
          error: `Cannot pause job with status: ${job.status}. Only processing jobs can be paused.`
        });
      }

      // Update job status to paused
      const updatedJob = await ExportJob.findByIdAndUpdate(
        jobId,
        {
          status: 'paused',
          pausedAt: new Date(),
          $push: {
            logs: {
              timestamp: new Date(),
              level: 'warning',
              message: '⏸️ Export job paused by user'
            }
          }
        },
        { new: true }
      );

      res.json({
        success: true,
        data: {
          job: updatedJob
        },
        message: "Export job paused successfully"
      });
    } catch (error: any) {
      console.error('Error pausing export job:', error);
      res.status(500).json({
        success: false,
        error: error.message || "Failed to pause export job"
      });
    }
  });

  /**
   * Resume a paused export job
   * POST /api/export/activecampaign/jobs/:jobId/resume
   */
  app.post("/api/export/activecampaign/jobs/:jobId/resume", async (req, res) => {
    try {
      const { jobId } = req.params;

      const job = await ExportJob.findById(jobId);
      if (!job) {
        return res.status(404).json({
          success: false,
          error: "Export job not found"
        });
      }

      // Only allow resuming jobs that are paused
      if (job.status !== 'paused') {
        return res.status(400).json({
          success: false,
          error: `Cannot resume job with status: ${job.status}. Only paused jobs can be resumed.`
        });
      }

      // Update job status to processing
      const updatedJob = await ExportJob.findByIdAndUpdate(
        jobId,
        {
          status: 'processing',
          pausedAt: undefined,
          $push: {
            logs: {
              timestamp: new Date(),
              level: 'info',
              message: '▶️ Export job resumed by user'
            }
          }
        },
        { new: true }
      );

      // Note: For now, resume functionality requires manual retry.
      // TODO: Implement checkpoint-based resume in ActiveCampaign service
      console.log('Export job resumed. Use retry endpoint to continue processing failed contacts.');

      res.json({
        success: true,
        data: {
          job: updatedJob
        },
        message: "Export job resumed successfully"
      });
    } catch (error: any) {
      console.error('Error resuming export job:', error);
      res.status(500).json({
        success: false,
        error: error.message || "Failed to resume export job"
      });
    }
  });

  /**
   * Export failed contacts as CSV
   * GET /api/export/activecampaign/jobs/:jobId/failed-contacts
   */
  app.get("/api/export/activecampaign/jobs/:jobId/failed-contacts", async (req, res) => {
    try {
      const { jobId } = req.params;

      const job = await ExportJob.findById(jobId);
      if (!job) {
        return res.status(404).json({
          success: false,
          error: "Export job not found"
        });
      }

      if (!job.failedContactDetails || job.failedContactDetails.length === 0) {
        return res.status(404).json({
          success: false,
          error: "No failed contacts found for this job"
        });
      }

      // Build CSV content
      const csvHeaders = 'Email,User ID,Failure Reason\n';
      const csvRows = job.failedContactDetails.map(contact => {
        // Escape CSV fields (handle commas and quotes)
        const escapeCSV = (field: string) => {
          if (!field) return '';
          const stringField = String(field);
          if (stringField.includes(',') || stringField.includes('"') || stringField.includes('\n')) {
            return `"${stringField.replace(/"/g, '""')}"`;
          }
          return stringField;
        };

        return [
          escapeCSV(contact.email),
          escapeCSV(contact.userId || ''),
          escapeCSV(contact.error)
        ].join(',');
      }).join('\n');

      const csvContent = csvHeaders + csvRows;

      // Set headers for CSV download
      const filename = `failed-contacts-${job.segmentName.replace(/[^a-z0-9]/gi, '-')}-${new Date().toISOString().split('T')[0]}.csv`;
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      
      res.send(csvContent);

    } catch (error: any) {
      console.error('Error exporting failed contacts:', error);
      res.status(500).json({
        success: false,
        error: error.message || "Failed to export failed contacts"
      });
    }
  });
}
