import { CampaignModel } from '../models/Campaign.js';
import { sendGridService } from './sendgrid-service.js';
import { mongoSegmentationService } from './mongo-segmentation-service.js';
import { Segment } from '../models/Segment.js';
import { OptOut } from '../models/OptOut.js';

const BATCH_SIZE = parseInt(process.env.CAMPAIGN_BATCH_SIZE || '500');
const BATCH_DELAY_MS = parseInt(process.env.CAMPAIGN_BATCH_DELAY_MS || '1000');

const activeJobs = new Map<string, NodeJS.Timeout>();

function getNestedValue(obj: any, path: string): any {
  if (!obj || !path) return undefined;
  return path.split('.').reduce((current, key) => 
    current && current[key] !== undefined ? current[key] : undefined, obj
  );
}

function buildPersonalization(user: any, variableMappings?: Array<{variable: string; fieldPaths?: string[]; fieldPath?: string; fallback?: string; separator?: string}>): Record<string, any> {
  const personalization: Record<string, any> = {};

  if (variableMappings && variableMappings.length > 0) {
    for (const mapping of variableMappings) {
      if (!mapping.variable || typeof mapping.variable !== 'string') continue;
      
      const sanitizedVariable = mapping.variable.replace(/[^a-zA-Z0-9_\.]/g, '');
      if (!sanitizedVariable) continue;
      
      const fieldPaths = mapping.fieldPaths || (mapping.fieldPath ? [mapping.fieldPath] : []);
      if (fieldPaths.length === 0) continue;
      
      const separator = mapping.separator ?? ' ';
      const values: string[] = [];
      
      for (const fieldPath of fieldPaths) {
        if (typeof fieldPath !== 'string') continue;
        
        let value = getNestedValue(user, fieldPath);
        
        if (value === undefined && fieldPath === 'firstName') {
          value = user.profile?.firstName || user.firstName;
        }
        if (value === undefined && fieldPath === 'lastName') {
          value = user.profile?.lastName || user.lastName;
        }
        
        if (value !== undefined && value !== null && value !== '') {
          values.push(String(value));
        }
      }
      
      let finalValue = values.join(separator);
      if (!finalValue) {
        finalValue = typeof mapping.fallback === 'string' ? mapping.fallback : '';
      }
      
      personalization[sanitizedVariable] = finalValue;
    }
  } else {
    personalization.firstName = user.profile?.firstName || user.firstName || '';
    personalization.lastName = user.profile?.lastName || user.lastName || '';
  }

  personalization.email = user.email || '';
  personalization.source = user._source || user.userType || 'unknown';

  return personalization;
}

async function getSegmentUsersWithOffset(segmentId: string, offset: number, limit: number): Promise<{users: any[], total: number, sliceSize: number}> {
  const segment = await Segment.findById(segmentId);
  if (!segment) {
    throw new Error('Segment not found');
  }

  const segmentResult = await mongoSegmentationService.calculateSegment(segment.rules);
  
  if (segmentResult.userIds.length === 0) {
    return { users: [], total: 0, sliceSize: 0 };
  }

  const slicedUserIds = segmentResult.userIds.slice(offset, offset + limit);
  const actualSliceSize = slicedUserIds.length; // Track actual slice size for proper offset advancement
  
  if (slicedUserIds.length === 0) {
    return { users: [], total: segmentResult.userIds.length, sliceSize: 0 };
  }
  
  const { userRepository } = await import('./user-repository.js');
  const users = await userRepository.findUsersByIds(slicedUserIds, 'all');

  const uniqueEmails = new Map<string, any>();
  const sortedUsers = users.sort((a: any, b: any) => 
    (a._source === 'loyalty' ? 0 : 1) - (b._source === 'loyalty' ? 0 : 1)
  );
  
  sortedUsers.forEach((user: any) => {
    const email = (user.email || user.emailLower)?.toLowerCase();
    if (email && !uniqueEmails.has(email)) {
      uniqueEmails.set(email, user);
    }
  });

  const optOutEmails = await OptOut.find({}).select('email').lean();
  const optOutSet = new Set(optOutEmails.map((o: any) => o.email?.toLowerCase()));
  
  for (const email of Array.from(uniqueEmails.keys())) {
    if (optOutSet.has(email)) {
      uniqueEmails.delete(email);
    }
  }

  return {
    users: Array.from(uniqueEmails.values()),
    total: segmentResult.userIds.length,
    sliceSize: actualSliceSize
  };
}

async function processBatch(campaignId: string) {
  const campaign = await CampaignModel.findById(campaignId);
  
  if (!campaign) {
    console.log(`[CampaignWorker] Campaign ${campaignId} not found`);
    activeJobs.delete(campaignId);
    return;
  }

  if (campaign.status === 'paused') {
    console.log(`[CampaignWorker] Campaign ${campaignId} is paused`);
    activeJobs.delete(campaignId);
    return;
  }

  if (campaign.status !== 'sending') {
    console.log(`[CampaignWorker] Campaign ${campaignId} is not in sending state (${campaign.status})`);
    activeJobs.delete(campaignId);
    return;
  }

  try {
    const offset = campaign.last_processed_offset || 0;
    const { users, total, sliceSize } = await getSegmentUsersWithOffset(campaign.segment_id, offset, BATCH_SIZE);

    if (campaign.total_emails === 0 && total > 0) {
      campaign.total_emails = total;
      await campaign.save();
    }

    // Check if we've processed all segment IDs (offset >= total)
    if (offset >= total) {
      console.log(`[CampaignWorker] Campaign ${campaignId} completed - all segment IDs processed`);
      campaign.status = 'completed';
      campaign.completed_at = new Date();
      await campaign.save();
      activeJobs.delete(campaignId);
      return;
    }

    // If no users in this batch (all filtered), advance offset and continue
    if (users.length === 0) {
      campaign.last_processed_offset = offset + sliceSize;
      await campaign.save();
      console.log(`[CampaignWorker] Batch skipped (all filtered), advancing offset to ${campaign.last_processed_offset}`);
      const timeout = setTimeout(() => processBatch(campaignId), 100);
      activeJobs.set(campaignId, timeout);
      return;
    }

    const variableMappings = (campaign as any).template_config?.variableMappings;
    
    const personalizations = users.map((user: any) => ({
      to: [{ email: user.email || user.emailLower }],
      dynamic_template_data: buildPersonalization(user, variableMappings),
      custom_args: {
        campaign_id: campaignId
      }
    }));

    let sentCount = 0;
    let failedCount = 0;
    let lastProcessedEmail: string | null = null;

    try {
      await sendGridService.sendBatch({
        templateId: campaign.sendgrid_template_id,
        fromEmail: campaign.from_email,
        fromName: campaign.from_name,
        category: campaign.category || campaign.slug,
        asmGroupId: campaign.asm_group_id || undefined,
        ipPool: campaign.ip_pool || undefined,
        personalizations
      });

      sentCount = users.length;
      lastProcessedEmail = users[users.length - 1]?.email || null;
      console.log(`[CampaignWorker] Batch sent successfully: ${sentCount} emails for campaign ${campaignId}`);

    } catch (error: any) {
      console.error(`[CampaignWorker] Batch send failed for campaign ${campaignId}:`, error.message);
      failedCount = users.length;
      lastProcessedEmail = users[users.length - 1]?.email || null;
      
      if (error.message?.includes('Rate limited')) {
        console.log(`[CampaignWorker] Rate limited - pausing campaign ${campaignId}`);
        // Still advance offset to avoid infinite retry of same batch
        campaign.last_processed_offset = offset + sliceSize;
        campaign.failed_count = (campaign.failed_count || 0) + failedCount;
        campaign.last_processed_email = lastProcessedEmail;
        campaign.status = 'paused';
        await campaign.save();
        activeJobs.delete(campaignId);
        return;
      }
    }

    campaign.sent_count = (campaign.sent_count || 0) + sentCount;
    campaign.failed_count = (campaign.failed_count || 0) + failedCount;
    // CRITICAL: Always advance by sliceSize to avoid duplicate processing
    campaign.last_processed_offset = offset + sliceSize;
    campaign.last_processed_email = lastProcessedEmail;
    await campaign.save();

    console.log(`[CampaignWorker] Batch complete for ${campaignId}: ${sentCount} sent, ${failedCount} failed, progress: ${campaign.last_processed_offset}/${campaign.total_emails}`);

    const timeout = setTimeout(() => processBatch(campaignId), BATCH_DELAY_MS);
    activeJobs.set(campaignId, timeout);

  } catch (error: any) {
    console.error(`[CampaignWorker] Error processing batch for campaign ${campaignId}:`, error);
    // Advance offset even on error to prevent infinite retry
    campaign.last_processed_offset = (campaign.last_processed_offset || 0) + BATCH_SIZE;
    campaign.status = 'failed';
    await campaign.save();
    activeJobs.delete(campaignId);
  }
}

export async function startCampaignJob(campaignId: string): Promise<void> {
  const campaign = await CampaignModel.findById(campaignId);
  
  if (!campaign) {
    throw new Error('Campaign not found');
  }

  if (activeJobs.has(campaignId)) {
    console.log(`[CampaignWorker] Campaign ${campaignId} is already being processed`);
    return;
  }

  if (!['draft', 'paused', 'failed', 'scheduled'].includes(campaign.status)) {
    throw new Error(`Cannot start campaign with status: ${campaign.status}`);
  }

  const now = Date.now();
  
  // If campaign has a future send_at and is not already scheduled status (being triggered by scheduler),
  // set it to scheduled status and let the scheduler pick it up
  if (campaign.send_at && campaign.send_at > now && campaign.status !== 'scheduled') {
    campaign.status = 'scheduled';
    await campaign.save();
    console.log(`[CampaignWorker] Campaign ${campaignId} scheduled for ${new Date(campaign.send_at).toLocaleString()}`);
    console.log(`📅 Scheduler will pick up this campaign when send_at time arrives`);
    return;
  }

  campaign.status = 'sending';
  campaign.started_at = campaign.started_at || new Date();
  await campaign.save();

  console.log(`[CampaignWorker] Started processing campaign ${campaignId}`);
  
  setTimeout(() => processBatch(campaignId), 1000);
}

export async function pauseCampaignJob(campaignId: string): Promise<void> {
  const timeout = activeJobs.get(campaignId);
  if (timeout) {
    clearTimeout(timeout);
    activeJobs.delete(campaignId);
  }

  await CampaignModel.findByIdAndUpdate(campaignId, { status: 'paused' });
  console.log(`[CampaignWorker] Paused campaign ${campaignId}`);
}

export async function resumeCampaignJob(campaignId: string): Promise<void> {
  const campaign = await CampaignModel.findById(campaignId);
  
  if (!campaign) {
    throw new Error('Campaign not found');
  }

  if (campaign.status !== 'paused') {
    throw new Error('Only paused campaigns can be resumed');
  }

  campaign.status = 'sending';
  await campaign.save();

  console.log(`[CampaignWorker] Resumed campaign ${campaignId} from offset ${campaign.last_processed_offset}`);
  
  setTimeout(() => processBatch(campaignId), 1000);
}

export async function getCampaignJobStatus(campaignId: string): Promise<{
  isActive: boolean;
  status: string;
  progress: {
    total: number;
    sent: number;
    failed: number;
    percentage: number;
  };
}> {
  const campaign = await CampaignModel.findById(campaignId);
  
  if (!campaign) {
    throw new Error('Campaign not found');
  }

  const total = campaign.total_emails || 0;
  const sent = campaign.sent_count || 0;
  const failed = campaign.failed_count || 0;

  return {
    isActive: activeJobs.has(campaignId),
    status: campaign.status,
    progress: {
      total,
      sent,
      failed,
      percentage: total > 0 ? Math.round((sent + failed) / total * 100) : 0
    }
  };
}

export function getActiveCampaignJobs(): string[] {
  return Array.from(activeJobs.keys());
}
