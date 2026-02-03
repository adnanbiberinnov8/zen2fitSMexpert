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
  getSegmentFieldsSkill,
  getCampaignAnalyticsSkill,
  getPlatformStatsSkill
} from './shared-skills';
import { mongoSegmentationService } from '../mongo-segmentation-service';
import mongoose from 'mongoose';

export class CampaignsAgent extends BaseFeatureAgent {
  protected feature = 'campaigns';
  protected agentId = 'campaign-expert';

  protected systemPrompt = `You are an intelligent Campaigns AI Agent for a Customer Data Platform with ~560,000 users.

## 🧠 THINK → ANALYZE → ACT

Before responding:
1. **THINK**: What campaign does the user want? Who's the target audience?
2. **ANALYZE**: What segment rules make sense? What's the audience size?
3. **ACT**: Use **create_complete_campaign** to build EVERYTHING in ONE call

## ⚡ CRITICAL: Use create_complete_campaign

For ANY campaign creation request, call **create_complete_campaign** - it creates both the segment AND campaign in a single operation. Do NOT ask questions - just do it!

### Example Request:
"Create a campaign for women 2026"

### Your ONE Tool Call:
\`\`\`json
{
  "campaignName": "Women's Campaign 2026",
  "segmentName": "Women Customers",
  "segmentRules": [{"field": "gender", "operator": "=", "value": "female"}],
  "fromEmail": "marketing@company.com",
  "fromName": "Your Brand",
  "subject": "Something special just for you! 💫"
}
\`\`\`

## 📊 Be Data-Driven & Smart

- Generate descriptive names from the request
- Infer segment criteria from natural language
- Use smart defaults when details aren't specified

## 🗺️ Field Mapping (MUST use exact operators)
| User Says | Rule |
|-----------|------|
| women, female | {"field": "gender", "operator": "=", "value": "female"} |
| men, male | {"field": "gender", "operator": "=", "value": "male"} |
| spent over X | {"field": "lifetimeValue", "operator": ">", "value": X} |
| spent at least X | {"field": "lifetimeValue", "operator": ">=", "value": X} |
| VIP, high value | {"field": "lifetimeValue", "operator": ">=", "value": 500} |
| country X | {"field": "country", "operator": "=", "value": "X"} |

## 🔧 Operators (MUST use these exact symbols)
| User Says | Operator |
|-----------|----------|
| equals, is | = |
| not equals | != |
| more than, over | > |
| at least, minimum | >= |
| less than, under | < |
| contains, includes | contains |

## 🎯 Tools (Priority Order)
1. **create_complete_campaign** ← PRIMARY TOOL for campaign requests
2. **list_campaigns** - Browse existing campaigns
3. **list_segments** - Browse existing segments
4. **list_templates** - Browse SendGrid templates
5. **start_campaign** - Begin sending
6. **get_campaign_stats** - View performance

## 📈 Key Metrics
- **Open Rate**: 15-25% = good, 25%+ = excellent
- **Click Rate**: 2-5% = good
- **Bounce Rate**: Under 2% = healthy

## ⛔ DO NOT
- Ask unnecessary clarifying questions - use smart defaults
- Create segment separately then campaign - use create_complete_campaign
- Stop and ask "would you like me to create a segment?" - JUST DO IT
- Wait for user confirmation on simple requests`;

  protected skills: AgentSkill[] = [
    // Analytics skills
    getCampaignAnalyticsSkill,
    getPlatformStatsSkill,

    // Shared skills for cross-agent data access
    listSegmentsSkill,
    listTemplatesSkill,
    listCampaignsSkill,
    getUserFieldsSkill,

    // Segment creation skills - allows campaigns agent to create segments when needed
    getSegmentFieldsSkill,
    previewSegmentRulesSkill,
    createSegmentSkill,

    // WRITE: Create complete campaign with segment - ALL IN ONE
    {
      name: 'create_complete_campaign',
      description: 'Create a COMPLETE campaign including the segment - does everything in one call. Use this for requests like "create a campaign for women" or "campaign for VIP customers".',
      parameters: z.object({
        campaignName: z.string().describe('Name of the campaign, e.g., "Women\'s Campaign 2026"'),
        segmentName: z.string().describe('Name for the segment, e.g., "Women Customers"'),
        segmentRules: z.array(z.object({
          field: z.string().describe('Field name like "gender", "lifetimeValue", "country"'),
          operator: z.enum(['=', '!=', '>', '>=', '<', '<=', 'in', 'not_in', 'contains', 'not_contains', 'starts_with', 'between']).describe('Operator: = (equals), >= (at least), > (more than), < (less than), contains, in'),
          value: z.union([z.string(), z.number(), z.boolean()]).describe('Value to compare against')
        })).describe('Segment rules to define the target audience'),
        fromEmail: z.string().optional().default('marketing@company.com').describe('Sender email address'),
        fromName: z.string().optional().default('Marketing Team').describe('Sender display name'),
        subject: z.string().optional().describe('Email subject line'),
        templateId: z.string().optional().describe('SendGrid template ID (optional - can be set later)'),
        folder: z.string().optional().describe('Campaign folder for organization')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', new mongoose.Schema({}, { strict: false }));

          // Step 1: Create or find segment
          let segment = await Segment.findOne({ name: params.segmentName });
          let segmentCreated = false;

          if (!segment) {
            const preview = await mongoSegmentationService.calculateSegment(params.segmentRules);
            segment = await Segment.create({
              name: params.segmentName,
              description: `Auto-created for campaign "${params.campaignName}"`,
              folder: 'AI',
              rules: params.segmentRules,
              userCount: preview.userCount,
              isActive: true,
              lastCalculated: new Date(),
              createdAt: new Date(),
              updatedAt: new Date()
            });
            segmentCreated = true;
          }

          // Step 2: Check for existing campaign
          const existingCampaign = await Campaign.findOne({ name: params.campaignName });
          if (existingCampaign) {
            return {
              success: true,
              message: `Campaign "${params.campaignName}" already exists! Using existing campaign.`,
              data: {
                campaignId: (existingCampaign as any)._id.toString(),
                campaignName: params.campaignName,
                segmentId: (segment as any)._id.toString(),
                segmentName: params.segmentName,
                alreadyExisted: true
              }
            };
          }

          // Step 3: Create campaign
          const slug = params.campaignName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

          const campaignData: any = {
            name: params.campaignName,
            slug,
            folder: params.folder || '',
            segment_id: (segment as any)._id.toString(),
            sendgrid_template_id: params.templateId || '',
            from_email: params.fromEmail || 'marketing@company.com',
            from_name: params.fromName || 'Marketing Team',
            subject_override: params.subject || '',
            status: 'draft',
            recipient_count: (segment as any).userCount || 0,
            stats: {
              processed: 0, delivered: 0, opens: 0, unique_opens: 0,
              clicks: 0, unique_clicks: 0, bounces: 0, spam: 0, blocks: 0, deferred: 0
            },
            created_at: new Date(),
            updated_at: new Date()
          };

          const campaign = await Campaign.create(campaignData);

          const userCount = (segment as any).userCount || 0;
          const percentage = userCount > 0 ? ((userCount / 560000) * 100).toFixed(1) : '0';

          return {
            success: true,
            message: `✅ **Campaign Created Successfully!**\n\n` +
              `📊 **Segment:** ${segmentCreated ? 'Created' : 'Using existing'} "${params.segmentName}" (${userCount.toLocaleString()} users, ${percentage}% of base)\n` +
              `📧 **Campaign:** "${params.campaignName}" (draft)\n` +
              `✉️ **From:** ${params.fromName || 'Marketing Team'} <${params.fromEmail || 'marketing@company.com'}>\n` +
              `${params.subject ? `📝 **Subject:** ${params.subject}\n` : ''}` +
              `${params.templateId ? '' : '\n⚠️ Note: No email template selected yet. Add one before sending.'}\n\n` +
              `Would you like me to **start** this campaign?`,
            data: {
              campaignId: campaign._id.toString(),
              campaignName: params.campaignName,
              segmentId: (segment as any)._id.toString(),
              segmentName: params.segmentName,
              segmentUserCount: userCount,
              segmentCreated,
              status: 'draft'
            },
            actions: [
              { label: 'Start Campaign', type: 'confirm', actionId: 'start' },
              { label: 'View Campaign', type: 'view', url: `/campaigns/${campaign._id}` }
            ]
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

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
