import { CampaignModel } from '../models/Campaign.js';
import { RecipientModel } from '../models/Recipient.js';
import { CampaignEventModel } from '../models/CampaignEvent.js';
import { OptOut } from '../models/OptOut.js';
import { sendGridService } from './sendgrid-service.js';
import { mongoSegmentationService } from './mongo-segmentation-service.js';
import { userEmailInteractionService } from './user-email-interaction-service.js';
import { ensureMongoConnection } from './mongodb.js';
import { 
  Campaign, 
  CampaignCreate, 
  CampaignClone, 
  Recipient, 
  CampaignEvent,
  CampaignMetrics 
} from '../../shared/campaign-schema.js';
import { nanoid } from 'nanoid';

// In-memory cache for campaign category lookups (reduces DB queries during webhook bursts)
const campaignCategoryCache = new Map<string, { campaignId: string | null; cachedAt: number }>();
const CACHE_TTL_MS = 60000; // 60 seconds

function getCachedCampaignByCategory(category: string): string | null | undefined {
  const cached = campaignCategoryCache.get(category.toLowerCase());
  if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
    return cached.campaignId;
  }
  return undefined; // Cache miss
}

function setCachedCampaignByCategory(category: string, campaignId: string | null): void {
  campaignCategoryCache.set(category.toLowerCase(), { campaignId, cachedAt: Date.now() });
  // Limit cache size to prevent memory leaks
  if (campaignCategoryCache.size > 1000) {
    const oldestKey = campaignCategoryCache.keys().next().value;
    if (oldestKey) campaignCategoryCache.delete(oldestKey);
  }
}

export class CampaignService {
  
  // Create campaign slug from name
  private createSlug(name: string): string {
    return name.toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .trim();
  }

  // Generate unique slug
  private async generateUniqueSlug(baseName: string): Promise<string> {
    let slug = this.createSlug(baseName);
    let counter = 1;
    
    while (await CampaignModel.findOne({ slug })) {
      slug = `${this.createSlug(baseName)}-${counter}`;
      counter++;
    }
    
    return slug;
  }

  // Get nested value from an object using dot notation (e.g., "address.country")
  private getNestedValue(obj: any, path: string): any {
    if (!obj || !path) return undefined;
    return path.split('.').reduce((current, key) => 
      current && current[key] !== undefined ? current[key] : undefined, obj
    );
  }

  // Build personalization data from user based on variable mappings
  private buildPersonalization(user: any, variableMappings?: Array<{variable: string; fieldPaths?: string[]; fieldPath?: string; fallback?: string; separator?: string}>): Record<string, any> {
    const personalization: Record<string, any> = {};

    // If variable mappings are provided, use them exclusively
    if (variableMappings && variableMappings.length > 0) {
      for (const mapping of variableMappings) {
        // Validate mapping structure
        if (!mapping.variable || typeof mapping.variable !== 'string') continue;
        
        // Sanitize variable name (alphanumeric, underscore, dots only)
        const sanitizedVariable = mapping.variable.replace(/[^a-zA-Z0-9_\.]/g, '');
        if (!sanitizedVariable) continue;
        
        // Handle both new multi-select format (fieldPaths) and legacy single format (fieldPath)
        const fieldPaths = mapping.fieldPaths || (mapping.fieldPath ? [mapping.fieldPath] : []);
        if (fieldPaths.length === 0) continue;
        
        const separator = mapping.separator ?? ' ';
        const values: string[] = [];
        
        for (const fieldPath of fieldPaths) {
          if (typeof fieldPath !== 'string') continue;
          
          // Get value from user data using the field path
          let value = this.getNestedValue(user, fieldPath);
          
          // Also check common alternative paths for user-friendly fields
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
        
        // Combine values with separator, or use fallback if all are empty
        let finalValue = values.join(separator);
        if (!finalValue) {
          finalValue = typeof mapping.fallback === 'string' ? mapping.fallback : '';
        }
        
        personalization[sanitizedVariable] = finalValue;
      }
    } else {
      // Fallback: if no mappings configured, provide basic user data
      personalization.firstName = user.profile?.firstName || user.firstName || '';
      personalization.lastName = user.profile?.lastName || user.lastName || '';
    }

    // Always ensure email and source are available for tracking purposes
    personalization.email = user.email || '';
    personalization.source = user._source || user.userType || 'unknown';

    return personalization;
  }

  async createCampaign(data: CampaignCreate): Promise<Campaign> {
    const slug = await this.generateUniqueSlug(data.name);
    
    const campaign = new CampaignModel({
      _id: nanoid(),
      name: data.name,
      slug,
      folder: data.folder || '',
      segment_id: data.segment_id,
      sendgrid_template_id: data.sendgrid_template_id,
      from_email: data.from_email || process.env.SENDER_EMAIL || 'campaigns@yourcompany.com',
      from_name: data.from_name || process.env.SENDER_NAME || 'Your Company',
      subject_override: data.subject_override || null,
      category: data.category || slug,
      asm_group_id: data.asm_group_id || (process.env.ASM_GROUP_ID ? parseInt(process.env.ASM_GROUP_ID) : null),
      ip_pool: data.ip_pool || process.env.IP_POOL || null,
      send_at: data.send_at || null,
      status: 'draft',
      template_config: data.template_config || null,
      stats: {},
    });

    return await campaign.save();
  }

  async cloneCampaign(campaignId: string, overrides: CampaignClone = {}): Promise<Campaign> {
    const parent = await CampaignModel.findById(campaignId);
    if (!parent) {
      throw new Error('Parent campaign not found');
    }

    const slug = await this.generateUniqueSlug(`${parent.name}-copy`);
    
    const cloned = new CampaignModel({
      _id: nanoid(),
      name: `${parent.name} (Copy)`,
      slug,
      folder: parent.folder || '',
      segment_id: overrides.segment_id || parent.segment_id,
      sendgrid_template_id: overrides.sendgrid_template_id || parent.sendgrid_template_id,
      from_email: parent.from_email,
      from_name: parent.from_name,
      subject_override: parent.subject_override,
      category: slug,
      asm_group_id: parent.asm_group_id,
      ip_pool: parent.ip_pool,
      send_at: overrides.send_at || null,
      status: 'draft',
      parent_campaign_id: parent._id,
      stats: {},
      // Reset send-time metrics so cloned campaign gets fresh counts
      total_emails: 0,
      sent_count: 0,
      failed_count: 0,
      last_processed_offset: 0,
      last_processed_email: null,
      started_at: null,
      completed_at: null,
    });

    return await cloned.save();
  }

  async materializeRecipients(campaignId: string): Promise<{ count: number; sample: any[]; loyaltyCount?: number; newsletterCount?: number; optOutCount?: number }> {
    const campaign = await CampaignModel.findById(campaignId);
    if (!campaign) {
      throw new Error('Campaign not found');
    }

    // Clear existing recipients
    await RecipientModel.deleteMany({ campaign_id: campaignId });

    // Get segment and calculate users
    const { Segment } = await import('../models/Segment');
    const segment = await Segment.findById(campaign.segment_id);
    if (!segment) {
      throw new Error('Segment not found');
    }

    // Calculate segment users using the mongo segmentation service
    // This now queries BOTH all_users_v2 (loyalty) and all_users_newsletter collections
    const segmentResult = await mongoSegmentationService.calculateSegment(segment.rules);
    
    if (segmentResult.userIds.length === 0) {
      throw new Error('Segment contains no users');
    }

    console.log(`📧 Materializing ${segmentResult.userIds.length} recipients (${segmentResult.loyaltyCount || 0} loyalty, ${segmentResult.newsletterCount || 0} newsletter)`);

    // Get full user data from BOTH collections using UserRepository
    const { userRepository } = await import('./user-repository');
    const users = await userRepository.findUsersByIds(
      segmentResult.userIds.slice(0, 10000), // Limit to 10k users for performance
      'all'
    );

    // Deduplicate by email (case-insensitive) - loyalty users take priority
    const uniqueEmails = new Map<string, any>();
    const sortedUsers = users.sort((a, b) => 
      (a._source === 'loyalty' ? 0 : 1) - (b._source === 'loyalty' ? 0 : 1)
    );
    
    sortedUsers.forEach((user: any) => {
      const email = (user.email || user.emailLower)?.toLowerCase();
      if (email && !uniqueEmails.has(email)) {
        uniqueEmails.set(email, user);
      }
    });

    // Filter out opt-outs - get all opted-out emails and remove them from the recipient list
    const { OptOut } = await import('../models/OptOut');
    const optOutEmails = await OptOut.find({}).select('email').lean();
    const optOutSet = new Set(optOutEmails.map((o: any) => o.email?.toLowerCase()));
    
    let optOutCount = 0;
    for (const email of Array.from(uniqueEmails.keys())) {
      if (optOutSet.has(email)) {
        uniqueEmails.delete(email);
        optOutCount++;
      }
    }
    
    if (optOutCount > 0) {
      console.log(`🚫 Filtered out ${optOutCount} opt-out emails from campaign recipients`);
    }

    // Get variable mappings from campaign template_config
    const variableMappings = (campaign as any).template_config?.variableMappings;

    // Create recipient records with source tracking
    const recipients: Recipient[] = [];
    let loyaltyRecipients = 0;
    let newsletterRecipients = 0;
    
    for (const [email, user] of Array.from(uniqueEmails.entries())) {
      if (user._source === 'loyalty') loyaltyRecipients++;
      else newsletterRecipients++;
      
      // Build personalization using variable mappings if available
      const personalization = this.buildPersonalization(user, variableMappings);
      personalization.email = user.email || email; // Ensure email is always set
      
      recipients.push({
        _id: nanoid(),
        campaign_id: campaignId,
        user_id: user._id || null,
        email: user.email || email,
        personalization,
        status: 'queued'
      });
    }

    // Batch insert recipients
    if (recipients.length > 0) {
      await RecipientModel.insertMany(recipients);
    }

    console.log(`✅ Materialized ${recipients.length} recipients (${loyaltyRecipients} loyalty, ${newsletterRecipients} newsletter, ${optOutCount} opt-outs filtered)`);

    // Save opt-out count to campaign record
    await CampaignModel.updateOne(
      { _id: campaignId },
      { $set: { opt_out_count: optOutCount } }
    );

    // Return count and sample
    const sample = recipients.slice(0, 50).map(r => ({
      email: r.email,
      personalization: r.personalization
    }));

    return { 
      count: recipients.length, 
      sample,
      loyaltyCount: loyaltyRecipients,
      newsletterCount: newsletterRecipients,
      optOutCount
    };
  }

  async queueCampaign(campaignId: string): Promise<Campaign> {
    const campaign = await CampaignModel.findById(campaignId);
    if (!campaign) {
      throw new Error('Campaign not found');
    }

    if (!['draft', 'scheduled'].includes(campaign.status)) {
      throw new Error('Only draft or scheduled campaigns can be queued');
    }

    const recipientCount = await RecipientModel.countDocuments({ 
      campaign_id: campaignId,
      status: 'queued'
    });

    if (recipientCount === 0) {
      throw new Error('No recipients to send to. Please materialize recipients first.');
    }

    const now = Date.now();

    // If campaign has a future send_at, schedule it
    if (campaign.send_at && campaign.send_at > now) {
      campaign.status = 'scheduled';
      await campaign.save();
      console.log(`📅 Campaign ${campaign.name} scheduled for ${new Date(campaign.send_at).toLocaleString()}`);
      return campaign;
    }

    // Otherwise queue for immediate sending
    campaign.status = 'queued';
    await campaign.save();

    // Start sending in background (don't await)
    setImmediate(() => this.processCampaignSending(campaignId));

    return campaign;
  }

  async sendCampaignBatch(campaignId: string, batchSize: number = 500): Promise<{ sent: number; failed: number }> {
    const campaign = await CampaignModel.findById(campaignId);
    if (!campaign) {
      throw new Error('Campaign not found');
    }

    // Get queued recipients
    const recipients = await RecipientModel.find({
      campaign_id: campaignId,
      status: 'queued'
    }).limit(batchSize);

    if (recipients.length === 0) {
      return { sent: 0, failed: 0 };
    }

    // Prepare personalizations for SendGrid
    const personalizations = recipients.map(recipient => ({
      to: [{ email: recipient.email }],
      dynamic_template_data: recipient.personalization,
      custom_args: {
        campaign_id: campaignId,
        recipient_id: recipient._id
      },
      ...(campaign.send_at && campaign.send_at > Date.now() && {
        send_at: campaign.send_at
      })
    }));

    try {
      // Send via SendGrid
      await sendGridService.sendBatch({
        templateId: campaign.sendgrid_template_id,
        fromEmail: campaign.from_email,
        fromName: campaign.from_name,
        category: campaign.category || campaign.slug,
        asmGroupId: campaign.asm_group_id || undefined,
        ipPool: campaign.ip_pool || undefined,
        personalizations
      });

      // Mark recipients as sent
      const recipientIds = recipients.map(r => r._id);
      await RecipientModel.updateMany(
        { _id: { $in: recipientIds } },
        { status: 'sent' }
      );

      return { sent: recipients.length, failed: 0 };

    } catch (error: any) {
      console.error('SendGrid batch send failed:', error);
      
      // Mark recipients as failed
      const recipientIds = recipients.map(r => r._id);
      await RecipientModel.updateMany(
        { _id: { $in: recipientIds } },
        { 
          status: 'failed',
          error: error.message || 'Unknown error'
        }
      );

      // If rate limited, throw specific error
      if (error.message?.includes('Rate limited')) {
        throw error;
      }

      return { sent: 0, failed: recipients.length };
    }
  }

  private async processCampaignSending(campaignId: string): Promise<void> {
    try {
      const campaign = await CampaignModel.findById(campaignId);
      if (!campaign || !['queued', 'paused'].includes(campaign.status)) {
        return;
      }

      campaign.status = 'sending';
      await campaign.save();

      let totalSent = 0;
      let totalFailed = 0;
      const batchSize = 500;
      
      while (true) {
        const result = await this.sendCampaignBatch(campaignId, batchSize);
        totalSent += result.sent;
        totalFailed += result.failed;

        // If no more recipients to send, break
        if (result.sent === 0) {
          break;
        }

        // Rate limiting backoff
        if (result.failed > 0) {
          await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds
        } else {
          await new Promise(resolve => setTimeout(resolve, 1000)); // Wait 1 second between batches
        }
      }

      // Update campaign status
      campaign.status = totalFailed > 0 && totalSent === 0 ? 'failed' : 'completed';
      await campaign.save();

    } catch (error) {
      console.error('Campaign sending failed:', error);
      await CampaignModel.findByIdAndUpdate(campaignId, { status: 'failed' });
    }
  }

  async pauseCampaign(campaignId: string): Promise<Campaign> {
    const campaign = await CampaignModel.findById(campaignId);
    if (!campaign) {
      throw new Error('Campaign not found');
    }

    if (campaign.status !== 'sending' && campaign.status !== 'queued') {
      throw new Error('Only sending or queued campaigns can be paused');
    }

    campaign.status = 'paused';
    return await campaign.save();
  }

  async resumeCampaign(campaignId: string): Promise<Campaign> {
    const campaign = await CampaignModel.findById(campaignId);
    if (!campaign) {
      throw new Error('Campaign not found');
    }

    if (campaign.status !== 'paused') {
      throw new Error('Only paused campaigns can be resumed');
    }

    campaign.status = 'queued';
    await campaign.save();

    // Resume sending
    setImmediate(() => this.processCampaignSending(campaignId));

    return campaign;
  }

  async getCampaigns(filters: {
    status?: string;
    segment_id?: string;
    template_id?: string;
    page?: number;
    limit?: number;
  } = {}): Promise<{ campaigns: Campaign[]; total: number }> {
    const query: any = {};
    
    if (filters.status) query.status = filters.status;
    if (filters.segment_id) query.segment_id = filters.segment_id;
    if (filters.template_id) query.sendgrid_template_id = filters.template_id;

    const page = Math.max(0, filters.page || 0);
    const limit = Math.min(100, Math.max(1, filters.limit || 20));

    const [campaigns, total] = await Promise.all([
      CampaignModel.find(query)
        .sort({ created_at: -1 })
        .skip(page * limit)
        .limit(limit)
        .lean(),
      CampaignModel.countDocuments(query)
    ]);

    // Add recipient counts to each campaign
    const campaignsWithCounts = await Promise.all(
      campaigns.map(async (campaign) => {
        let recipientCount = 0;
        
        // For completed/sending/paused campaigns, use the frozen total_emails count
        // This preserves the send-time recipient count even if segment size changes later
        const hasBeenSent = ['sending', 'paused', 'completed', 'failed'].includes(campaign.status);
        if (hasBeenSent && campaign.total_emails > 0) {
          recipientCount = campaign.total_emails;
        } else {
          // For draft/scheduled campaigns, show current segment size
          try {
            const { Segment } = await import('../models/Segment');
            const segment = await Segment.findById(campaign.segment_id);
            if (segment) {
              recipientCount = segment.userCount || 0;
            }
          } catch (error) {
            console.error('Error getting segment for campaign:', campaign._id, error);
            recipientCount = await RecipientModel.countDocuments({ 
              campaign_id: campaign._id 
            });
          }
        }
        return { ...campaign, recipient_count: recipientCount };
      })
    );

    return { campaigns: campaignsWithCounts, total };
  }

  async getCampaign(campaignId: string): Promise<Campaign | null> {
    const campaign = await CampaignModel.findById(campaignId).lean();
    if (!campaign) {
      return null;
    }

    // Get recipient count - use frozen total_emails for sent campaigns
    let recipientCount = 0;
    const hasBeenSent = ['sending', 'paused', 'completed', 'failed'].includes(campaign.status);
    
    if (hasBeenSent && campaign.total_emails > 0) {
      // For sent campaigns, use the frozen total_emails count
      recipientCount = campaign.total_emails;
    } else {
      // For draft/scheduled campaigns, show current segment size
      try {
        const { Segment } = await import('../models/Segment');
        const segment = await Segment.findById(campaign.segment_id);
        if (segment) {
          recipientCount = segment.userCount || 0;
        }
      } catch (error) {
        console.error('Error getting segment for campaign:', error);
        recipientCount = await RecipientModel.countDocuments({ 
          campaign_id: campaignId 
        });
      }
    }

    // Add recipient count to the campaign object
    (campaign as any).recipient_count = recipientCount;

    return campaign as any;
  }

  async updateCampaign(campaignId: string, updateData: Partial<Campaign>): Promise<Campaign | null> {
    try {
      const campaign = await CampaignModel.findByIdAndUpdate(
        campaignId, 
        { 
          ...updateData, 
          updated_at: new Date() 
        }, 
        { new: true }
      ).lean();

      if (!campaign) {
        return null;
      }

      // Add recipient count - use frozen total_emails for sent campaigns
      let recipientCount = 0;
      const hasBeenSent = ['sending', 'paused', 'completed', 'failed'].includes(campaign.status);
      
      if (hasBeenSent && campaign.total_emails > 0) {
        recipientCount = campaign.total_emails;
      } else {
        try {
          const { Segment } = await import('../models/Segment');
          const segment = await Segment.findById(campaign.segment_id);
          if (segment) {
            recipientCount = segment.userCount || 0;
          }
        } catch (error) {
          console.error('Error getting segment for updated campaign:', error);
          recipientCount = await RecipientModel.countDocuments({ 
            campaign_id: campaignId 
          });
        }
      }

      (campaign as any).recipient_count = recipientCount;
      return campaign as any;
    } catch (error) {
      console.error('Error updating campaign:', error);
      throw error;
    }
  }

  async deleteCampaign(campaignId: string): Promise<boolean> {
    try {
      // Delete associated recipients first
      await RecipientModel.deleteMany({ campaign_id: campaignId });
      
      // Delete campaign events
      const { CampaignEventModel } = await import('../models/CampaignEvent');
      await CampaignEventModel.deleteMany({ campaign_id: campaignId });
      
      // Delete the campaign
      const result = await CampaignModel.findByIdAndDelete(campaignId);
      
      return result !== null;
    } catch (error) {
      console.error('Error deleting campaign:', error);
      throw error;
    }
  }

  async getCampaignMetrics(campaignId: string): Promise<CampaignMetrics> {
    const campaign = await CampaignModel.findById(campaignId);
    if (!campaign) {
      throw new Error('Campaign not found');
    }

    const stats = campaign.stats;
    
    return {
      open_rate: stats.delivered > 0 ? stats.opens / stats.delivered : 0,
      unique_open_rate: stats.delivered > 0 ? stats.unique_opens / stats.delivered : 0,
      ctr: stats.delivered > 0 ? stats.clicks / stats.delivered : 0,
      unique_ctr: stats.delivered > 0 ? stats.unique_clicks / stats.delivered : 0,
      bounce_rate: stats.processed > 0 ? stats.bounces / stats.processed : 0,
    };
  }

  async getUnsubscribedAfterCount(campaignId: string): Promise<number> {
    const campaign = await CampaignModel.findById(campaignId);
    if (!campaign) {
      throw new Error('Campaign not found');
    }

    // Only count for campaigns that have been sent
    if (!campaign.started_at) {
      return 0;
    }

    // Use aggregation pipeline with $lookup for efficient counting
    // This avoids loading all recipients into memory and uses indexes on both collections
    const result = await RecipientModel.aggregate([
      // Match recipients for this campaign
      { $match: { campaign_id: campaignId } },
      // Normalize email for matching
      { $addFields: { emailLower: { $toLower: '$email' } } },
      // Lookup matching opt-outs
      { 
        $lookup: {
          from: 'optouts',
          let: { recipientEmail: '$emailLower' },
          pipeline: [
            { 
              $match: {
                $expr: { $eq: ['$email', '$$recipientEmail'] },
                optedOutAt: { $gte: campaign.started_at }
              }
            },
            { $limit: 1 }
          ],
          as: 'optOut'
        }
      },
      // Filter to only those with a matching opt-out
      { $match: { 'optOut.0': { $exists: true } } },
      // Count the results
      { $count: 'count' }
    ]);

    return result[0]?.count || 0;
  }

  async processWebhookEvent(events: any[]): Promise<void> {
    // Ensure MongoDB connection is ready before processing events
    await ensureMongoConnection();
    
    // Process SendGrid webhook events silently since functionality is confirmed working
    
    for (let index = 0; index < events.length; index++) {
      const event = events[index];
      try {
        
        // Extract campaign and recipient info - SendGrid sends them directly in root
        let campaignId = event.campaign_id;
        let recipientId = event.recipient_id;
        
        // Campaign found in direct fields
        
        // Fallback: check other possible locations
        if (!campaignId) {
          // Check custom_args
          if (event.custom_args) {
            campaignId = event.custom_args.campaign_id;
            recipientId = event.custom_args.recipient_id;
            // Found in custom_args
          }
          
          // Check unique_args
          if (!campaignId && event.unique_args) {
            campaignId = event.unique_args.campaign_id;
            recipientId = event.unique_args.recipient_id;
            // Found in unique_args
          }
          
          // Check sg_template_data
          if (!campaignId && event.sg_template_data) {
            campaignId = event.sg_template_data.campaign_id;
            recipientId = event.sg_template_data.recipient_id;
            // Found in sg_template_data
          }
        }
        
        // If still not found, try to extract from categories (SendGrid uses categories for tracking)
        if (!campaignId) {
          let categories: string[] = [];
          
          // SendGrid might send category in different fields
          if (event.category) {
            categories = Array.isArray(event.category) ? event.category : [event.category];
          } else if (event.categories) {
            categories = Array.isArray(event.categories) ? event.categories : [event.categories];
          }
          
          if (categories.length > 0) {
            // Look for category that matches our campaign category (with caching)
            for (const cat of categories) {
              // Check cache first to avoid repeated DB queries
              const cachedId = getCachedCampaignByCategory(cat);
              if (cachedId !== undefined) {
                if (cachedId !== null) {
                  campaignId = cachedId;
                  break; // Found a valid campaign, stop looking
                }
                // Cached null means this category was checked before and no campaign found
                // Continue to check other categories
                continue;
              }
              
              // Cache miss - query DB with exact match (uses index)
              const campaign = await CampaignModel.findOne({ category: cat }).select('_id').lean();
              
              if (campaign) {
                campaignId = campaign._id;
                setCachedCampaignByCategory(cat, campaign._id);
                break;
              } else {
                // Also try exact slug match (uses unique index)
                const slugCampaign = await CampaignModel.findOne({ slug: cat }).select('_id').lean();
                if (slugCampaign) {
                  campaignId = slugCampaign._id;
                  setCachedCampaignByCategory(cat, slugCampaign._id);
                  break;
                }
              }
              
              // Cache the miss to avoid repeated lookups
              setCachedCampaignByCategory(cat, null);
            }
          }
        }
        
        // If still not found, try recent completed/sending campaigns by exact category match
        // NOTE: Removed REGEX queries - they cause collection scans and performance issues
        if (!campaignId && event.category) {
          const categories = Array.isArray(event.category) ? event.category : [event.category];
          
          for (const cat of categories) {
            // Use indexed query: exact match on category + status filter
            const recentCampaign = await CampaignModel.findOne({
              category: cat,
              status: { $in: ['completed', 'sending'] }
            }, { _id: 1 }, { sort: { updated_at: -1 } }).lean();
            
            if (recentCampaign) {
              campaignId = recentCampaign._id;
              setCachedCampaignByCategory(cat, recentCampaign._id);
              break;
            }
          }
        }
        
        // Track user email interactions for per-user analytics (even without campaign attribution)
        // This runs for ALL events, regardless of campaign attribution
        try {
          await userEmailInteractionService.processWebhookEvent(event, campaignId || undefined);
        } catch (interactionError) {
          console.warn('⚠️ Failed to track user email interaction:', interactionError);
        }
        
        if (!campaignId) {
          continue; // Skip campaign-specific processing for events without campaign attribution
        }
        
        // Processing event for campaign

        // Check if event already exists (idempotent)
        const existingEvent = await CampaignEventModel.findOne({
          sg_event_id: event.sg_event_id || event.event_id || `${event.email}-${event.event}-${event.timestamp}`
        });

        if (existingEvent) {
          continue; // Skip duplicate event
        }

        // Create campaign event
        const campaignEvent = new CampaignEventModel({
          _id: nanoid(),
          campaign_id: campaignId,
          recipient_id: recipientId || null,
          type: event.event,
          email: event.email,
          ts: new Date(event.timestamp * 1000),
          payload: event,
          sg_event_id: event.sg_event_id || event.event_id || `${event.email}-${event.event}-${event.timestamp}`
        });

        await campaignEvent.save();

        // Update campaign stats atomically
        await this.updateCampaignStats(campaignId, event.event, event.email);

      } catch (error) {
        console.error('Error processing webhook event:', error, event);
      }
    }
    
    console.log(`✅ Successfully processed ${events.length} webhook events`);
  }

  private async updateCampaignStats(campaignId: string, eventType: string, email: string): Promise<void> {
    const updateQuery: any = {};
    
    switch (eventType.toLowerCase()) {
      case 'processed':
        updateQuery['$inc'] = { 'stats.processed': 1 };
        break;
      case 'delivered':
        updateQuery['$inc'] = { 'stats.delivered': 1 };
        break;
        break;
      case 'open':
        updateQuery['$inc'] = { 'stats.opens': 1 };
        
        // For unique opens, check if this email has opened before (including current event)
        const openCount = await CampaignEventModel.countDocuments({
          campaign_id: campaignId,
          email: email,
          type: 'open'
        });
        
        // If count is 1, this is the first open (including the current one we just saved)
        if (openCount === 1) {
          if (!updateQuery['$inc']) updateQuery['$inc'] = {};
          updateQuery['$inc']['stats.unique_opens'] = 1;
        }
        break;
      case 'click':
        updateQuery['$inc'] = { 'stats.clicks': 1 };
        
        // For unique clicks, check if this email has clicked before (including current event)
        const clickCount = await CampaignEventModel.countDocuments({
          campaign_id: campaignId,
          email: email,
          type: 'click'
        });
        
        // If count is 1, this is the first click (including the current one we just saved)
        if (clickCount === 1) {
          updateQuery['$inc']['stats.unique_clicks'] = 1;
        }
        break;
      case 'bounce':
        updateQuery['$inc'] = { 'stats.bounces': 1 };
        break;
      case 'spamreport':
      case 'spam':
        updateQuery['$inc'] = { 'stats.spam': 1 };
        break;
      case 'blocked':
        updateQuery['$inc'] = { 'stats.blocks': 1 };
        break;
      case 'deferred':
        updateQuery['$inc'] = { 'stats.deferred': 1 };
        break;
      case 'dropped':
        updateQuery['$inc'] = { 'stats.dropped': 1 };
        break;
      default:
        return;
    }

    if (Object.keys(updateQuery).length > 0) {
      await CampaignModel.updateOne({ _id: campaignId }, updateQuery);
    }
  }
}

export const campaignService = new CampaignService();