import { db } from '../db';
import { campaignsTable } from '@shared/pg-schema';
import { eq, and, lte, gt } from 'drizzle-orm';
import { startCampaignJob } from './campaign-worker.js';

export class CampaignScheduler {
  private intervalId: NodeJS.Timeout | null = null;
  private isRunning = false;
  private readonly checkInterval = 30000;
  private lastCheck: Date | null = null;

  start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    console.log('📅 Starting campaign scheduler - checking every 30 seconds');
    setTimeout(() => this.checkScheduledCampaigns(), 5000);
    this.intervalId = setInterval(() => this.checkScheduledCampaigns(), this.checkInterval);
  }

  stop(): void {
    if (this.intervalId) { clearInterval(this.intervalId); this.intervalId = null; }
    this.isRunning = false;
  }

  async checkScheduledCampaigns(): Promise<void> {
    try {
      const now = Math.floor(Date.now() / 1000);
      this.lastCheck = new Date();

      const readyCampaigns = await db.select().from(campaignsTable)
        .where(and(eq(campaignsTable.status, 'scheduled'), lte(campaignsTable.sendAt, now)));

      const pendingCampaigns = await db.select().from(campaignsTable)
        .where(and(eq(campaignsTable.status, 'scheduled'), gt(campaignsTable.sendAt, now)));

      if (pendingCampaigns.length > 0) {
        const next = pendingCampaigns.sort((a, b) => (a.sendAt || 0) - (b.sendAt || 0))[0];
        const timeUntil = Math.round(((next.sendAt || 0) - now) / 1000);
        console.log(`📅 ${pendingCampaigns.length} campaigns pending. Next: "${next.name}" in ${timeUntil}s`);
      }

      for (const campaign of readyCampaigns) {
        try {
          console.log(`📧 Executing scheduled campaign: ${campaign.name}`);
          await startCampaignJob(campaign.id);
        } catch (error) {
          console.error(`Failed to execute scheduled campaign ${campaign.id}:`, error);
          await db.update(campaignsTable).set({ status: 'failed', updatedAt: new Date() }).where(eq(campaignsTable.id, campaign.id));
        }
      }

      // Fix mis-scheduled campaigns
      const misScheduled = await db.select().from(campaignsTable)
        .where(and(eq(campaignsTable.status, 'queued'), gt(campaignsTable.sendAt, now)));
      for (const campaign of misScheduled) {
        await db.update(campaignsTable).set({ status: 'scheduled', updatedAt: new Date() }).where(eq(campaignsTable.id, campaign.id));
      }
    } catch (error) {
      console.error('Error in campaign scheduler:', error);
    }
  }

  isSchedulerRunning(): boolean { return this.isRunning; }

  getStatus() {
    return { running: this.isRunning, checkInterval: this.checkInterval, lastCheck: this.lastCheck?.toISOString() || null };
  }
}

export const campaignScheduler = new CampaignScheduler();
