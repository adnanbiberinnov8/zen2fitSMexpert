import { CampaignModel } from "../models/Campaign.js";
import { startCampaignJob } from "./campaign-worker.js";
import { ensureMongoConnection } from "./mongodb.js";

export class CampaignScheduler {
  private intervalId: NodeJS.Timeout | null = null;
  private isRunning = false;
  private readonly checkInterval = 30000; // Check every 30 seconds

  start(): void {
    if (this.isRunning) {
      console.log("📅 Campaign scheduler already running");
      return;
    }

    this.isRunning = true;
    console.log("📅 Starting campaign scheduler - checking every 30 seconds");
    
    // Delay first check to allow MongoDB to connect
    setTimeout(() => {
      this.checkScheduledCampaigns();
    }, 5000);
    
    // Then check every 30 seconds
    this.intervalId = setInterval(() => {
      this.checkScheduledCampaigns();
    }, this.checkInterval);
  }

  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isRunning = false;
    console.log("📅 Campaign scheduler stopped");
  }

  private lastCheck: Date | null = null;

  async checkScheduledCampaigns(): Promise<void> {
    try {
      // Ensure MongoDB is connected before querying
      await ensureMongoConnection();
      
      const now = Date.now();
      this.lastCheck = new Date();
      
      // Find campaigns that are scheduled and ready to execute
      const readyCampaigns = await CampaignModel.find({
        status: "scheduled",
        send_at: { $lte: now }
      });

      // Also find pending scheduled campaigns (for logging)
      const pendingCampaigns = await CampaignModel.find({
        status: "scheduled",
        send_at: { $gt: now }
      });

      if (pendingCampaigns.length > 0) {
        const nextCampaign = pendingCampaigns.sort((a: any, b: any) => (a.send_at || 0) - (b.send_at || 0))[0];
        const sendAt = nextCampaign.send_at || 0;
        const timeUntil = Math.round((sendAt - now) / 1000);
        console.log(`📅 Scheduler check: ${pendingCampaigns.length} campaigns pending. Next: "${nextCampaign.name}" in ${timeUntil}s`);
      }

      if (readyCampaigns.length > 0) {
        console.log(`🚀 Found ${readyCampaigns.length} scheduled campaigns ready to execute`);
        
        for (const campaign of readyCampaigns) {
          try {
            console.log(`📧 Executing scheduled campaign: ${campaign.name} (${campaign._id})`);
            // Use startCampaignJob which queries segments directly without needing materialized recipients
            await startCampaignJob(campaign._id);
          } catch (error) {
            console.error(`❌ Failed to execute scheduled campaign ${campaign._id}:`, error);
            
            // Mark campaign as failed if it can't be queued
            campaign.status = "failed";
            await campaign.save();
          }
        }
      }

      // Also check for queued campaigns that have a future send_at (should be scheduled instead)
      const missScheduledCampaigns = await CampaignModel.find({
        status: "queued",
        send_at: { $gt: now }
      });

      if (missScheduledCampaigns.length > 0) {
        console.log(`🔄 Found ${missScheduledCampaigns.length} campaigns that should be scheduled instead of queued`);
        
        for (const campaign of missScheduledCampaigns) {
          campaign.status = "scheduled";
          await campaign.save();
          console.log(`📅 Moved campaign ${campaign.name} to scheduled status`);
        }
      }

    } catch (error) {
      console.error("❌ Error in campaign scheduler:", error);
    }
  }

  isSchedulerRunning(): boolean {
    return this.isRunning;
  }

  getStatus() {
    return {
      running: this.isRunning,
      checkInterval: this.checkInterval,
      lastCheck: this.lastCheck?.toISOString() || null
    };
  }
}

// Export singleton instance
export const campaignScheduler = new CampaignScheduler();