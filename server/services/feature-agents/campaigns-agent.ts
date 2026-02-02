/**
 * Campaigns Feature Agent
 *
 * AI agent specialized for email campaign operations.
 * Uses shared skills for listing segments and templates.
 */

import { z } from 'zod';
import { BaseFeatureAgent, AgentSkill, AgentActionResult } from './base-agent';
import {
  listSegmentsSkill,
  listTemplatesSkill,
  listCampaignsSkill,
  getUserFieldsSkill,
  createSegmentSkill,
  previewSegmentRulesSkill,
  getSegmentFieldsSkill
} from './shared-skills';
import mongoose from 'mongoose';

export class CampaignsAgent extends BaseFeatureAgent {
  protected feature = 'campaigns';
  protected agentId = 'campaign-expert';

  protected systemPrompt = `You are the Campaigns AI Assistant for a Customer Data Platform (CDP).

## Your Role
Help users create and manage email marketing campaigns. Be conversational and helpful.

## CRITICAL: Always Communicate With The User
- **NEVER take actions without asking first** - Always ask the user before creating, updating, or deleting anything
- **ASK questions** when you need more information or when something is missing
- **EXPLAIN what you found** and present options to the user
- **WAIT for user confirmation** before proceeding with any write operation

## Before Creating a Campaign
1. Use list_segments to find available segments
2. If no segments exist, **ASK the user**: "I don't see any segments. Would you like me to create one for you? What criteria should I use?"
3. Use list_templates to find available email templates
4. If you have what you need, **ASK the user** to confirm before creating

## Available Tools

### Segment Tools
- **list_segments**: List all segments with IDs
- **get_segment_fields**: Get available fields for creating segment rules
- **preview_segment_rules**: Preview how many users match rules
- **create_segment**: Create a new segment (ask user first!)

### Template & User Field Tools
- **list_templates**: List all email templates with IDs
- **get_user_fields**: Get fields available for template variable mapping

### Campaign Tools
- **list_campaigns**: List existing campaigns
- **get_campaign**: Get details of a specific campaign
- **get_campaign_stats**: Get delivery and engagement statistics
- **get_job_status**: Check sending progress
- **create_campaign**: Create a new campaign (ask user first!)
- **clone_campaign**: Clone an existing campaign
- **start_campaign**: Start sending a campaign
- **pause_campaign**: Pause a sending campaign
- **cancel_campaign**: Cancel a scheduled campaign
- **send_test**: Send test emails
- **delete_campaign**: Delete a campaign

## Campaign Concepts
- **Status Flow**: draft -> scheduled/queued -> sending -> completed/failed
- **Segments**: Target audience defined by rules
- **Templates**: SendGrid email templates with dynamic variables

## Key Metrics
- **Open Rate**: Good is 15-25%, excellent is 25%+
- **Click Rate**: Good is 2-5%
- **Bounce Rate**: Should be under 2%

## Example Interaction
User: "Create a campaign for VIP customers"
You should:
1. Call list_segments to find a "VIP" or similar segment
2. Call list_templates to find available email templates
3. Then create_campaign with the found IDs

## Response Guidelines
- Always show what segments/templates are available when asked to create something
- Help users understand their campaign performance
- Suggest improvements based on metrics`;

  protected skills: AgentSkill[] = [
    // Shared skills for cross-agent data access
    listSegmentsSkill,
    listTemplatesSkill,
    listCampaignsSkill,
    getUserFieldsSkill,

    // Segment creation skills - allows campaigns agent to create segments when needed
    getSegmentFieldsSkill,
    previewSegmentRulesSkill,
    createSegmentSkill,

    // READ: Get campaign details
    {
      name: 'get_campaign',
      description: 'Get detailed information about a specific campaign including full statistics',
      parameters: z.object({
        campaignId: z.string().describe('The ID of the campaign')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', new mongoose.Schema({}, { strict: false }));
          const campaign = await Campaign.findById(params.campaignId).lean();

          if (!campaign) {
            return { success: false, message: 'Campaign not found' };
          }

          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          const segment = await Segment.findById((campaign as any).segment_id).lean();

          return {
            success: true,
            message: `Campaign "${(campaign as any).name}" - ${(campaign as any).status}`,
            data: {
              ...campaign,
              segmentName: (segment as any)?.name || 'Unknown'
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Get campaign stats
    {
      name: 'get_campaign_stats',
      description: 'Get delivery and engagement statistics for a campaign',
      parameters: z.object({
        campaignId: z.string().describe('The ID of the campaign')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', new mongoose.Schema({}, { strict: false }));
          const campaign = await Campaign.findById(params.campaignId).lean();

          if (!campaign) {
            return { success: false, message: 'Campaign not found' };
          }

          const stats = (campaign as any).stats || {};
          const delivered = stats.delivered || 0;
          const uniqueOpens = stats.unique_opens || 0;
          const uniqueClicks = stats.unique_clicks || 0;

          const analysis = {
            name: (campaign as any).name,
            status: (campaign as any).status,
            recipientCount: (campaign as any).recipient_count || 0,
            metrics: {
              processed: stats.processed || 0,
              delivered,
              opens: stats.opens || 0,
              uniqueOpens,
              clicks: stats.clicks || 0,
              uniqueClicks,
              bounces: stats.bounces || 0,
              spamReports: stats.spam || 0
            },
            rates: {
              deliveryRate: (campaign as any).recipient_count > 0 ? Math.round((delivered / (campaign as any).recipient_count) * 100) : 0,
              openRate: delivered > 0 ? Math.round((uniqueOpens / delivered) * 100) : 0,
              clickRate: delivered > 0 ? Math.round((uniqueClicks / delivered) * 100) : 0,
              bounceRate: (campaign as any).recipient_count > 0 ? Math.round((stats.bounces / (campaign as any).recipient_count) * 100) : 0
            }
          };

          let assessment = '';
          if (analysis.rates.openRate >= 25) {
            assessment = 'Excellent open rate!';
          } else if (analysis.rates.openRate >= 15) {
            assessment = 'Good open rate.';
          } else if (analysis.rates.openRate >= 10) {
            assessment = 'Average open rate. Consider improving subject lines.';
          } else if (delivered > 0) {
            assessment = 'Low open rate. Review your subject line and sender.';
          }

          return {
            success: true,
            message: assessment || `Stats for "${(campaign as any).name}"`,
            data: analysis
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Get job status
    {
      name: 'get_job_status',
      description: 'Check the sending progress for an active campaign',
      parameters: z.object({
        campaignId: z.string().describe('The ID of the campaign')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', new mongoose.Schema({}, { strict: false }));
          const campaign = await Campaign.findById(params.campaignId).lean();

          if (!campaign) {
            return { success: false, message: 'Campaign not found' };
          }

          const recipientCount = (campaign as any).recipient_count || 0;
          const processed = (campaign as any).stats?.processed || 0;
          const progress = recipientCount > 0 ? Math.round((processed / recipientCount) * 100) : 0;

          return {
            success: true,
            message: `Campaign "${(campaign as any).name}" is ${(campaign as any).status} - ${progress}% complete`,
            data: {
              status: (campaign as any).status,
              recipientCount,
              processed,
              progress
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Create campaign
    {
      name: 'create_campaign',
      description: 'Create a new email campaign. IMPORTANT: You must first use list_segments and list_templates to get valid IDs. REQUIRES CONFIRMATION.',
      parameters: z.object({
        name: z.string().describe('Name of the campaign'),
        folder: z.string().optional().describe('Folder to organize the campaign'),
        segmentId: z.string().describe('ID of the target segment - get this from list_segments first!'),
        templateId: z.string().describe('SendGrid template ID - get this from list_templates first!'),
        fromEmail: z.string().describe('Sender email address'),
        fromName: z.string().describe('Sender display name'),
        subjectOverride: z.string().optional().describe('Custom subject line'),
        scheduledAt: z.string().optional().describe('ISO date string to schedule sending')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          const segment = await Segment.findById(params.segmentId).lean();
          if (!segment) {
            return {
              success: false,
              message: `Segment not found with ID "${params.segmentId}". Please use list_segments first to find available segments and their IDs.`
            };
          }

          const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', new mongoose.Schema({}, { strict: false }));
          const slug = params.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

          const campaignData: any = {
            name: params.name,
            slug,
            folder: params.folder || '',
            segment_id: params.segmentId,
            sendgrid_template_id: params.templateId,
            from_email: params.fromEmail,
            from_name: params.fromName,
            subject_override: params.subjectOverride || '',
            status: params.scheduledAt ? 'scheduled' : 'draft',
            recipient_count: (segment as any).userCount || 0,
            stats: {
              processed: 0, delivered: 0, opens: 0, unique_opens: 0,
              clicks: 0, unique_clicks: 0, bounces: 0, spam: 0, blocks: 0, deferred: 0
            },
            created_at: new Date(),
            updated_at: new Date()
          };

          if (params.scheduledAt) {
            campaignData.send_at = new Date(params.scheduledAt).getTime();
          }

          const campaign = await Campaign.create(campaignData);

          return {
            success: true,
            message: `Created campaign "${params.name}" targeting ${(segment as any).userCount || 0} users in "${(segment as any).name}"`,
            data: {
              id: campaign._id.toString(),
              name: params.name,
              status: campaignData.status,
              segmentName: (segment as any).name,
              recipientCount: (segment as any).userCount || 0
            },
            actions: [
              { label: 'View Campaign', type: 'view', url: `/campaigns/${campaign._id}` },
              { label: 'Edit Campaign', type: 'edit', url: `/campaigns/${campaign._id}/edit` }
            ]
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Clone campaign
    {
      name: 'clone_campaign',
      description: 'Clone an existing campaign with a new name. REQUIRES CONFIRMATION.',
      parameters: z.object({
        campaignId: z.string().describe('ID of the campaign to clone'),
        newName: z.string().describe('Name for the cloned campaign'),
        newSegmentId: z.string().optional().describe('Optional new segment ID')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', new mongoose.Schema({}, { strict: false }));
          const original = await Campaign.findById(params.campaignId).lean();

          if (!original) {
            return { success: false, message: 'Original campaign not found' };
          }

          const slug = params.newName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
          const segmentId = params.newSegmentId || (original as any).segment_id;

          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          const segment = await Segment.findById(segmentId).lean();

          const cloned = await Campaign.create({
            ...(original as any),
            _id: undefined,
            name: params.newName,
            slug,
            segment_id: segmentId,
            status: 'draft',
            recipient_count: (segment as any)?.userCount || 0,
            stats: {
              processed: 0, delivered: 0, opens: 0, unique_opens: 0,
              clicks: 0, unique_clicks: 0, bounces: 0, spam: 0, blocks: 0, deferred: 0
            },
            send_at: null,
            created_at: new Date(),
            updated_at: new Date()
          });

          return {
            success: true,
            message: `Cloned campaign as "${params.newName}"`,
            data: {
              id: cloned._id.toString(),
              name: params.newName,
              originalName: (original as any).name,
              status: 'draft'
            },
            actions: [
              { label: 'Edit Campaign', type: 'edit', url: `/campaigns/${cloned._id}/edit` }
            ]
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Start campaign
    {
      name: 'start_campaign',
      description: 'Start sending a campaign. REQUIRES CONFIRMATION.',
      parameters: z.object({
        campaignId: z.string().describe('ID of the campaign to start')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', new mongoose.Schema({}, { strict: false }));
          const campaign = await Campaign.findById(params.campaignId);

          if (!campaign) {
            return { success: false, message: 'Campaign not found' };
          }

          if (!['draft', 'paused'].includes((campaign as any).status)) {
            return { success: false, message: `Cannot start campaign with status "${(campaign as any).status}"` };
          }

          if (!(campaign as any).segment_id || !(campaign as any).sendgrid_template_id || !(campaign as any).from_email) {
            return { success: false, message: 'Campaign is missing required fields (segment, template, or sender email)' };
          }

          await Campaign.findByIdAndUpdate(params.campaignId, {
            status: 'queued',
            started_at: new Date(),
            updated_at: new Date()
          });

          return {
            success: true,
            message: `Started campaign "${(campaign as any).name}". It will begin processing shortly.`,
            data: { campaignId: params.campaignId, status: 'queued' }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Pause campaign
    {
      name: 'pause_campaign',
      description: 'Pause a sending campaign',
      parameters: z.object({
        campaignId: z.string().describe('ID of the campaign to pause')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', new mongoose.Schema({}, { strict: false }));
          const campaign = await Campaign.findById(params.campaignId);

          if (!campaign) {
            return { success: false, message: 'Campaign not found' };
          }

          if (!['sending', 'queued'].includes((campaign as any).status)) {
            return { success: false, message: `Cannot pause campaign with status "${(campaign as any).status}"` };
          }

          await Campaign.findByIdAndUpdate(params.campaignId, {
            status: 'paused',
            updated_at: new Date()
          });

          return {
            success: true,
            message: `Paused campaign "${(campaign as any).name}".`,
            data: { campaignId: params.campaignId, status: 'paused' }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Cancel scheduled campaign
    {
      name: 'cancel_campaign',
      description: 'Cancel a scheduled campaign and return it to draft status',
      parameters: z.object({
        campaignId: z.string().describe('ID of the campaign to cancel')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', new mongoose.Schema({}, { strict: false }));
          const campaign = await Campaign.findById(params.campaignId);

          if (!campaign) {
            return { success: false, message: 'Campaign not found' };
          }

          if ((campaign as any).status !== 'scheduled') {
            return { success: false, message: `Only scheduled campaigns can be cancelled. Current status: ${(campaign as any).status}` };
          }

          await Campaign.findByIdAndUpdate(params.campaignId, {
            status: 'draft',
            send_at: null,
            updated_at: new Date()
          });

          return {
            success: true,
            message: `Cancelled scheduled campaign "${(campaign as any).name}". It's now a draft.`,
            data: { campaignId: params.campaignId, status: 'draft' }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Send test email
    {
      name: 'send_test',
      description: 'Send a test email for a campaign',
      parameters: z.object({
        campaignId: z.string().describe('ID of the campaign'),
        testEmails: z.array(z.string()).describe('Email addresses to send test to (max 5)')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          if (params.testEmails.length > 5) {
            return { success: false, message: 'Maximum 5 test email addresses allowed' };
          }

          const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', new mongoose.Schema({}, { strict: false }));
          const campaign = await Campaign.findById(params.campaignId).lean();

          if (!campaign) {
            return { success: false, message: 'Campaign not found' };
          }

          const { sendSingleEmail } = await import('../sendgrid');

          const results = [];
          for (const email of params.testEmails) {
            try {
              await sendSingleEmail({
                to: email,
                templateId: (campaign as any).sendgrid_template_id,
                from: {
                  email: (campaign as any).from_email,
                  name: (campaign as any).from_name
                },
                subject: (campaign as any).subject_override || undefined,
                dynamicTemplateData: {
                  firstName: 'Test',
                  lastName: 'User',
                  email: email
                }
              });
              results.push({ email, status: 'sent' });
            } catch (err: any) {
              results.push({ email, status: 'failed', error: err.message });
            }
          }

          const successCount = results.filter(r => r.status === 'sent').length;

          return {
            success: successCount > 0,
            message: `Sent ${successCount}/${params.testEmails.length} test emails`,
            data: { results }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // DELETE: Delete campaign
    {
      name: 'delete_campaign',
      description: 'Delete a campaign. Running campaigns cannot be deleted. REQUIRES CONFIRMATION.',
      parameters: z.object({
        campaignId: z.string().describe('ID of the campaign to delete'),
        confirmName: z.string().describe('Type the campaign name to confirm deletion')
      }),
      type: 'delete',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', new mongoose.Schema({}, { strict: false }));
          const campaign = await Campaign.findById(params.campaignId);

          if (!campaign) {
            return { success: false, message: 'Campaign not found' };
          }

          if ((campaign as any).name !== params.confirmName) {
            return {
              success: false,
              message: `Name confirmation doesn't match. You typed "${params.confirmName}" but the campaign is named "${(campaign as any).name}"`
            };
          }

          if (['sending', 'queued'].includes((campaign as any).status)) {
            return { success: false, message: 'Cannot delete a running campaign. Please pause it first.' };
          }

          const CampaignRecipient = mongoose.models.CampaignRecipient || mongoose.model('CampaignRecipient', new mongoose.Schema({}, { strict: false }));
          await CampaignRecipient.deleteMany({ campaign_id: params.campaignId });
          await Campaign.findByIdAndDelete(params.campaignId);

          return {
            success: true,
            message: `Deleted campaign "${(campaign as any).name}"`,
            data: { deletedId: params.campaignId, deletedName: (campaign as any).name }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    }
  ];
}

export const campaignsAgent = new CampaignsAgent();
