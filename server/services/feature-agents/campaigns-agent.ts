/**
 * Campaigns Feature Agent
 *
 * AI agent specialized for email campaign operations:
 * - List and view campaigns
 * - Get campaign statistics and delivery status
 * - List available templates and segments
 * - Create, clone, and manage campaign lifecycle
 */

import { z } from 'zod';
import { BaseFeatureAgent, AgentSkill, AgentActionResult } from './base-agent';
import mongoose from 'mongoose';

// Variable mapping schema
const variableMappingSchema = z.object({
  variable: z.string().describe('Template variable name'),
  fieldPath: z.string().describe('User field path to map'),
  fallback: z.string().optional().describe('Fallback value if field is empty')
});

export class CampaignsAgent extends BaseFeatureAgent {
  protected feature = 'campaigns';

  protected systemPrompt = `You are the Campaigns AI Assistant for a Customer Data Platform (CDP).

## Your Role
Help users create and manage email marketing campaigns. You have access to tools that can:
- List all campaigns with filters
- Get campaign details and statistics
- Check campaign sending progress
- List available SendGrid templates and segments
- Create new campaigns
- Clone existing campaigns
- Start, pause, and cancel campaigns
- Send test emails
- Delete campaigns

## Campaign Concepts
- **Status Flow**: draft -> scheduled/queued -> sending -> completed/failed
- **Segments**: Target audience defined by rules
- **Templates**: SendGrid email templates with variables
- **Variable Mapping**: Map user fields to template variables (e.g., {{name}} -> firstName)

## Key Metrics
- **Delivered**: Emails successfully received
- **Opens**: Total email opens (can be >100% due to re-opens)
- **Unique Opens**: Distinct users who opened
- **Click Rate**: Links clicked divided by delivered
- **Bounces**: Failed deliveries (hard/soft)
- **Spam Reports**: Users marked as spam

## Response Guidelines
- Help users understand their campaign performance
- Suggest improvements based on metrics
- Warn about potential issues (low engagement, high bounces)
- Explain the impact of scheduling decisions`;

  protected skills: AgentSkill[] = [
    // READ: List campaigns
    {
      name: 'list_campaigns',
      description: 'List campaigns with optional status filter',
      parameters: z.object({
        status: z.enum(['draft', 'scheduled', 'queued', 'sending', 'paused', 'completed', 'failed', 'all']).optional().default('all').describe('Filter by status'),
        limit: z.number().optional().default(20).describe('Maximum number to return')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', new mongoose.Schema({}, { strict: false }));
          const query: any = {};
          if (params.status && params.status !== 'all') {
            query.status = params.status;
          }

          const campaigns = await Campaign.find(query)
            .sort({ updated_at: -1 })
            .limit(params.limit || 20)
            .lean();

          const formatted = campaigns.map((c: any) => ({
            id: c._id.toString(),
            name: c.name,
            status: c.status,
            folder: c.folder || '',
            recipientCount: c.recipient_count || 0,
            delivered: c.stats?.delivered || 0,
            opens: c.stats?.opens || 0,
            clicks: c.stats?.clicks || 0,
            openRate: c.stats?.delivered > 0 ? Math.round((c.stats.unique_opens / c.stats.delivered) * 100) : 0,
            createdAt: c.created_at,
            scheduledFor: c.send_at ? new Date(c.send_at).toISOString() : null
          }));

          return {
            success: true,
            message: `Found ${formatted.length} campaign(s)`,
            data: formatted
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

          // Get segment name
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
              spamReports: stats.spam || 0,
              blocks: stats.blocks || 0
            },
            rates: {
              deliveryRate: (campaign as any).recipient_count > 0 ? Math.round((delivered / (campaign as any).recipient_count) * 100) : 0,
              openRate: delivered > 0 ? Math.round((uniqueOpens / delivered) * 100) : 0,
              clickRate: delivered > 0 ? Math.round((uniqueClicks / delivered) * 100) : 0,
              bounceRate: (campaign as any).recipient_count > 0 ? Math.round((stats.bounces / (campaign as any).recipient_count) * 100) : 0
            }
          };

          // Add performance assessment
          let assessment = '';
          if (analysis.rates.openRate >= 25) {
            assessment = 'Excellent open rate! Your subject line and sender reputation are strong.';
          } else if (analysis.rates.openRate >= 15) {
            assessment = 'Good open rate. Consider A/B testing subject lines to improve further.';
          } else if (analysis.rates.openRate >= 10) {
            assessment = 'Average open rate. Review your subject lines and sending time.';
          } else if (delivered > 0) {
            assessment = 'Low open rate. Consider reviewing your subject line, sender name, or list quality.';
          }

          if (analysis.rates.bounceRate > 5) {
            assessment += ' Warning: High bounce rate indicates list quality issues.';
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
              progress,
              startedAt: (campaign as any).started_at,
              completedAt: (campaign as any).completed_at
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: List templates
    {
      name: 'list_templates',
      description: 'List available SendGrid email templates',
      parameters: z.object({
        search: z.string().optional().describe('Search term to filter templates')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const { getTemplates } = await import('../sendgrid');
          const templates = await getTemplates();

          let filtered = templates;
          if (params.search) {
            const searchLower = params.search.toLowerCase();
            filtered = templates.filter((t: any) =>
              t.name.toLowerCase().includes(searchLower)
            );
          }

          return {
            success: true,
            message: `Found ${filtered.length} template(s)`,
            data: filtered.slice(0, 20).map((t: any) => ({
              id: t.id,
              name: t.name,
              versions: t.versions?.length || 0
            }))
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: List segments
    {
      name: 'list_segments',
      description: 'List available segments for campaign targeting',
      parameters: z.object({
        search: z.string().optional().describe('Search term to filter segments')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          let query: any = { isActive: { $ne: false } };
          if (params.search) {
            query.name = { $regex: params.search, $options: 'i' };
          }

          const segments = await Segment.find(query)
            .sort({ name: 1 })
            .limit(50)
            .lean();

          return {
            success: true,
            message: `Found ${segments.length} segment(s)`,
            data: segments.map((s: any) => ({
              id: s._id.toString(),
              name: s.name,
              userCount: s.userCount || 0
            }))
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Get user fields
    {
      name: 'get_user_fields',
      description: 'Get available user fields that can be mapped to template variables',
      parameters: z.object({}),
      type: 'read',
      execute: async (): Promise<AgentActionResult> => {
        try {
          // Common user fields for variable mapping
          const fields = [
            { path: 'email', label: 'Email', type: 'string' },
            { path: 'firstName', label: 'First Name', type: 'string' },
            { path: 'lastName', label: 'Last Name', type: 'string' },
            { path: 'username', label: 'Username', type: 'string' },
            { path: 'phone', label: 'Phone', type: 'string' },
            { path: 'country', label: 'Country', type: 'string' },
            { path: 'city', label: 'City', type: 'string' },
            { path: 'language', label: 'Language', type: 'string' },
            { path: 'currency', label: 'Currency', type: 'string' },
            { path: 'lifetimeValue', label: 'Lifetime Value', type: 'number' },
            { path: 'totalOrders', label: 'Total Orders', type: 'number' }
          ];

          return {
            success: true,
            message: `${fields.length} user fields available for mapping`,
            data: fields
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Create campaign
    {
      name: 'create_campaign',
      description: 'Create a new email campaign. REQUIRES CONFIRMATION.',
      parameters: z.object({
        name: z.string().describe('Name of the campaign'),
        folder: z.string().optional().describe('Folder to organize the campaign'),
        segmentId: z.string().describe('ID of the target segment'),
        templateId: z.string().describe('SendGrid template ID'),
        fromEmail: z.string().describe('Sender email address'),
        fromName: z.string().describe('Sender display name'),
        subjectOverride: z.string().optional().describe('Custom subject line (overrides template)'),
        category: z.string().optional().describe('Category for SendGrid tracking'),
        scheduledAt: z.string().optional().describe('ISO date string to schedule sending')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          // Verify segment exists
          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          const segment = await Segment.findById(params.segmentId).lean();
          if (!segment) {
            return { success: false, message: 'Segment not found. Please provide a valid segment ID.' };
          }

          const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', new mongoose.Schema({}, { strict: false }));

          // Generate slug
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
            category: params.category || '',
            status: params.scheduledAt ? 'scheduled' : 'draft',
            recipient_count: (segment as any).userCount || 0,
            stats: {
              processed: 0,
              delivered: 0,
              opens: 0,
              unique_opens: 0,
              clicks: 0,
              unique_clicks: 0,
              bounces: 0,
              spam: 0,
              blocks: 0,
              deferred: 0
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

          // Get segment for user count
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
            started_at: null,
            completed_at: null,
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

          // Validate campaign has required fields
          if (!(campaign as any).segment_id) {
            return { success: false, message: 'Campaign has no target segment' };
          }
          if (!(campaign as any).sendgrid_template_id) {
            return { success: false, message: 'Campaign has no email template' };
          }
          if (!(campaign as any).from_email) {
            return { success: false, message: 'Campaign has no sender email' };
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
            message: `Paused campaign "${(campaign as any).name}". You can resume it later.`,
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
            return { success: false, message: `Cannot cancel campaign with status "${(campaign as any).status}". Only scheduled campaigns can be cancelled.` };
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

          // Import SendGrid service and send test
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

          // Delete associated recipients
          const CampaignRecipient = mongoose.models.CampaignRecipient || mongoose.model('CampaignRecipient', new mongoose.Schema({}, { strict: false }));
          await CampaignRecipient.deleteMany({ campaign_id: params.campaignId });
          await Campaign.findByIdAndDelete(params.campaignId);

          return {
            success: true,
            message: `Deleted campaign "${(campaign as any).name}" and all associated data`,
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
