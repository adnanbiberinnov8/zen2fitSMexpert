import type { Express } from "express";
import { db } from "../db";
import { exportJobsTable, segmentsTable } from "@shared/pg-schema";
import { eq, desc, and, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { activeCampaignService } from "../services/activecampaign-service";
import { userRepository } from "../services/user-repository";
import { validateAndFormatPhone } from "../services/phone-validator";
import { segmentationService } from "../services/segmentation-service";

export function setupActiveCampaignExportRoutes(app: Express) {
  /**
   * Start export job for a segment
   * POST /api/export/activecampaign/:segmentId
   */
  app.post("/api/export/activecampaign/:segmentId", async (req, res) => {
    try {
      const { segmentId } = req.params;

      // Get segment from Drizzle
      const [segment] = await db
        .select()
        .from(segmentsTable)
        .where(eq(segmentsTable.id, segmentId))
        .limit(1);

      if (!segment) {
        return res.status(404).json({
          success: false,
          error: "Segment not found"
        });
      }

      // Recalculate segment to get fresh user count
      console.log(`Export: Recalculating segment ${segment.name} before manual export...`);
      const segmentResult = await segmentationService.calculateSegment(
        (segment.rules as any[]) || []
      );
      let userCount = segmentResult.userCount || 0;

      if (userCount === 0) {
        return res.status(400).json({
          success: false,
          error: "Segment has no users to export after recalculation."
        });
      }

      console.log(`Export: Found ${userCount} users to export for segment ${segment.name}`);

      // Create export job in Drizzle
      const jobId = nanoid();
      const [job] = await db
        .insert(exportJobsTable)
        .values({
          id: jobId,
          segmentId: segment.id,
          segmentName: segment.name,
          status: "pending",
          totalContacts: 0,
          processedContacts: 0,
          successfulContacts: 0,
          failedContacts: 0,
          progress: 0,
          logs: [
            {
              timestamp: new Date().toISOString(),
              level: "info",
              message: "Export job created, fetching segment contacts..."
            }
          ],
          failedContactDetails: []
        })
        .returning();

      // Start export in background
      (async () => {
        try {
          // Get contacts using the user aggregation service
          const limitToUse = Math.min(userCount, 100000);

          console.log("Fetching users for export, count:", userCount);

          const result = await userRepository.findUsers({ offset: 0, limit: limitToUse, sortBy: 'createdAt', sortOrder: 'desc' });

          console.log("Fetched users:", result.users.length);

          // Track phone validation statistics
          let phoneStats = {
            total: 0,
            valid: 0,
            invalid: 0,
            typosFixed: 0,
            countryCodesAdded: 0
          };

          const contacts = result.users
            .map((user: any) => {
              const rawPhone = user.phone || "";
              const userCountry = user.country || "";
              const phoneValidation = validateAndFormatPhone(
                rawPhone,
                userCountry
              );
              const validatedPhone = phoneValidation?.valid
                ? phoneValidation.formatted
                : "";

              if (rawPhone) {
                phoneStats.total++;
                if (phoneValidation?.valid) {
                  phoneStats.valid++;
                  if (phoneValidation.typoFixed) phoneStats.typosFixed++;
                  if (phoneValidation.countryCodeAdded)
                    phoneStats.countryCodesAdded++;
                } else {
                  phoneStats.invalid++;
                }
              }

              const fieldValues = [];

              if (userCountry) {
                fieldValues.push({
                  field: "Language",
                  value: userCountry.toLowerCase()
                });
              }

              if (user.consentEmail !== undefined) {
                fieldValues.push({
                  field: "GDPR Consent",
                  value: user.consentEmail ? "1" : "0"
                });
              }

              fieldValues.push({
                field: "SMS Consent",
                value: user.consentSms ? "1" : "0"
              });

              return {
                userId: user.userId || user.id || user.email,
                email: user.email,
                firstName: user.firstName || "",
                lastName: user.lastName || "",
                phone: validatedPhone,
                fieldValues
              };
            })
            .filter((c: any) => c.email);

          // Log phone validation stats
          await db
            .update(exportJobsTable)
            .set({
              logs: sql`${exportJobsTable.logs} || ${JSON.stringify([
                {
                  timestamp: new Date().toISOString(),
                  level: "info",
                  message: `Phone Validation: ${phoneStats.total} processed, ${phoneStats.valid} valid, ${phoneStats.invalid} invalid${phoneStats.typosFixed > 0 ? `, ${phoneStats.typosFixed} typos fixed` : ""}${phoneStats.countryCodesAdded > 0 ? `, ${phoneStats.countryCodesAdded} country codes added` : ""}`
                }
              ])}::jsonb`,
              updatedAt: new Date()
            })
            .where(eq(exportJobsTable.id, jobId));

          // Start ActiveCampaign export
          await activeCampaignService.exportSegmentContacts(
            jobId,
            contacts,
            segment.name
          );
        } catch (error: any) {
          console.error("Background export error:", error);
          await db
            .update(exportJobsTable)
            .set({
              status: "failed",
              completedAt: new Date(),
              updatedAt: new Date()
            })
            .where(eq(exportJobsTable.id, jobId));
        }
      })();

      res.json({
        success: true,
        data: {
          job: {
            _id: job.id,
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
        message: "Export job started successfully"
      });
    } catch (error: any) {
      console.error("Error starting export:", error);
      res.status(500).json({
        success: false,
        error: error.message || "Failed to start export"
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

      const conditions = [];
      if (status && typeof status === "string")
        conditions.push(eq(exportJobsTable.status, status));
      if (segmentId && typeof segmentId === "string")
        conditions.push(eq(exportJobsTable.segmentId, segmentId));

      const whereClause =
        conditions.length > 0 ? and(...conditions) : undefined;

      const jobs = await db
        .select()
        .from(exportJobsTable)
        .where(whereClause)
        .orderBy(desc(exportJobsTable.createdAt))
        .limit(Number(limit))
        .offset(Number(skip));

      const [countResult] = await db
        .select({ count: sql<number>`count(*)` })
        .from(exportJobsTable)
        .where(whereClause);

      res.json({
        success: true,
        data: {
          jobs: jobs.map((j) => ({ ...j, _id: j.id })),
          total: Number(countResult?.count || 0),
          limit: Number(limit),
          skip: Number(skip)
        }
      });
    } catch (error: any) {
      console.error("Error fetching export jobs:", error);
      res.status(500).json({
        success: false,
        error: error.message || "Failed to fetch export jobs"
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

      const [job] = await db
        .select()
        .from(exportJobsTable)
        .where(eq(exportJobsTable.id, jobId))
        .limit(1);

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
            _id: job.id,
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
      console.error("Error getting export job:", error);
      res.status(500).json({
        success: false,
        error: error.message || "Failed to get export job"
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

      const [job] = await db
        .select({ logs: exportJobsTable.logs })
        .from(exportJobsTable)
        .where(eq(exportJobsTable.id, jobId))
        .limit(1);

      if (!job) {
        return res.status(404).json({
          success: false,
          error: "Export job not found"
        });
      }

      let logs = (job.logs as any[]) || [];

      if (level && typeof level === "string") {
        logs = logs.filter((log: any) => log.level === level);
      }

      const limitNum = parseInt(limit as string, 10);
      logs = logs.slice(-limitNum);

      res.json({
        success: true,
        data: { logs }
      });
    } catch (error: any) {
      console.error("Error getting export job logs:", error);
      res.status(500).json({
        success: false,
        error: error.message || "Failed to get export job logs"
      });
    }
  });

  /**
   * List all export jobs for a segment
   * GET /api/export/activecampaign/segment/:segmentId/jobs
   */
  app.get(
    "/api/export/activecampaign/segment/:segmentId/jobs",
    async (req, res) => {
      try {
        const { segmentId } = req.params;

        const jobs = await db
          .select()
          .from(exportJobsTable)
          .where(eq(exportJobsTable.segmentId, segmentId))
          .orderBy(desc(exportJobsTable.createdAt))
          .limit(20);

        res.json({
          success: true,
          data: jobs.map((job) => ({
            _id: job.id,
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
        console.error("Error getting export jobs:", error);
        res.status(500).json({
          success: false,
          error: error.message || "Failed to get export jobs"
        });
      }
    }
  );

  /**
   * Cancel/stop an export job
   * POST /api/export/activecampaign/jobs/:jobId/cancel
   */
  app.post(
    "/api/export/activecampaign/jobs/:jobId/cancel",
    async (req, res) => {
      try {
        const { jobId } = req.params;

        const [job] = await db
          .select()
          .from(exportJobsTable)
          .where(eq(exportJobsTable.id, jobId))
          .limit(1);

        if (!job) {
          return res.status(404).json({
            success: false,
            error: "Export job not found"
          });
        }

        if (job.status !== "pending" && job.status !== "processing") {
          return res.status(400).json({
            success: false,
            error: `Cannot cancel job with status: ${job.status}`
          });
        }

        const currentLogs = (job.logs as any[]) || [];
        const [updatedJob] = await db
          .update(exportJobsTable)
          .set({
            status: "cancelled",
            completedAt: new Date(),
            cancelledAt: new Date(),
            logs: [
              ...currentLogs,
              {
                timestamp: new Date().toISOString(),
                level: "warning",
                message: "Export job cancelled by user"
              }
            ],
            updatedAt: new Date()
          })
          .where(eq(exportJobsTable.id, jobId))
          .returning();

        res.json({
          success: true,
          data: { job: { ...updatedJob, _id: updatedJob.id } },
          message: "Export job cancelled successfully"
        });
      } catch (error: any) {
        console.error("Error cancelling export job:", error);
        res.status(500).json({
          success: false,
          error: error.message || "Failed to cancel export job"
        });
      }
    }
  );

  /**
   * Retry failed contacts from a job
   * POST /api/export/activecampaign/jobs/:jobId/retry
   */
  app.post(
    "/api/export/activecampaign/jobs/:jobId/retry",
    async (req, res) => {
      try {
        const { jobId } = req.params;

        const [job] = await db
          .select()
          .from(exportJobsTable)
          .where(eq(exportJobsTable.id, jobId))
          .limit(1);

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

        const currentLogs = (job.logs as any[]) || [];
        const [updatedJob] = await db
          .update(exportJobsTable)
          .set({
            status: "processing",
            logs: [
              ...currentLogs,
              {
                timestamp: new Date().toISOString(),
                level: "info",
                message: `Retrying ${job.failedContacts} failed contacts...`
              }
            ],
            updatedAt: new Date()
          })
          .where(eq(exportJobsTable.id, jobId))
          .returning();

        // Start retry job in background
        const retryJobId = await activeCampaignService.retryFailedContacts(
          jobId
        );

        res.json({
          success: true,
          data: {
            retryJobId,
            job: updatedJob
              ? {
                  _id: updatedJob.id,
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
                }
              : null
          },
          message: "Retry job started successfully"
        });
      } catch (error: any) {
        console.error("Error retrying export:", error);
        res.status(500).json({
          success: false,
          error: error.message || "Failed to retry export"
        });
      }
    }
  );

  /**
   * Pause an export job
   * POST /api/export/activecampaign/jobs/:jobId/pause
   */
  app.post(
    "/api/export/activecampaign/jobs/:jobId/pause",
    async (req, res) => {
      try {
        const { jobId } = req.params;

        const [job] = await db
          .select()
          .from(exportJobsTable)
          .where(eq(exportJobsTable.id, jobId))
          .limit(1);

        if (!job) {
          return res.status(404).json({
            success: false,
            error: "Export job not found"
          });
        }

        if (job.status !== "processing") {
          return res.status(400).json({
            success: false,
            error: `Cannot pause job with status: ${job.status}. Only processing jobs can be paused.`
          });
        }

        const currentLogs = (job.logs as any[]) || [];
        const [updatedJob] = await db
          .update(exportJobsTable)
          .set({
            status: "paused",
            pausedAt: new Date(),
            logs: [
              ...currentLogs,
              {
                timestamp: new Date().toISOString(),
                level: "warning",
                message: "Export job paused by user"
              }
            ],
            updatedAt: new Date()
          })
          .where(eq(exportJobsTable.id, jobId))
          .returning();

        res.json({
          success: true,
          data: { job: { ...updatedJob, _id: updatedJob.id } },
          message: "Export job paused successfully"
        });
      } catch (error: any) {
        console.error("Error pausing export job:", error);
        res.status(500).json({
          success: false,
          error: error.message || "Failed to pause export job"
        });
      }
    }
  );

  /**
   * Resume a paused export job
   * POST /api/export/activecampaign/jobs/:jobId/resume
   */
  app.post(
    "/api/export/activecampaign/jobs/:jobId/resume",
    async (req, res) => {
      try {
        const { jobId } = req.params;

        const [job] = await db
          .select()
          .from(exportJobsTable)
          .where(eq(exportJobsTable.id, jobId))
          .limit(1);

        if (!job) {
          return res.status(404).json({
            success: false,
            error: "Export job not found"
          });
        }

        if (job.status !== "paused") {
          return res.status(400).json({
            success: false,
            error: `Cannot resume job with status: ${job.status}. Only paused jobs can be resumed.`
          });
        }

        const currentLogs = (job.logs as any[]) || [];
        const [updatedJob] = await db
          .update(exportJobsTable)
          .set({
            status: "processing",
            pausedAt: null,
            logs: [
              ...currentLogs,
              {
                timestamp: new Date().toISOString(),
                level: "info",
                message: "Export job resumed by user"
              }
            ],
            updatedAt: new Date()
          })
          .where(eq(exportJobsTable.id, jobId))
          .returning();

        console.log(
          "Export job resumed. Use retry endpoint to continue processing failed contacts."
        );

        res.json({
          success: true,
          data: { job: { ...updatedJob, _id: updatedJob.id } },
          message: "Export job resumed successfully"
        });
      } catch (error: any) {
        console.error("Error resuming export job:", error);
        res.status(500).json({
          success: false,
          error: error.message || "Failed to resume export job"
        });
      }
    }
  );

  /**
   * Export failed contacts as CSV
   * GET /api/export/activecampaign/jobs/:jobId/failed-contacts
   */
  app.get(
    "/api/export/activecampaign/jobs/:jobId/failed-contacts",
    async (req, res) => {
      try {
        const { jobId } = req.params;

        const [job] = await db
          .select({
            segmentName: exportJobsTable.segmentName,
            failedContactDetails: exportJobsTable.failedContactDetails
          })
          .from(exportJobsTable)
          .where(eq(exportJobsTable.id, jobId))
          .limit(1);

        if (!job) {
          return res.status(404).json({
            success: false,
            error: "Export job not found"
          });
        }

        const failedDetails = (job.failedContactDetails as any[]) || [];
        if (failedDetails.length === 0) {
          return res.status(404).json({
            success: false,
            error: "No failed contacts found for this job"
          });
        }

        const csvHeaders = "Email,User ID,Failure Reason\n";
        const csvRows = failedDetails
          .map((contact: any) => {
            const escapeCSV = (field: string) => {
              if (!field) return "";
              const stringField = String(field);
              if (
                stringField.includes(",") ||
                stringField.includes('"') ||
                stringField.includes("\n")
              ) {
                return `"${stringField.replace(/"/g, '""')}"`;
              }
              return stringField;
            };

            return [
              escapeCSV(contact.email),
              escapeCSV(contact.userId || ""),
              escapeCSV(contact.error)
            ].join(",");
          })
          .join("\n");

        const csvContent = csvHeaders + csvRows;

        const filename = `failed-contacts-${(job.segmentName || "export").replace(/[^a-z0-9]/gi, "-")}-${new Date().toISOString().split("T")[0]}.csv`;
        res.setHeader("Content-Type", "text/csv");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${filename}"`
        );

        res.send(csvContent);
      } catch (error: any) {
        console.error("Error exporting failed contacts:", error);
        res.status(500).json({
          success: false,
          error: error.message || "Failed to export failed contacts"
        });
      }
    }
  );
}
