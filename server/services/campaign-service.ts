import { CampaignModel } from '../models/Campaign.js';
import { RecipientModel } from '../models/Recipient.js';
import { CampaignEventModel } from '../models/CampaignEvent.js';
import { sendGridService } from './sendgrid-service.js';
import { mongoSegmentationService } from './mongo-segmentation-service.js';
import { 
  Campaign, 
  CampaignCreate, 
  CampaignClone, 
  Recipient, 
  CampaignEvent,
  CampaignMetrics 
} from '../../shared/campaign-schema.js';
import { nanoid } from 'nanoid';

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

  async createCampaign(data: CampaignCreate): Promise<Campaign> {
    const slug = await this.generateUniqueSlug(data.name);
    
    const campaign = new CampaignModel({
      _id: nanoid(),
      name: data.name,
      slug,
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
    });

    return await cloned.save();
  }

  async materializeRecipients(campaignId: string): Promise<{ count: number; sample: any[] }> {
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
    const segmentResult = await mongoSegmentationService.calculateSegment(segment.rules);
    
    if (segmentResult.userIds.length === 0) {
      throw new Error('Segment contains no users');
    }

    // Get full user data for each user ID in the segment result
    const { enhancedMongoUserService } = await import('./enhanced-mongo-user-service');
    const users = [];
    for (const userId of segmentResult.userIds.slice(0, 10000)) { // Limit to 10k users for performance
      const user = await enhancedMongoUserService.getUser(userId);
      if (user && user.email) {
        users.push(user);
      }
    }

    // Deduplicate by email (case-insensitive)
    const uniqueEmails = new Map<string, any>();
    users.forEach((user: any) => {
      const email = user.email?.toLowerCase();
      if (email && !uniqueEmails.has(email)) {
        uniqueEmails.set(email, user);
      }
    });

    // Create recipient records
    const recipients: Recipient[] = [];
    for (const [email, user] of Array.from(uniqueEmails.entries())) {
      recipients.push({
        _id: nanoid(),
        campaign_id: campaignId,
        user_id: user._id || null,
        email: user.email,
        personalization: {
          firstName: user.firstName || '',
          lastName: user.lastName || '',
          email: user.email,
          // Add any other personalization data from user profile
          ...user.rawSFData?.sitefinityProfile || {}
        },
        status: 'queued'
      });
    }

    // Batch insert recipients
    if (recipients.length > 0) {
      await RecipientModel.insertMany(recipients);
    }

    // Return count and sample
    const sample = recipients.slice(0, 50).map(r => ({
      email: r.email,
      personalization: r.personalization
    }));

    return { count: recipients.length, sample };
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
        try {
          const { Segment } = await import('../models/Segment');
          const segment = await Segment.findById(campaign.segment_id);
          if (segment) {
            // Use the segment's pre-calculated user count
            recipientCount = segment.userCount || 0;
          }
        } catch (error) {
          console.error('Error getting segment for campaign:', campaign._id, error);
          // Fallback to materialized recipients count
          recipientCount = await RecipientModel.countDocuments({ 
            campaign_id: campaign._id 
          });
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

    // Get recipient count from the segment's stored userCount
    let recipientCount = 0;
    try {
      const { Segment } = await import('../models/Segment');
      console.log('🔍 Looking for segment with ID:', campaign.segment_id);
      const segment = await Segment.findById(campaign.segment_id);
      if (segment) {
        console.log('✅ Found segment with userCount:', segment.userCount);
        // Use the segment's pre-calculated user count
        recipientCount = segment.userCount || 0;
      } else {
        console.log('❌ Segment not found for ID:', campaign.segment_id);
      }
    } catch (error) {
      console.error('Error getting segment for campaign:', error);
      // Fallback to materialized recipients count
      recipientCount = await RecipientModel.countDocuments({ 
        campaign_id: campaignId 
      });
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

      // Add recipient count like in getCampaign
      let recipientCount = 0;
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

  async processWebhookEvent(events: any[]): Promise<void> {
    console.log(`\n🎯 SENDGRID WEBHOOK LISTENER - Primljeno ${events.length} događaja`);
    console.log(`📅 Vreme: ${new Date().toLocaleString('sr-RS')}`);
    console.log(`═══════════════════════════════════════════════════════════`);
    
    for (let index = 0; index < events.length; index++) {
      const event = events[index];
      try {
        console.log(`\n📧 DOGAĐAJ #${index + 1}: ${event.event?.toUpperCase()} za ${event.email}`);
        
        // DETALJNI ISPIS SVIH KEY-VALUE PAROVA
        console.log(`   🔍 KOMPLETAN WEBHOOK SADRŽAJ:`);
        Object.keys(event).forEach(key => {
          const value = event[key];
          const valueStr = typeof value === 'object' ? JSON.stringify(value) : String(value);
          console.log(`      📝 ${key}: ${valueStr}`);
        });
        
        console.log(`   📧 Email: ${event.email || 'N/A'}`);
        console.log(`   ⏰ Timestamp: ${event.timestamp || 'N/A'}`);
        console.log(`   🔵 Event Type: ${event.event || 'N/A'}`);
        console.log(`   🆔 SG Event ID: ${event.sg_event_id || 'N/A'}`);
        console.log(`   💌 SG Message ID: ${event.sg_message_id || 'N/A'}`);
        
        // Detaljno logovanje svih mogućih polja
        console.log(`   📂 Category: ${event.category ? JSON.stringify(event.category) : 'UNDEFINED'}`);
        console.log(`   🏷️  Categories: ${event.categories ? JSON.stringify(event.categories) : 'UNDEFINED'}`);
        console.log(`   🔗 Unique Args: ${event.unique_args ? JSON.stringify(event.unique_args) : 'UNDEFINED'}`);
        console.log(`   🎯 Custom Args: ${event.custom_args ? JSON.stringify(event.custom_args) : 'UNDEFINED'}`);
        console.log(`   📋 All Keys: [${Object.keys(event).join(', ')}]`);
        
        if (event.category || event.unique_args || event.custom_args || event.campaign_id) {
          console.log(`   ✅ SADRŽI CAMPAIGN DATA!`);
        } else {
          console.log(`   ❌ NEMA CAMPAIGN DATA`);
        }
        console.log(`───────────────────────────────────────────────────────────`);
        
        // Extract campaign and recipient info - SendGrid sends them directly in root
        let campaignId = event.campaign_id;
        let recipientId = event.recipient_id;
        
        if (campaignId) {
          console.log('✅ Found campaign in direct fields:', campaignId);
          if (recipientId) {
            console.log('✅ Found recipient in direct fields:', recipientId);
          }
        }
        
        // Fallback: check other possible locations
        if (!campaignId) {
          // Check custom_args
          if (event.custom_args) {
            campaignId = event.custom_args.campaign_id;
            recipientId = event.custom_args.recipient_id;
            if (campaignId) console.log('✅ Found campaign in custom_args:', campaignId);
          }
          
          // Check unique_args
          if (!campaignId && event.unique_args) {
            campaignId = event.unique_args.campaign_id;
            recipientId = event.unique_args.recipient_id;
            if (campaignId) console.log('✅ Found campaign in unique_args:', campaignId);
          }
          
          // Check sg_template_data
          if (!campaignId && event.sg_template_data) {
            campaignId = event.sg_template_data.campaign_id;
            recipientId = event.sg_template_data.recipient_id;
            if (campaignId) console.log('✅ Found campaign in sg_template_data:', campaignId);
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
            console.log('🏷️  Searching for campaign by categories:', categories);
            
            // Look for category that matches our campaign category
            for (const cat of categories) {
              console.log('🔍 Checking category:', cat);
              
              // Try to find by exact category match first
              let campaign = await CampaignModel.findOne({ category: cat });
              console.log('📝 Category search result:', campaign ? `Found: ${campaign._id} (${campaign.name})` : 'Not found');
              
              if (campaign) {
                campaignId = campaign._id;
                console.log('✅ Found campaign via category:', cat, '-> ID:', campaignId);
                break;
              }
            }
          }
        }
        
        // If still not found and event has category, search more broadly
        if (!campaignId && event.category) {
          // Try a partial match on category/slug for campaigns from last 7 days
          const categories = Array.isArray(event.category) ? event.category : [event.category];
          
          for (const cat of categories) {
            const recentCampaign = await CampaignModel.findOne({
              $and: [
                {
                  $or: [
                    { category: { $regex: new RegExp(cat, 'i') } },
                    { slug: { $regex: new RegExp(cat, 'i') } }
                  ]
                },
                { status: { $in: ['completed', 'sending'] } },
                { updated_at: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } }
              ]
            }, {}, { sort: { updated_at: -1 } });
            
            if (recentCampaign) {
              campaignId = recentCampaign._id;
              console.log('✅ Found campaign via category regex match:', cat, '-> Campaign:', campaignId);
              break;
            }
          }
        }
        
        if (!campaignId) {
          console.log('⚠️  Skipping event without campaign attribution:', event.event, 'for', event.email);
          continue; // Skip events without proper campaign attribution to prevent incorrect counting
        }
        
        console.log('📊 Processing', event.event, 'event for campaign', campaignId);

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
        console.log('✅ Campaign event saved, now updating statistics...');

        // Update campaign stats atomically
        await this.updateCampaignStats(campaignId, event.event, event.email);
        console.log('✅ Statistics update completed!');

      } catch (error) {
        console.error('Error processing webhook event:', error, event);
      }
    }
  }

  private async updateCampaignStats(campaignId: string, eventType: string, email: string): Promise<void> {
    const updateQuery: any = {};
    
    console.log(`📊 Updating stats for campaign ${campaignId}, event: ${eventType}, email: ${email}`);
    
    switch (eventType.toLowerCase()) {
      case 'processed':
        updateQuery['$inc'] = { 'stats.processed': 1 };
        console.log('📈 Incrementing processed count');
        break;
      case 'delivered':
        updateQuery['$inc'] = { 'stats.delivered': 1 };
        console.log('📈 Incrementing delivered count');
        break;
      case 'open':
        updateQuery['$inc'] = { 'stats.opens': 1 };
        console.log('📈 Incrementing opens count');
        
        // For unique opens, check if this email has opened before (including current event)
        const openCount = await CampaignEventModel.countDocuments({
          campaign_id: campaignId,
          email: email,
          type: 'open'
        });
        console.log(`📊 Email ${email} has opened ${openCount} times (including current event)`);
        
        // If count is 1, this is the first open (including the current one we just saved)
        if (openCount === 1) {
          if (!updateQuery['$inc']) updateQuery['$inc'] = {};
          updateQuery['$inc']['stats.unique_opens'] = 1;
          console.log('📈 First open from this email - incrementing unique_opens');
        } else {
          console.log(`📊 Email ${email} has opened before - not incrementing unique_opens`);
        }
        break;
      case 'click':
        updateQuery['$inc'] = { 'stats.clicks': 1 };
        console.log('📈 Incrementing clicks count');
        
        // For unique clicks, check if this email has clicked before (including current event)
        const clickCount = await CampaignEventModel.countDocuments({
          campaign_id: campaignId,
          email: email,
          type: 'click'
        });
        console.log(`📊 Email ${email} has clicked ${clickCount} times (including current event)`);
        
        // If count is 1, this is the first click (including the current one we just saved)
        if (clickCount === 1) {
          updateQuery['$inc']['stats.unique_clicks'] = 1;
          console.log('📈 First click from this email - incrementing unique_clicks');
        } else {
          console.log(`📊 Email ${email} has clicked before - not incrementing unique_clicks`);
        }
        break;
      case 'bounce':
        updateQuery['$inc'] = { 'stats.bounces': 1 };
        console.log('📈 Incrementing bounces count');
        break;
      case 'spamreport':
      case 'spam':
        updateQuery['$inc'] = { 'stats.spam': 1 };
        console.log('📈 Incrementing spam count');
        break;
      case 'blocked':
        updateQuery['$inc'] = { 'stats.blocks': 1 };
        console.log('📈 Incrementing blocks count');
        break;
      case 'deferred':
        updateQuery['$inc'] = { 'stats.deferred': 1 };
        console.log('📈 Incrementing deferred count');
        break;
      default:
        console.log(`⚠️  Unknown event type: ${eventType} - no stats update`);
        return;
    }

    if (Object.keys(updateQuery).length > 0) {
      await CampaignModel.updateOne({ _id: campaignId }, updateQuery);
      console.log(`✅ Campaign stats updated successfully for ${eventType}`);
    }
  }
}

export const campaignService = new CampaignService();