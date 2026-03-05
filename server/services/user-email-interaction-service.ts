import { db } from '../db';
import { userEmailInteractionsTable, campaignsTable } from '@shared/pg-schema';
import { eq, sql, inArray, count, gt } from 'drizzle-orm';
import { nanoid } from 'nanoid';

const MAX_RECENT_EVENTS = 50;

export class UserEmailInteractionService {

  async processWebhookEvent(event: any, campaignId?: string): Promise<void> {
    const email = event.email;
    if (!email) return;

    const emailLower = email.toLowerCase().trim();
    const eventType = event.event?.toLowerCase();
    const timestamp = new Date(event.timestamp * 1000);
    const sgEventId = event.sg_event_id || event.event_id || `${email}-${event.event}-${event.timestamp}`;

    // Get existing interaction
    const [existing] = await db.select().from(userEmailInteractionsTable)
      .where(eq(userEmailInteractionsTable.emailLower, emailLower)).limit(1);

    // Check duplicate
    if (existing) {
      const recentEvents = (existing.recentEvents as any[]) || [];
      if (recentEvents.some((e: any) => e.sgEventId === sgEventId)) return;
    }

    let campaignName: string | undefined;
    let subject: string | undefined;
    if (campaignId) {
      const [campaign] = await db.select({ name: campaignsTable.name, subjectOverride: campaignsTable.subjectOverride })
        .from(campaignsTable).where(eq(campaignsTable.id, campaignId)).limit(1);
      campaignName = campaign?.name;
      subject = campaign?.subjectOverride || undefined;
    }

    const newEvent = { campaignId: campaignId || 'unknown', campaignName, subject, eventType, timestamp, url: event.url, userAgent: event.useragent, ip: event.ip, sgEventId };

    if (existing) {
      const stats = (existing.stats as any) || {};
      const engagement = (existing.engagement as any) || {};
      const recentEvents = ((existing.recentEvents as any[]) || []).concat(newEvent).slice(-MAX_RECENT_EVENTS);

      // Update stats based on event type
      const statUpdates: any = { ...stats };
      switch (eventType) {
        case 'processed': statUpdates.totalSent = (stats.totalSent || 0) + 1; break;
        case 'delivered': statUpdates.totalDelivered = (stats.totalDelivered || 0) + 1; engagement.lastDeliveredAt = timestamp; break;
        case 'open': statUpdates.totalOpens = (stats.totalOpens || 0) + 1; engagement.lastOpenedAt = timestamp; break;
        case 'click': statUpdates.totalClicks = (stats.totalClicks || 0) + 1; engagement.lastClickedAt = timestamp; break;
        case 'bounce': statUpdates.bounces = (stats.bounces || 0) + 1; break;
        case 'spamreport': case 'spam': statUpdates.spamReports = (stats.spamReports || 0) + 1; break;
        case 'unsubscribe': statUpdates.unsubscribes = (stats.unsubscribes || 0) + 1; break;
        case 'blocked': statUpdates.blocked = (stats.blocked || 0) + 1; break;
        case 'dropped': statUpdates.dropped = (stats.dropped || 0) + 1; break;
        case 'deferred': statUpdates.deferred = (stats.deferred || 0) + 1; break;
      }

      // Calculate unique counts and rates
      const uniqueOpenEvents = new Set<string>();
      const uniqueClickEvents = new Set<string>();
      for (const evt of recentEvents) {
        if (evt.eventType === 'open') uniqueOpenEvents.add(evt.campaignId !== 'unknown' ? evt.campaignId : evt.sgEventId);
        if (evt.eventType === 'click') uniqueClickEvents.add(evt.campaignId !== 'unknown' ? evt.campaignId : evt.sgEventId);
      }
      statUpdates.uniqueOpens = uniqueOpenEvents.size;
      statUpdates.uniqueClicks = uniqueClickEvents.size;

      const delivered = statUpdates.totalDelivered || 1;
      engagement.openRate = Math.round((Math.min(statUpdates.uniqueOpens, delivered) / delivered) * 100) / 100;
      engagement.clickRate = Math.round((Math.min(statUpdates.uniqueClicks, delivered) / delivered) * 100) / 100;

      if (!engagement.firstInteractionAt || timestamp < new Date(engagement.firstInteractionAt)) {
        engagement.firstInteractionAt = timestamp;
      }
      engagement.lastInteractionAt = timestamp;

      await db.update(userEmailInteractionsTable).set({
        stats: statUpdates,
        engagement,
        recentEvents,
        updatedAt: new Date(),
      }).where(eq(userEmailInteractionsTable.id, existing.id));
    } else {
      // Create new interaction
      const stats: any = {};
      const engagement: any = { firstInteractionAt: timestamp, lastInteractionAt: timestamp, openRate: 0, clickRate: 0 };

      switch (eventType) {
        case 'processed': stats.totalSent = 1; break;
        case 'delivered': stats.totalDelivered = 1; engagement.lastDeliveredAt = timestamp; break;
        case 'open': stats.totalOpens = 1; engagement.lastOpenedAt = timestamp; break;
        case 'click': stats.totalClicks = 1; engagement.lastClickedAt = timestamp; break;
        case 'bounce': stats.bounces = 1; break;
        case 'spamreport': case 'spam': stats.spamReports = 1; break;
        case 'unsubscribe': stats.unsubscribes = 1; break;
        case 'blocked': stats.blocked = 1; break;
        case 'dropped': stats.dropped = 1; break;
        case 'deferred': stats.deferred = 1; break;
      }

      await db.insert(userEmailInteractionsTable).values({
        id: nanoid(),
        email,
        emailLower,
        stats,
        engagement,
        recentEvents: [newEvent],
      }).onConflictDoNothing();
    }
  }

  async getInteractionByEmail(email: string) {
    const emailLower = email.toLowerCase().trim();
    const [result] = await db.select().from(userEmailInteractionsTable)
      .where(eq(userEmailInteractionsTable.emailLower, emailLower)).limit(1);
    return result || null;
  }

  async getInteractionsByEmails(emails: string[]) {
    const emailsLower = emails.map(e => e.toLowerCase().trim());
    const interactions = await db.select().from(userEmailInteractionsTable)
      .where(inArray(userEmailInteractionsTable.emailLower, emailsLower));
    const map = new Map<string, any>();
    for (const i of interactions) map.set(i.emailLower, i);
    return map;
  }

  async getTopEngagedUsers(limit = 50) {
    return db.select().from(userEmailInteractionsTable)
      .orderBy(sql`(stats->>'totalOpens')::int DESC NULLS LAST, (stats->>'totalClicks')::int DESC NULLS LAST`)
      .limit(limit);
  }

  async getBouncedUsers() {
    return db.select().from(userEmailInteractionsTable)
      .where(sql`(stats->>'bounces')::int > 0`)
      .orderBy(sql`(stats->>'bounces')::int DESC`);
  }

  async getSpamReporters() {
    return db.select().from(userEmailInteractionsTable)
      .where(sql`(stats->>'spamReports')::int > 0`)
      .orderBy(sql`(stats->>'spamReports')::int DESC`);
  }

  async getInteractionStats() {
    const [total] = await db.select({ c: count() }).from(userEmailInteractionsTable);
    const [withOpens] = await db.select({ c: count() }).from(userEmailInteractionsTable).where(sql`(stats->>'totalOpens')::int > 0`);
    const [withClicks] = await db.select({ c: count() }).from(userEmailInteractionsTable).where(sql`(stats->>'totalClicks')::int > 0`);
    const [withBounces] = await db.select({ c: count() }).from(userEmailInteractionsTable).where(sql`(stats->>'bounces')::int > 0`);
    const [withSpam] = await db.select({ c: count() }).from(userEmailInteractionsTable).where(sql`(stats->>'spamReports')::int > 0`);

    const avgResult = await db.execute(sql`
      SELECT AVG((engagement->>'openRate')::float) as avg_open, AVG((engagement->>'clickRate')::float) as avg_click
      FROM user_email_interactions WHERE (stats->>'totalDelivered')::int > 0
    `);
    const avg = (avgResult as any).rows?.[0];

    return {
      totalTrackedUsers: total?.c || 0,
      usersWithOpens: withOpens?.c || 0,
      usersWithClicks: withClicks?.c || 0,
      usersWithBounces: withBounces?.c || 0,
      usersWithSpamReports: withSpam?.c || 0,
      avgOpenRate: avg?.avg_open || 0,
      avgClickRate: avg?.avg_click || 0,
    };
  }

  async getEmailInteractionSummaryForUsers(emailsLower: string[]) {
    const interactions = await db.select().from(userEmailInteractionsTable)
      .where(inArray(userEmailInteractionsTable.emailLower, emailsLower));

    const map = new Map<string, any>();
    for (const i of interactions) {
      const stats = (i.stats as any) || {};
      const engagement = (i.engagement as any) || {};
      const opens = stats.totalOpens || 0;
      const clicks = stats.totalClicks || 0;
      let engagementLevel: 'high' | 'medium' | 'low' | 'none' = 'none';
      if (clicks > 0) engagementLevel = 'high';
      else if (opens > 2) engagementLevel = 'medium';
      else if (opens > 0) engagementLevel = 'low';

      map.set(i.emailLower, {
        totalOpens: opens,
        totalClicks: clicks,
        bounces: stats.bounces || 0,
        spamReports: stats.spamReports || 0,
        openRate: engagement.openRate || 0,
        clickRate: engagement.clickRate || 0,
        lastOpenedAt: engagement.lastOpenedAt,
        lastClickedAt: engagement.lastClickedAt,
        engagementLevel,
      });
    }
    return map;
  }
}

export const userEmailInteractionService = new UserEmailInteractionService();
