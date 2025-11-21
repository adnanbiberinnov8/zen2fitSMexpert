import { nanoid } from "nanoid";
import { ActivityLogModel } from "../models/ActivityLog";
import type { ActivityLog } from "@shared/schema";

class ActivityLogger {
  async log(params: {
    userId?: string;
    username: string;
    action: string;
    entityType?: string;
    entityId?: string;
    entityName?: string;
    details?: string;
    metadata?: Record<string, any>;
  }): Promise<void> {
    try {
      const log = new ActivityLogModel({
        _id: nanoid(),
        timestamp: new Date(),
        userId: params.userId,
        username: params.username,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        entityName: params.entityName,
        details: params.details,
        metadata: params.metadata,
      });

      await log.save();
    } catch (error) {
      console.error("Failed to log activity:", error);
      // Don't throw - logging failures shouldn't break the main flow
    }
  }

  // Authentication activities
  async logLogin(username: string, userId?: string) {
    await this.log({
      userId,
      username,
      action: "login",
      details: `User ${username} logged in`,
    });
  }

  async logLogout(username: string, userId?: string) {
    await this.log({
      userId,
      username,
      action: "logout",
      details: `User ${username} logged out`,
    });
  }

  // Segment activities
  async logSegmentCreated(username: string, segmentId: string, segmentName: string, userId?: string) {
    await this.log({
      userId,
      username,
      action: "segment_created",
      entityType: "segment",
      entityId: segmentId,
      entityName: segmentName,
      details: `Created segment "${segmentName}"`,
    });
  }

  async logSegmentUpdated(username: string, segmentId: string, segmentName: string, userId?: string) {
    await this.log({
      userId,
      username,
      action: "segment_updated",
      entityType: "segment",
      entityId: segmentId,
      entityName: segmentName,
      details: `Updated segment "${segmentName}"`,
    });
  }

  async logSegmentDeleted(username: string, segmentId: string, segmentName: string, userId?: string) {
    await this.log({
      userId,
      username,
      action: "segment_deleted",
      entityType: "segment",
      entityId: segmentId,
      entityName: segmentName,
      details: `Deleted segment "${segmentName}"`,
    });
  }

  async logSegmentRecalculated(username: string, segmentId: string, segmentName: string, userCount: number, userId?: string) {
    await this.log({
      userId,
      username,
      action: "segment_recalculated",
      entityType: "segment",
      entityId: segmentId,
      entityName: segmentName,
      details: `Recalculated segment "${segmentName}" - ${userCount} users`,
      metadata: { userCount },
    });
  }

  async logAllSegmentsRecalculated(username: string, segmentCount: number, userId?: string) {
    await this.log({
      userId,
      username,
      action: "all_segments_recalculated",
      details: `Recalculated all segments (${segmentCount} segments)`,
      metadata: { segmentCount },
    });
  }

  // Campaign activities
  async logCampaignCreated(username: string, campaignId: string, campaignName: string, userId?: string) {
    await this.log({
      userId,
      username,
      action: "campaign_created",
      entityType: "campaign",
      entityId: campaignId,
      entityName: campaignName,
      details: `Created campaign "${campaignName}"`,
    });
  }

  async logCampaignSent(username: string, campaignId: string, campaignName: string, recipientCount: number, userId?: string) {
    await this.log({
      userId,
      username,
      action: "campaign_sent",
      entityType: "campaign",
      entityId: campaignId,
      entityName: campaignName,
      details: `Sent campaign "${campaignName}" to ${recipientCount} recipients`,
      metadata: { recipientCount },
    });
  }

  async logCampaignScheduled(username: string, campaignId: string, campaignName: string, sendAt: Date, userId?: string) {
    await this.log({
      userId,
      username,
      action: "campaign_scheduled",
      entityType: "campaign",
      entityId: campaignId,
      entityName: campaignName,
      details: `Scheduled campaign "${campaignName}" for ${sendAt.toLocaleString()}`,
      metadata: { sendAt: sendAt.toISOString() },
    });
  }

  async logCampaignCloned(username: string, originalId: string, newId: string, newName: string, userId?: string) {
    await this.log({
      userId,
      username,
      action: "campaign_cloned",
      entityType: "campaign",
      entityId: newId,
      entityName: newName,
      details: `Cloned campaign to "${newName}"`,
      metadata: { originalCampaignId: originalId },
    });
  }

  // Export job activities
  async logExportJobCreated(username: string, jobId: string, segmentName: string, jobType: string, userId?: string) {
    await this.log({
      userId,
      username,
      action: "export_job_created",
      entityType: "export_job",
      entityId: jobId,
      entityName: segmentName,
      details: `Created ${jobType} export job for segment "${segmentName}"`,
      metadata: { jobType },
    });
  }

  async logExportJobCompleted(username: string, jobId: string, segmentName: string, contactCount: number, userId?: string) {
    await this.log({
      userId,
      username,
      action: "export_job_completed",
      entityType: "export_job",
      entityId: jobId,
      entityName: segmentName,
      details: `Completed export job for "${segmentName}" - ${contactCount} contacts`,
      metadata: { contactCount },
    });
  }

  async logExportJobFailed(username: string, jobId: string, segmentName: string, error: string, userId?: string) {
    await this.log({
      userId,
      username,
      action: "export_job_failed",
      entityType: "export_job",
      entityId: jobId,
      entityName: segmentName,
      details: `Export job failed for "${segmentName}": ${error}`,
      metadata: { error },
    });
  }

  // System job activities
  async logSystemJobStarted(username: string, jobId: string, jobType: string, userId?: string) {
    await this.log({
      userId,
      username,
      action: "system_job_started",
      entityType: "system_job",
      entityId: jobId,
      entityName: jobType,
      details: `Started system job: ${jobType}`,
      metadata: { jobType },
    });
  }

  async logSystemJobCompleted(username: string, jobId: string, jobType: string, duration: number, userId?: string) {
    await this.log({
      userId,
      username,
      action: "system_job_completed",
      entityType: "system_job",
      entityId: jobId,
      entityName: jobType,
      details: `Completed system job: ${jobType} in ${Math.round(duration / 1000)}s`,
      metadata: { jobType, durationMs: duration },
    });
  }

  async logSystemJobFailed(username: string, jobId: string, jobType: string, error: string, userId?: string) {
    await this.log({
      userId,
      username,
      action: "system_job_failed",
      entityType: "system_job",
      entityId: jobId,
      entityName: jobType,
      details: `System job failed: ${jobType} - ${error}`,
      metadata: { jobType, error },
    });
  }

  // User management activities
  async logUserCreated(username: string, newUsername: string, role: string, userId?: string) {
    await this.log({
      userId,
      username,
      action: "user_created",
      details: `Created new ${role} user: ${newUsername}`,
      metadata: { newUsername, role },
    });
  }
}

export const activityLogger = new ActivityLogger();
