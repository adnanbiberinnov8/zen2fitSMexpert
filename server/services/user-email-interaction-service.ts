import { nanoid } from 'nanoid';
import { UserEmailInteractionModel, UserEmailInteraction, EmailInteractionEvent } from '../models/UserEmailInteraction';
import { CampaignModel } from '../models/Campaign';

const MAX_RECENT_EVENTS = 50;

export class UserEmailInteractionService {
  
  async processWebhookEvent(event: any, campaignId?: string): Promise<void> {
    const email = event.email;
    if (!email) return;
    
    const emailLower = email.toLowerCase().trim();
    const eventType = event.event?.toLowerCase();
    const timestamp = new Date(event.timestamp * 1000);
    const sgEventId = event.sg_event_id || event.event_id || `${email}-${event.event}-${event.timestamp}`;
    
    // Check for duplicate event using sg_event_id
    const existingInteraction = await UserEmailInteractionModel.findOne({
      emailLower,
      'recentEvents.sgEventId': sgEventId
    });
    
    if (existingInteraction) {
      return;
    }
    
    let campaignName: string | undefined;
    let subject: string | undefined;
    
    if (campaignId) {
      try {
        const campaign = await CampaignModel.findById(campaignId).select('name subject_override');
        campaignName = campaign?.name;
        subject = campaign?.subject_override || undefined;
      } catch (e) {
      }
    }
    
    const newEvent: EmailInteractionEvent = {
      campaignId: campaignId || 'unknown',
      campaignName,
      subject,
      eventType,
      timestamp,
      url: event.url,
      userAgent: event.useragent,
      ip: event.ip,
      sgEventId
    };
    
    const updateOps: any = {
      $set: {
        email: email,
        emailLower: emailLower,
        'metadata.updatedAt': new Date()
      },
      $setOnInsert: {
        _id: nanoid(),
        'metadata.createdAt': new Date(),
        'stats.totalSent': 0,
        'stats.totalDelivered': 0,
        'stats.totalOpens': 0,
        'stats.uniqueOpens': 0,
        'stats.totalClicks': 0,
        'stats.uniqueClicks': 0,
        'stats.bounces': 0,
        'stats.spamReports': 0,
        'stats.unsubscribes': 0,
        'stats.blocked': 0,
        'stats.dropped': 0,
        'stats.deferred': 0,
        'engagement.openRate': 0,
        'engagement.clickRate': 0,
        'campaigns.opened': [],
        'campaigns.clicked': [],
        'campaigns.bounced': [],
        'campaigns.spamReported': []
      },
      $push: {
        recentEvents: {
          $each: [newEvent],
          $slice: -MAX_RECENT_EVENTS
        }
      }
    };
    
    switch (eventType) {
      case 'processed':
        updateOps.$inc = { 'stats.totalSent': 1 };
        break;
        
      case 'delivered':
        updateOps.$inc = { 'stats.totalDelivered': 1 };
        updateOps.$set['engagement.lastDeliveredAt'] = timestamp;
        break;
        
      case 'open':
        updateOps.$inc = { 'stats.totalOpens': 1 };
        updateOps.$set['engagement.lastOpenedAt'] = timestamp;
        if (campaignId) {
          updateOps.$addToSet = { 'campaigns.opened': campaignId };
        }
        break;
        
      case 'click':
        updateOps.$inc = { 'stats.totalClicks': 1 };
        updateOps.$set['engagement.lastClickedAt'] = timestamp;
        if (campaignId) {
          updateOps.$addToSet = updateOps.$addToSet || {};
          updateOps.$addToSet['campaigns.clicked'] = campaignId;
        }
        break;
        
      case 'bounce':
        updateOps.$inc = { 'stats.bounces': 1 };
        if (campaignId) {
          updateOps.$addToSet = updateOps.$addToSet || {};
          updateOps.$addToSet['campaigns.bounced'] = campaignId;
        }
        break;
        
      case 'spamreport':
      case 'spam':
        updateOps.$inc = { 'stats.spamReports': 1 };
        if (campaignId) {
          updateOps.$addToSet = updateOps.$addToSet || {};
          updateOps.$addToSet['campaigns.spamReported'] = campaignId;
        }
        break;
        
      case 'unsubscribe':
        updateOps.$inc = { 'stats.unsubscribes': 1 };
        break;
        
      case 'blocked':
        updateOps.$inc = { 'stats.blocked': 1 };
        break;
        
      case 'dropped':
        updateOps.$inc = { 'stats.dropped': 1 };
        break;
        
      case 'deferred':
        updateOps.$inc = { 'stats.deferred': 1 };
        break;
    }
    
    updateOps.$min = { 'engagement.firstInteractionAt': timestamp };
    updateOps.$max = { 'engagement.lastInteractionAt': timestamp };
    
    await UserEmailInteractionModel.updateOne(
      { emailLower },
      updateOps,
      { upsert: true }
    );
    
    // Always update unique counts and rates (not just when campaignId is present)
    await this.updateUniqueCountsAndRates(emailLower, eventType, campaignId);
  }
  
  private async updateUniqueCountsAndRates(emailLower: string, eventType: string, campaignId?: string): Promise<void> {
    if (eventType === 'open' || eventType === 'click' || eventType === 'delivered') {
      const interaction = await UserEmailInteractionModel.findOne({ emailLower });
      if (!interaction) return;
      
      const updates: any = {};
      
      // Count unique opens/clicks by counting unique events in recentEvents
      if (eventType === 'open' || eventType === 'click') {
        // Calculate unique opens from recent events (by distinct campaign or sg_event_id if no campaign)
        const uniqueOpenEvents = new Set();
        const uniqueClickEvents = new Set();
        
        (interaction.recentEvents || []).forEach((evt: any) => {
          if (evt.eventType === 'open') {
            // Use campaign ID if available, otherwise use a unique event identifier
            const uniqueKey = evt.campaignId !== 'unknown' ? evt.campaignId : evt.sgEventId;
            uniqueOpenEvents.add(uniqueKey);
          }
          if (evt.eventType === 'click') {
            const uniqueKey = evt.campaignId !== 'unknown' ? evt.campaignId : evt.sgEventId;
            uniqueClickEvents.add(uniqueKey);
          }
        });
        
        updates['stats.uniqueOpens'] = Math.max(
          uniqueOpenEvents.size,
          (interaction.campaigns?.opened?.length || 0)
        );
        updates['stats.uniqueClicks'] = Math.max(
          uniqueClickEvents.size,
          (interaction.campaigns?.clicked?.length || 0)
        );
      }
      
      // Calculate open and click rates based on total stats
      const delivered = interaction.stats?.totalDelivered || 1;
      const opens = interaction.stats?.totalOpens || 0;
      const clicks = interaction.stats?.totalClicks || 0;
      
      // Use unique counts if available, otherwise fall back to comparing totals
      const uniqueOpens = updates['stats.uniqueOpens'] ?? (interaction.stats?.uniqueOpens || 0);
      const uniqueClicks = updates['stats.uniqueClicks'] ?? (interaction.stats?.uniqueClicks || 0);
      
      updates['engagement.openRate'] = Math.round((Math.min(uniqueOpens, delivered) / delivered) * 100) / 100;
      updates['engagement.clickRate'] = Math.round((Math.min(uniqueClicks, delivered) / delivered) * 100) / 100;
      
      if (Object.keys(updates).length > 0) {
        await UserEmailInteractionModel.updateOne(
          { emailLower },
          { $set: updates }
        );
      }
    }
  }
  
  async getInteractionByEmail(email: string): Promise<UserEmailInteraction | null> {
    const emailLower = email.toLowerCase().trim();
    return UserEmailInteractionModel.findOne({ emailLower });
  }
  
  async getInteractionsByEmails(emails: string[]): Promise<Map<string, UserEmailInteraction>> {
    const emailsLower = emails.map(e => e.toLowerCase().trim());
    const interactions = await UserEmailInteractionModel.find({
      emailLower: { $in: emailsLower }
    });
    
    const map = new Map<string, UserEmailInteraction>();
    for (const interaction of interactions) {
      map.set(interaction.emailLower, interaction);
    }
    
    return map;
  }
  
  async getTopEngagedUsers(limit: number = 50): Promise<UserEmailInteraction[]> {
    return UserEmailInteractionModel.find()
      .sort({ 'stats.totalOpens': -1, 'stats.totalClicks': -1 })
      .limit(limit);
  }
  
  async getBouncedUsers(): Promise<UserEmailInteraction[]> {
    return UserEmailInteractionModel.find({
      'stats.bounces': { $gt: 0 }
    }).sort({ 'stats.bounces': -1 });
  }
  
  async getSpamReporters(): Promise<UserEmailInteraction[]> {
    return UserEmailInteractionModel.find({
      'stats.spamReports': { $gt: 0 }
    }).sort({ 'stats.spamReports': -1 });
  }
  
  async getInteractionStats(): Promise<{
    totalTrackedUsers: number;
    usersWithOpens: number;
    usersWithClicks: number;
    usersWithBounces: number;
    usersWithSpamReports: number;
    avgOpenRate: number;
    avgClickRate: number;
  }> {
    const [
      totalTrackedUsers,
      usersWithOpens,
      usersWithClicks,
      usersWithBounces,
      usersWithSpamReports,
      avgRates
    ] = await Promise.all([
      UserEmailInteractionModel.countDocuments(),
      UserEmailInteractionModel.countDocuments({ 'stats.totalOpens': { $gt: 0 } }),
      UserEmailInteractionModel.countDocuments({ 'stats.totalClicks': { $gt: 0 } }),
      UserEmailInteractionModel.countDocuments({ 'stats.bounces': { $gt: 0 } }),
      UserEmailInteractionModel.countDocuments({ 'stats.spamReports': { $gt: 0 } }),
      UserEmailInteractionModel.aggregate([
        { $match: { 'stats.totalDelivered': { $gt: 0 } } },
        {
          $group: {
            _id: null,
            avgOpenRate: { $avg: '$engagement.openRate' },
            avgClickRate: { $avg: '$engagement.clickRate' }
          }
        }
      ])
    ]);
    
    return {
      totalTrackedUsers,
      usersWithOpens,
      usersWithClicks,
      usersWithBounces,
      usersWithSpamReports,
      avgOpenRate: avgRates[0]?.avgOpenRate || 0,
      avgClickRate: avgRates[0]?.avgClickRate || 0
    };
  }
  
  async getEmailInteractionSummaryForUsers(emailsLower: string[]): Promise<Map<string, {
    totalOpens: number;
    totalClicks: number;
    bounces: number;
    spamReports: number;
    openRate: number;
    clickRate: number;
    lastOpenedAt?: Date;
    lastClickedAt?: Date;
    engagementLevel: 'high' | 'medium' | 'low' | 'none';
  }>> {
    const interactions = await UserEmailInteractionModel.find({
      emailLower: { $in: emailsLower }
    }).select('emailLower stats engagement');
    
    const map = new Map();
    
    for (const interaction of interactions) {
      const opens = interaction.stats.totalOpens || 0;
      const clicks = interaction.stats.totalClicks || 0;
      
      let engagementLevel: 'high' | 'medium' | 'low' | 'none' = 'none';
      if (clicks > 0) {
        engagementLevel = 'high';
      } else if (opens > 2) {
        engagementLevel = 'medium';
      } else if (opens > 0) {
        engagementLevel = 'low';
      }
      
      map.set(interaction.emailLower, {
        totalOpens: opens,
        totalClicks: clicks,
        bounces: interaction.stats.bounces || 0,
        spamReports: interaction.stats.spamReports || 0,
        openRate: interaction.engagement.openRate || 0,
        clickRate: interaction.engagement.clickRate || 0,
        lastOpenedAt: interaction.engagement.lastOpenedAt,
        lastClickedAt: interaction.engagement.lastClickedAt,
        engagementLevel
      });
    }
    
    return map;
  }
}

export const userEmailInteractionService = new UserEmailInteractionService();
