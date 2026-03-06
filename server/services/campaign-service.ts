import { db } from '../db';
import {
  campaignsTable,
  recipientsTable,
  campaignEventsTable,
  optOutsTable,
  segmentsTable,
  type CampaignRecord,
  type InsertCampaignRecord,
} from '@shared/pg-schema';
import { eq, and, sql, desc, inArray, count, lte } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { sendGridService } from './sendgrid-service.js';
import { userEmailInteractionService } from './user-email-interaction-service.js';
import type { CampaignCreate, CampaignClone, CampaignMetrics } from '../../shared/campaign-schema.js';

const campaignCategoryCache = new Map<string, { campaignId: string | null; cachedAt: number }>();
const CACHE_TTL_MS = 60000;

function getCachedCampaignByCategory(category: string): string | null | undefined {
  const cached = campaignCategoryCache.get(category.toLowerCase());
  if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
    return cached.campaignId;
  }
  return undefined;
}

function setCachedCampaignByCategory(category: string, campaignId: string | null): void {
  campaignCategoryCache.set(category.toLowerCase(), { campaignId, cachedAt: Date.now() });
  if (campaignCategoryCache.size > 1000) {
    const oldestKey = campaignCategoryCache.keys().next().value;
    if (oldestKey) campaignCategoryCache.delete(oldestKey);
  }
}

export class CampaignService {
  private createSlug(name: string): string {
    return name.toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .trim();
  }

  private async generateUniqueSlug(baseName: string): Promise<string> {
    let slug = this.createSlug(baseName);
    let counter = 1;
    while (true) {
      const existing = await db.select({ id: campaignsTable.id })
        .from(campaignsTable)
        .where(eq(campaignsTable.slug, slug))
        .limit(1);
      if (existing.length === 0) break;
      slug = `${this.createSlug(baseName)}-${counter}`;
      counter++;
    }
    return slug;
  }

  private getNestedValue(obj: any, path: string): any {
    if (!obj || !path) return undefined;
    return path.split('.').reduce((current, key) =>
      current && current[key] !== undefined ? current[key] : undefined, obj
    );
  }

  buildPersonalization(user: any, variableMappings?: Array<{ variable: string; fieldPaths?: string[]; fieldPath?: string; fallback?: string; separator?: string }>): Record<string, any> {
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
          let value = this.getNestedValue(user, fieldPath);
          if (value === undefined && fieldPath === 'firstName') value = user.firstName;
          if (value === undefined && fieldPath === 'lastName') value = user.lastName;
          if (value !== undefined && value !== null && value !== '') values.push(String(value));
        }
        let finalValue = values.join(separator);
        if (!finalValue) finalValue = typeof mapping.fallback === 'string' ? mapping.fallback : '';
        personalization[sanitizedVariable] = finalValue;
      }
    } else {
      personalization.firstName = user.firstName || '';
      personalization.lastName = user.lastName || '';
    }

    personalization.email = user.email || '';
    personalization.source = user.userType || 'unknown';
    return personalization;
  }

  async createCampaign(data: CampaignCreate): Promise<CampaignRecord> {
    const slug = await this.generateUniqueSlug(data.name);
    const [campaign] = await db.insert(campaignsTable).values({
      id: nanoid(),
      name: data.name,
      slug,
      folder: data.folder || '',
      segmentId: data.segment_id || null,
      sendgridTemplateId: data.sendgrid_template_id,
      fromEmail: data.from_email || process.env.SENDER_EMAIL || 'campaigns@yourcompany.com',
      fromName: data.from_name || process.env.SENDER_NAME || 'Your Company',
      subjectOverride: data.subject_override || null,
      category: data.category || slug,
      asmGroupId: data.asm_group_id || null,
      ipPool: data.ip_pool || null,
      sendAt: data.send_at || null,
      status: data.send_at ? 'scheduled' : 'draft',
      templateConfig: {
        ...(data.template_config || {}),
        ...(data.manual_emails?.length ? { manualEmails: data.manual_emails } : {}),
      },
    }).returning();
    return campaign;
  }

  async cloneCampaign(campaignId: string, overrides: CampaignClone = {}): Promise<CampaignRecord> {
    const [parent] = await db.select().from(campaignsTable).where(eq(campaignsTable.id, campaignId)).limit(1);
    if (!parent) throw new Error('Parent campaign not found');

    const slug = await this.generateUniqueSlug(`${parent.name}-copy`);
    const [cloned] = await db.insert(campaignsTable).values({
      id: nanoid(),
      name: `${parent.name} (Copy)`,
      slug,
      folder: parent.folder || '',
      segmentId: overrides.segment_id || parent.segmentId,
      sendgridTemplateId: overrides.sendgrid_template_id || parent.sendgridTemplateId,
      fromEmail: parent.fromEmail,
      fromName: parent.fromName,
      subjectOverride: parent.subjectOverride,
      category: slug,
      asmGroupId: parent.asmGroupId,
      ipPool: parent.ipPool,
      sendAt: overrides.send_at || null,
      status: 'draft',
      parentCampaignId: parent.id,
    }).returning();
    return cloned;
  }

  async materializeRecipients(campaignId: string): Promise<{ count: number; sample: any[]; optOutCount?: number }> {
    const [campaign] = await db.select().from(campaignsTable).where(eq(campaignsTable.id, campaignId)).limit(1);
    if (!campaign) throw new Error('Campaign not found');

    // Clear existing recipients
    await db.delete(recipientsTable).where(eq(recipientsTable.campaignId, campaignId));

    // Get segment
    const [segment] = await db.select().from(segmentsTable).where(eq(segmentsTable.id, campaign.segmentId!)).limit(1);
    if (!segment) throw new Error('Segment not found');

    // Calculate segment users
    const { segmentationService } = await import('./segmentation-service.js');
    const segmentResult = await segmentationService.calculateSegment(segment.rules as any[]);
    if (segmentResult.userIds.length === 0) throw new Error('Segment contains no users');

    // Get opt-out emails
    const optOuts = await db.select({ emailLower: optOutsTable.emailLower }).from(optOutsTable);
    const optOutSet = new Set(optOuts.map(o => o.emailLower));

    // Get users
    const { userRepository } = await import('./user-repository.js');
    const { usersTable } = await import('@shared/pg-schema');
    const users = await db.select().from(usersTable).where(inArray(usersTable.id, segmentResult.userIds.slice(0, 10000)));

    // Deduplicate by email, filter opt-outs
    const uniqueEmails = new Map<string, any>();
    let optOutCount = 0;
    for (const user of users) {
      const emailLower = user.emailLower;
      if (optOutSet.has(emailLower)) { optOutCount++; continue; }
      if (!uniqueEmails.has(emailLower)) uniqueEmails.set(emailLower, user);
    }

    const variableMappings = (campaign.templateConfig as any)?.variableMappings;
    const recipientValues: any[] = [];
    for (const [, user] of uniqueEmails) {
      recipientValues.push({
        id: nanoid(),
        campaignId,
        userId: user.id,
        email: user.email,
        personalization: this.buildPersonalization(user, variableMappings),
        status: 'queued',
      });
    }

    // Batch insert recipients
    if (recipientValues.length > 0) {
      for (let i = 0; i < recipientValues.length; i += 1000) {
        await db.insert(recipientsTable).values(recipientValues.slice(i, i + 1000));
      }
    }

    await db.update(campaignsTable)
      .set({ optOutCount, updatedAt: new Date() })
      .where(eq(campaignsTable.id, campaignId));

    const sample = recipientValues.slice(0, 50).map(r => ({
      email: r.email,
      personalization: r.personalization,
    }));

    return { count: recipientValues.length, sample, optOutCount };
  }

  async queueCampaign(campaignId: string): Promise<CampaignRecord> {
    const [campaign] = await db.select().from(campaignsTable).where(eq(campaignsTable.id, campaignId)).limit(1);
    if (!campaign) throw new Error('Campaign not found');
    if (!['draft', 'scheduled'].includes(campaign.status)) throw new Error('Only draft or scheduled campaigns can be queued');

    const [recipientResult] = await db.select({ c: count() }).from(recipientsTable)
      .where(and(eq(recipientsTable.campaignId, campaignId), eq(recipientsTable.status, 'queued')));
    if (!recipientResult || recipientResult.c === 0) throw new Error('No recipients to send to. Please materialize recipients first.');

    const now = Math.floor(Date.now() / 1000);
    if (campaign.sendAt && campaign.sendAt > now) {
      const [updated] = await db.update(campaignsTable).set({ status: 'scheduled', updatedAt: new Date() }).where(eq(campaignsTable.id, campaignId)).returning();
      return updated;
    }

    const [updated] = await db.update(campaignsTable).set({ status: 'queued', updatedAt: new Date() }).where(eq(campaignsTable.id, campaignId)).returning();
    setImmediate(() => this.processCampaignSending(campaignId));
    return updated;
  }

  async sendCampaignBatch(campaignId: string, batchSize = 500): Promise<{ sent: number; failed: number }> {
    const [campaign] = await db.select().from(campaignsTable).where(eq(campaignsTable.id, campaignId)).limit(1);
    if (!campaign) throw new Error('Campaign not found');

    const recipients = await db.select().from(recipientsTable)
      .where(and(eq(recipientsTable.campaignId, campaignId), eq(recipientsTable.status, 'queued')))
      .limit(batchSize);

    if (recipients.length === 0) return { sent: 0, failed: 0 };

    const personalizations = recipients.map(r => ({
      to: [{ email: r.email }],
      dynamic_template_data: r.personalization,
      custom_args: { campaign_id: campaignId, recipient_id: r.id },
    }));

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

      const recipientIds = recipients.map(r => r.id);
      await db.update(recipientsTable).set({ status: 'sent' }).where(inArray(recipientsTable.id, recipientIds));
      return { sent: recipients.length, failed: 0 };
    } catch (error: any) {
      const recipientIds = recipients.map(r => r.id);
      await db.update(recipientsTable).set({ status: 'failed', error: error.message || 'Unknown error' }).where(inArray(recipientsTable.id, recipientIds));
      if (error.message?.includes('Rate limited')) throw error;
      return { sent: 0, failed: recipients.length };
    }
  }

  private async processCampaignSending(campaignId: string): Promise<void> {
    try {
      const [campaign] = await db.select().from(campaignsTable).where(eq(campaignsTable.id, campaignId)).limit(1);
      if (!campaign || !['queued', 'paused'].includes(campaign.status)) return;

      await db.update(campaignsTable).set({ status: 'sending', updatedAt: new Date() }).where(eq(campaignsTable.id, campaignId));

      let totalSent = 0;
      let totalFailed = 0;

      while (true) {
        const result = await this.sendCampaignBatch(campaignId, 500);
        totalSent += result.sent;
        totalFailed += result.failed;
        if (result.sent === 0) break;
        await new Promise(resolve => setTimeout(resolve, result.failed > 0 ? 5000 : 1000));
      }

      const finalStatus = totalFailed > 0 && totalSent === 0 ? 'failed' : 'completed';
      await db.update(campaignsTable).set({
        status: finalStatus,
        completedAt: new Date(),
        sentCount: totalSent,
        failedCount: totalFailed,
        updatedAt: new Date(),
      }).where(eq(campaignsTable.id, campaignId));
    } catch (error) {
      console.error('Campaign sending failed:', error);
      await db.update(campaignsTable).set({ status: 'failed', updatedAt: new Date() }).where(eq(campaignsTable.id, campaignId));
    }
  }

  async pauseCampaign(campaignId: string): Promise<CampaignRecord> {
    const [campaign] = await db.select().from(campaignsTable).where(eq(campaignsTable.id, campaignId)).limit(1);
    if (!campaign) throw new Error('Campaign not found');
    if (campaign.status !== 'sending' && campaign.status !== 'queued') throw new Error('Only sending or queued campaigns can be paused');
    const [updated] = await db.update(campaignsTable).set({ status: 'paused', updatedAt: new Date() }).where(eq(campaignsTable.id, campaignId)).returning();
    return updated;
  }

  async resumeCampaign(campaignId: string): Promise<CampaignRecord> {
    const [campaign] = await db.select().from(campaignsTable).where(eq(campaignsTable.id, campaignId)).limit(1);
    if (!campaign) throw new Error('Campaign not found');
    if (campaign.status !== 'paused') throw new Error('Only paused campaigns can be resumed');
    const [updated] = await db.update(campaignsTable).set({ status: 'queued', updatedAt: new Date() }).where(eq(campaignsTable.id, campaignId)).returning();
    setImmediate(() => this.processCampaignSending(campaignId));
    return updated;
  }

  async getCampaigns(filters: { status?: string; segment_id?: string; page?: number; limit?: number } = {}): Promise<{ campaigns: any[]; total: number }> {
    const conditions: any[] = [];
    if (filters.status) conditions.push(eq(campaignsTable.status, filters.status));
    if (filters.segment_id) conditions.push(eq(campaignsTable.segmentId, filters.segment_id));

    const page = Math.max(0, filters.page || 0);
    const limit = Math.min(100, Math.max(1, filters.limit || 20));
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [campaigns, [totalResult]] = await Promise.all([
      db.select().from(campaignsTable).where(whereClause).orderBy(desc(campaignsTable.createdAt)).offset(page * limit).limit(limit),
      db.select({ c: count() }).from(campaignsTable).where(whereClause),
    ]);

    const campaignsWithCounts = await Promise.all(
      campaigns.map(async (campaign) => {
        let recipientCount = 0;
        const hasBeenSent = ['sending', 'paused', 'completed', 'failed'].includes(campaign.status);
        if (hasBeenSent && (campaign.totalEmails || 0) > 0) {
          recipientCount = campaign.totalEmails || 0;
        } else if (campaign.segmentId) {
          const [segment] = await db.select({ userCount: segmentsTable.userCount }).from(segmentsTable).where(eq(segmentsTable.id, campaign.segmentId)).limit(1);
          recipientCount = segment?.userCount || 0;
        }
        return { ...campaign, recipient_count: recipientCount };
      })
    );

    return { campaigns: campaignsWithCounts, total: totalResult?.c || 0 };
  }

  async getCampaign(campaignId: string): Promise<any | null> {
    const [campaign] = await db.select().from(campaignsTable).where(eq(campaignsTable.id, campaignId)).limit(1);
    if (!campaign) return null;

    let recipientCount = 0;
    const hasBeenSent = ['sending', 'paused', 'completed', 'failed'].includes(campaign.status);
    if (hasBeenSent && (campaign.totalEmails || 0) > 0) {
      recipientCount = campaign.totalEmails || 0;
    } else if (campaign.segmentId) {
      const [segment] = await db.select({ userCount: segmentsTable.userCount }).from(segmentsTable).where(eq(segmentsTable.id, campaign.segmentId)).limit(1);
      recipientCount = segment?.userCount || 0;
    }

    return { ...campaign, recipient_count: recipientCount };
  }

  async updateCampaign(campaignId: string, updateData: Partial<InsertCampaignRecord>): Promise<CampaignRecord | null> {
    const [updated] = await db.update(campaignsTable)
      .set({ ...updateData, updatedAt: new Date() })
      .where(eq(campaignsTable.id, campaignId))
      .returning();
    return updated || null;
  }

  async deleteCampaign(campaignId: string): Promise<boolean> {
    await db.delete(recipientsTable).where(eq(recipientsTable.campaignId, campaignId));
    await db.delete(campaignEventsTable).where(eq(campaignEventsTable.campaignId, campaignId));
    const result = await db.delete(campaignsTable).where(eq(campaignsTable.id, campaignId)).returning();
    return result.length > 0;
  }

  async getCampaignMetrics(campaignId: string): Promise<CampaignMetrics> {
    const [campaign] = await db.select().from(campaignsTable).where(eq(campaignsTable.id, campaignId)).limit(1);
    if (!campaign) throw new Error('Campaign not found');
    const stats = (campaign.stats as any) || {};
    return {
      open_rate: stats.delivered > 0 ? stats.opens / stats.delivered : 0,
      unique_open_rate: stats.delivered > 0 ? stats.unique_opens / stats.delivered : 0,
      ctr: stats.delivered > 0 ? stats.clicks / stats.delivered : 0,
      unique_ctr: stats.delivered > 0 ? stats.unique_clicks / stats.delivered : 0,
      bounce_rate: stats.processed > 0 ? stats.bounces / stats.processed : 0,
    };
  }

  async getUnsubscribedAfterCount(campaignId: string): Promise<number> {
    const [campaign] = await db.select().from(campaignsTable).where(eq(campaignsTable.id, campaignId)).limit(1);
    if (!campaign || !campaign.startedAt) return 0;

    const result = await db.execute(sql`
      SELECT COUNT(*) as cnt FROM recipients r
      INNER JOIN opt_outs o ON LOWER(r.email) = o.email_lower
      WHERE r.campaign_id = ${campaignId}
      AND o.opted_out_at >= ${campaign.startedAt}
    `);
    return Number((result as any).rows?.[0]?.cnt || 0);
  }

  async processWebhookEvent(events: any[]): Promise<void> {
    for (const event of events) {
      try {
        let campaignId = event.campaign_id || event.custom_args?.campaign_id || event.unique_args?.campaign_id;

        if (!campaignId && event.category) {
          const categories = Array.isArray(event.category) ? event.category : [event.category];
          for (const cat of categories) {
            const cachedId = getCachedCampaignByCategory(cat);
            if (cachedId !== undefined) {
              if (cachedId !== null) campaignId = cachedId;
              continue;
            }
            const [found] = await db.select({ id: campaignsTable.id }).from(campaignsTable)
              .where(eq(campaignsTable.category, cat)).limit(1);
            if (found) {
              campaignId = found.id;
              setCachedCampaignByCategory(cat, found.id);
              break;
            }
            const [bySlug] = await db.select({ id: campaignsTable.id }).from(campaignsTable)
              .where(eq(campaignsTable.slug, cat)).limit(1);
            if (bySlug) {
              campaignId = bySlug.id;
              setCachedCampaignByCategory(cat, bySlug.id);
              break;
            }
            setCachedCampaignByCategory(cat, null);
          }
        }

        try {
          await userEmailInteractionService.processWebhookEvent(event, campaignId || undefined);
        } catch (e) { /* ignore */ }

        if (!campaignId) continue;

        const sgEventId = event.sg_event_id || event.event_id || `${event.email}-${event.event}-${event.timestamp}`;

        // Upsert campaign event
        await db.insert(campaignEventsTable).values({
          id: nanoid(),
          campaignId,
          recipientId: event.recipient_id || null,
          type: event.event,
          email: event.email,
          ts: new Date(event.timestamp * 1000),
          payload: event,
          sgEventId,
        }).onConflictDoNothing({ target: campaignEventsTable.sgEventId });

        // Update campaign stats
        await this.updateCampaignStats(campaignId, event.event, event.email);
      } catch (error) {
        console.error('Error processing webhook event:', error);
      }
    }
  }

  private async updateCampaignStats(campaignId: string, eventType: string, email: string): Promise<void> {
    const statField = {
      processed: 'processed',
      delivered: 'delivered',
      open: 'opens',
      click: 'clicks',
      bounce: 'bounces',
      spamreport: 'spam',
      spam: 'spam',
      blocked: 'blocks',
      deferred: 'deferred',
      dropped: 'dropped',
    }[eventType.toLowerCase()];

    if (!statField) return;

    // Increment the stat using jsonb_set
    await db.execute(sql`
      UPDATE campaigns
      SET stats = jsonb_set(
        COALESCE(stats, '{}'::jsonb),
        ${sql.raw(`'{${statField}}'`)},
        (COALESCE((stats->>${sql.raw(`'${statField}'`)})::int, 0) + 1)::text::jsonb
      ),
      updated_at = NOW()
      WHERE id = ${campaignId}
    `);

    // Handle unique opens/clicks
    if (eventType === 'open' || eventType === 'click') {
      const [eventCount] = await db.select({ c: count() }).from(campaignEventsTable)
        .where(and(eq(campaignEventsTable.campaignId, campaignId), eq(campaignEventsTable.email, email), eq(campaignEventsTable.type, eventType)));

      if (eventCount && eventCount.c === 1) {
        const uniqueField = eventType === 'open' ? 'unique_opens' : 'unique_clicks';
        await db.execute(sql`
          UPDATE campaigns
          SET stats = jsonb_set(
            COALESCE(stats, '{}'::jsonb),
            ${sql.raw(`'{${uniqueField}}'`)},
            (COALESCE((stats->>${sql.raw(`'${uniqueField}'`)})::int, 0) + 1)::text::jsonb
          )
          WHERE id = ${campaignId}
        `);
      }
    }
  }
}

export const campaignService = new CampaignService();
