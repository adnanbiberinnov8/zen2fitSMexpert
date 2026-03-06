import { db } from '../db';
import { campaignsTable, segmentsTable, optOutsTable, usersTable } from '@shared/pg-schema';
import { eq, and, inArray, sql } from 'drizzle-orm';
import { sendGridService } from './sendgrid-service.js';
import { sendTemplateEmail } from './sendgrid.js';
import { campaignService } from './campaign-service.js';

const BATCH_SIZE = parseInt(process.env.CAMPAIGN_BATCH_SIZE || '500');
const BATCH_DELAY_MS = parseInt(process.env.CAMPAIGN_BATCH_DELAY_MS || '1000');

const activeJobs = new Map<string, NodeJS.Timeout>();

async function getSegmentUsersWithOffset(segmentId: string, offset: number, limit: number): Promise<{ users: any[]; total: number; sliceSize: number }> {
  const [segment] = await db.select().from(segmentsTable).where(eq(segmentsTable.id, segmentId)).limit(1);
  if (!segment) throw new Error('Segment not found');

  const { segmentationService } = await import('./segmentation-service.js');
  const segmentResult = await segmentationService.calculateSegment(segment.rules as any[]);

  if (segmentResult.userIds.length === 0) return { users: [], total: 0, sliceSize: 0 };

  const slicedUserIds = segmentResult.userIds.slice(offset, offset + limit);
  if (slicedUserIds.length === 0) return { users: [], total: segmentResult.userIds.length, sliceSize: 0 };

  const users = await db.select().from(usersTable).where(inArray(usersTable.id, slicedUserIds));

  // Filter opt-outs
  const optOuts = await db.select({ emailLower: optOutsTable.emailLower }).from(optOutsTable);
  const optOutSet = new Set(optOuts.map(o => o.emailLower));

  const filteredUsers = users.filter(u => !optOutSet.has(u.emailLower));

  return {
    users: filteredUsers,
    total: segmentResult.userIds.length,
    sliceSize: slicedUserIds.length,
  };
}

async function processBatch(campaignId: string) {
  const [campaign] = await db.select().from(campaignsTable).where(eq(campaignsTable.id, campaignId)).limit(1);
  if (!campaign) { activeJobs.delete(campaignId); return; }
  if (campaign.status === 'paused') { activeJobs.delete(campaignId); return; }
  if (campaign.status !== 'sending') { activeJobs.delete(campaignId); return; }

  try {
    const offset = campaign.lastProcessedOffset || 0;

    // Manual emails (no segment) — send directly to listed recipients
    const manualEmails = (campaign.templateConfig as any)?.manualEmails as string[] | undefined;
    if (!campaign.segmentId && manualEmails && manualEmails.length > 0) {
      if (offset >= manualEmails.length) {
        await db.update(campaignsTable).set({ status: 'completed', completedAt: new Date(), updatedAt: new Date() }).where(eq(campaignsTable.id, campaignId));
        activeJobs.delete(campaignId);
        return;
      }

      const batch = manualEmails.slice(offset, offset + BATCH_SIZE);
      const personalizations = batch.map(email => ({
        to: [{ email }],
        dynamic_template_data: { email },
        custom_args: { campaign_id: campaignId },
      }));

      let sentCount = 0;
      let failedCount = 0;
      for (const email of batch) {
        const result = await sendTemplateEmail({
          to: email,
          templateId: campaign.sendgridTemplateId!,
          from: { email: campaign.fromEmail!, name: campaign.fromName || undefined },
          dynamicTemplateData: { email },
        });
        if (result.success) {
          sentCount++;
        } else {
          console.error(`[CampaignWorker] Manual email to ${email} failed:`, result.error);
          failedCount++;
        }
      }

      await db.update(campaignsTable).set({
        totalEmails: manualEmails.length,
        sentCount: (campaign.sentCount || 0) + sentCount,
        failedCount: (campaign.failedCount || 0) + failedCount,
        lastProcessedOffset: offset + batch.length,
        ...(offset + batch.length >= manualEmails.length ? { status: 'completed', completedAt: new Date() } : {}),
        updatedAt: new Date(),
      }).where(eq(campaignsTable.id, campaignId));

      if (offset + batch.length < manualEmails.length) {
        const timeout = setTimeout(() => processBatch(campaignId), BATCH_DELAY_MS);
        activeJobs.set(campaignId, timeout);
      } else {
        activeJobs.delete(campaignId);
      }
      return;
    }

    const { users, total, sliceSize } = await getSegmentUsersWithOffset(campaign.segmentId!, offset, BATCH_SIZE);

    if ((campaign.totalEmails || 0) === 0 && total > 0) {
      await db.update(campaignsTable).set({ totalEmails: total }).where(eq(campaignsTable.id, campaignId));
    }

    if (offset >= total) {
      await db.update(campaignsTable).set({ status: 'completed', completedAt: new Date(), updatedAt: new Date() }).where(eq(campaignsTable.id, campaignId));
      activeJobs.delete(campaignId);
      return;
    }

    if (users.length === 0) {
      await db.update(campaignsTable).set({ lastProcessedOffset: offset + sliceSize }).where(eq(campaignsTable.id, campaignId));
      const timeout = setTimeout(() => processBatch(campaignId), 100);
      activeJobs.set(campaignId, timeout);
      return;
    }

    const variableMappings = (campaign.templateConfig as any)?.variableMappings;
    const personalizations = users.map((user: any) => ({
      to: [{ email: user.email }],
      dynamic_template_data: campaignService.buildPersonalization(user, variableMappings),
      custom_args: { campaign_id: campaignId },
    }));

    let sentCount = 0;
    let failedCount = 0;

    try {
      await sendGridService.sendBatch({
        templateId: campaign.sendgridTemplateId!,
        fromEmail: campaign.fromEmail!,
        fromName: campaign.fromName!,
        category: campaign.category || campaign.slug,
        asmGroupId: campaign.asmGroupId || undefined,
        ipPool: campaign.ipPool || undefined,
        personalizations,
      });
      sentCount = users.length;
    } catch (error: any) {
      console.error(`[CampaignWorker] Batch send failed:`, error.message);
      failedCount = users.length;
      if (error.message?.includes('Rate limited')) {
        await db.update(campaignsTable).set({
          lastProcessedOffset: offset + sliceSize,
          failedCount: (campaign.failedCount || 0) + failedCount,
          status: 'paused',
          updatedAt: new Date(),
        }).where(eq(campaignsTable.id, campaignId));
        activeJobs.delete(campaignId);
        return;
      }
    }

    await db.update(campaignsTable).set({
      sentCount: (campaign.sentCount || 0) + sentCount,
      failedCount: (campaign.failedCount || 0) + failedCount,
      lastProcessedOffset: offset + sliceSize,
      updatedAt: new Date(),
    }).where(eq(campaignsTable.id, campaignId));

    const timeout = setTimeout(() => processBatch(campaignId), BATCH_DELAY_MS);
    activeJobs.set(campaignId, timeout);
  } catch (error: any) {
    console.error(`[CampaignWorker] Error:`, error);
    await db.update(campaignsTable).set({
      lastProcessedOffset: (campaign.lastProcessedOffset || 0) + BATCH_SIZE,
      status: 'failed',
      updatedAt: new Date(),
    }).where(eq(campaignsTable.id, campaignId));
    activeJobs.delete(campaignId);
  }
}

export async function startCampaignJob(campaignId: string): Promise<void> {
  const [campaign] = await db.select().from(campaignsTable).where(eq(campaignsTable.id, campaignId)).limit(1);
  if (!campaign) throw new Error('Campaign not found');
  if (activeJobs.has(campaignId)) return;
  if (!['draft', 'paused', 'failed', 'scheduled'].includes(campaign.status)) throw new Error(`Cannot start campaign with status: ${campaign.status}`);

  const now = Math.floor(Date.now() / 1000);
  if (campaign.sendAt && campaign.sendAt > now && campaign.status !== 'scheduled') {
    await db.update(campaignsTable).set({ status: 'scheduled', updatedAt: new Date() }).where(eq(campaignsTable.id, campaignId));
    return;
  }

  await db.update(campaignsTable).set({
    status: 'sending',
    startedAt: campaign.startedAt || new Date(),
    updatedAt: new Date(),
  }).where(eq(campaignsTable.id, campaignId));

  setTimeout(() => processBatch(campaignId), 1000);
}

export async function pauseCampaignJob(campaignId: string): Promise<void> {
  const timeout = activeJobs.get(campaignId);
  if (timeout) { clearTimeout(timeout); activeJobs.delete(campaignId); }
  await db.update(campaignsTable).set({ status: 'paused', updatedAt: new Date() }).where(eq(campaignsTable.id, campaignId));
}

export async function resumeCampaignJob(campaignId: string): Promise<void> {
  const [campaign] = await db.select().from(campaignsTable).where(eq(campaignsTable.id, campaignId)).limit(1);
  if (!campaign) throw new Error('Campaign not found');
  if (campaign.status !== 'paused') throw new Error('Only paused campaigns can be resumed');

  await db.update(campaignsTable).set({ status: 'sending', updatedAt: new Date() }).where(eq(campaignsTable.id, campaignId));
  setTimeout(() => processBatch(campaignId), 1000);
}

export async function getCampaignJobStatus(campaignId: string) {
  const [campaign] = await db.select().from(campaignsTable).where(eq(campaignsTable.id, campaignId)).limit(1);
  if (!campaign) throw new Error('Campaign not found');
  const total = campaign.totalEmails || 0;
  const sent = campaign.sentCount || 0;
  const failed = campaign.failedCount || 0;
  return {
    isActive: activeJobs.has(campaignId),
    status: campaign.status,
    progress: { total, sent, failed, percentage: total > 0 ? Math.round((sent + failed) / total * 100) : 0 },
  };
}

export function getActiveCampaignJobs(): string[] {
  return Array.from(activeJobs.keys());
}
