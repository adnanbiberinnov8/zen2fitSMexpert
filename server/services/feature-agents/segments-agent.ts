/**
 * Segments Feature Agent
 *
 * AI agent specialized for segment operations:
 * - List and search segments
 * - Preview segment rules
 * - Get available segmentation fields
 * - Create, update, delete segments
 * - Recalculate segment user counts
 */

import { z } from 'zod';
import { BaseFeatureAgent, AgentSkill, AgentActionResult } from './base-agent';
import { mongoSegmentationService } from '../mongo-segmentation-service';
import mongoose from 'mongoose';

// Segment rule schema (simplified for agent use)
const segmentRuleSchema = z.object({
  field: z.string().describe('The field to filter on (e.g., "lifetimeValue", "country", "email_consent")'),
  operator: z.enum([
    'equals', 'not_equals', 'contains', 'not_contains',
    'greater_than', 'less_than', 'greater_than_or_equal', 'less_than_or_equal',
    'between', 'is_empty', 'is_not_empty', 'in', 'not_in',
    'before', 'after', 'within_last'
  ]).describe('The comparison operator'),
  value: z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.array(z.string()),
    z.object({ from: z.union([z.string(), z.number()]), to: z.union([z.string(), z.number()]) })
  ]).describe('The value to compare against'),
  logicalOperator: z.enum(['AND', 'OR']).optional().describe('Logical operator to combine with the next rule')
});

export class SegmentsAgent extends BaseFeatureAgent {
  protected feature = 'segments';

  protected systemPrompt = `You are the Segments AI Assistant for a Customer Data Platform (CDP).

## Your Role
Help users create, manage, and understand customer segments. You have access to tools that can:
- List all segments
- Get segment details
- Preview users matching rules
- Get available segmentation fields
- Create new segments
- Update existing segments
- Delete segments
- Recalculate segment counts

## CDP Context
The platform manages ~560,000 customer profiles from:
- Sitefinity CRM (loyalty users with purchase history)
- Newsletter subscriptions (email-only subscribers)

## Segmentation Concepts
- **Rules**: Conditions like "lifetimeValue > 500" or "country equals 'Romania'"
- **Logical Operators**: Rules can be combined with AND (all must match) or OR (any can match)
- **User Types**: loyalty (full profiles), newsletter (email only), unknown (cookies only)
- **Consent Fields**: email_consent, sms_consent, phone_consent

## Common Fields
- lifetimeValue, totalOrders, avgOrderValue (purchase data)
- lastOrderDate, firstOrderDate (activity dates)
- country, currency, language (demographics)
- email_consent, sms_consent, phone_consent (consent)
- email, firstName, lastName, phone (contact info)
- userType (loyalty, newsletter, unknown)

## Response Guidelines
- Be concise and action-oriented
- When creating segments, suggest good rule combinations
- Explain user counts in context (e.g., "That's about 5% of your total users")
- For complex segments, break down the logic step by step`;

  protected skills: AgentSkill[] = [
    // READ: List segments
    {
      name: 'list_segments',
      description: 'List all segments with their names, user counts, and basic info. Use this to see what segments exist.',
      parameters: z.object({
        search: z.string().optional().describe('Optional search term to filter segments by name'),
        folder: z.string().optional().describe('Optional folder name to filter segments'),
        limit: z.number().optional().default(20).describe('Maximum number of segments to return')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          let query: any = {};

          if (params.search) {
            query.name = { $regex: params.search, $options: 'i' };
          }
          if (params.folder) {
            query.folder = params.folder;
          }

          const segments = await Segment.find(query)
            .sort({ updatedAt: -1 })
            .limit(params.limit || 20)
            .lean();

          const formatted = segments.map((s: any) => ({
            id: s._id.toString(),
            name: s.name,
            description: s.description,
            folder: s.folder || 'No folder',
            userCount: s.userCount || 0,
            rulesCount: s.rules?.length || 0,
            refreshInterval: s.refreshInterval || 'daily',
            lastCalculated: s.lastCalculated
          }));

          return {
            success: true,
            message: `Found ${formatted.length} segment(s)`,
            data: formatted
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Get segment details
    {
      name: 'get_segment',
      description: 'Get detailed information about a specific segment including its rules',
      parameters: z.object({
        segmentId: z.string().describe('The ID of the segment to retrieve')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          const segment = await Segment.findById(params.segmentId).lean();

          if (!segment) {
            return { success: false, message: 'Segment not found' };
          }

          return {
            success: true,
            message: `Segment "${(segment as any).name}" has ${(segment as any).userCount || 0} users`,
            data: segment
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Preview rules
    {
      name: 'preview_rules',
      description: 'Preview how many users match a set of rules WITHOUT creating a segment. Use this to test rules before creating.',
      parameters: z.object({
        rules: z.array(segmentRuleSchema).describe('Array of rules to preview')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const result = await mongoSegmentationService.previewSegment(params.rules);

          return {
            success: true,
            message: `${result.count} users match these rules`,
            data: {
              count: result.count,
              sampleUsers: result.users.slice(0, 5).map((u: any) => ({
                email: u.email,
                name: u.firstName && u.lastName ? `${u.firstName} ${u.lastName}` : u.username,
                userType: u.userType
              }))
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Get available fields
    {
      name: 'get_available_fields',
      description: 'Get all available fields that can be used in segmentation rules',
      parameters: z.object({}),
      type: 'read',
      execute: async (): Promise<AgentActionResult> => {
        try {
          // Import segment fields service
          const fields = await import('../segment-fields-service').then(m => m.segmentFieldsService.getAvailableFields());

          // Group by category for better presentation
          const grouped = fields.reduce((acc: any, field: any) => {
            const category = field.category || 'Other';
            if (!acc[category]) acc[category] = [];
            acc[category].push({
              name: field.name,
              label: field.label,
              type: field.type,
              operators: field.operators
            });
            return acc;
          }, {});

          return {
            success: true,
            message: `${fields.length} fields available for segmentation`,
            data: grouped
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Count users matching criteria
    {
      name: 'count_users',
      description: 'Quick count of users matching simple criteria',
      parameters: z.object({
        field: z.string().describe('Field to filter on'),
        operator: z.string().describe('Comparison operator'),
        value: z.any().describe('Value to compare')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const rules = [{
            field: params.field,
            operator: params.operator,
            value: params.value
          }];
          const result = await mongoSegmentationService.previewSegment(rules);

          return {
            success: true,
            message: `${result.count} users have ${params.field} ${params.operator} ${params.value}`,
            data: { count: result.count }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Create segment
    {
      name: 'create_segment',
      description: 'Create a new user segment with the specified rules. REQUIRES CONFIRMATION.',
      parameters: z.object({
        name: z.string().describe('Name of the segment'),
        description: z.string().optional().describe('Description of what this segment represents'),
        folder: z.string().optional().describe('Folder to organize the segment'),
        rules: z.array(segmentRuleSchema).describe('Array of segmentation rules'),
        refreshInterval: z.enum(['5min', '1hour', 'daily']).optional().default('daily').describe('How often to recalculate')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));

          // Check for duplicate name
          const existing = await Segment.findOne({ name: params.name });
          if (existing) {
            return { success: false, message: `A segment named "${params.name}" already exists` };
          }

          // Preview to get user count
          const preview = await mongoSegmentationService.previewSegment(params.rules);

          // Create the segment
          const segment = await Segment.create({
            name: params.name,
            description: params.description || '',
            folder: params.folder || '',
            rules: params.rules,
            refreshInterval: params.refreshInterval || 'daily',
            userCount: preview.count,
            isActive: true,
            lastCalculated: new Date(),
            createdAt: new Date(),
            updatedAt: new Date()
          });

          return {
            success: true,
            message: `Created segment "${params.name}" with ${preview.count} users`,
            data: {
              id: segment._id.toString(),
              name: params.name,
              userCount: preview.count,
              rules: params.rules
            },
            actions: [
              { label: 'View Segment', type: 'view', url: `/segments` },
              { label: 'Edit Rules', type: 'edit', url: `/rules?edit=${encodeURIComponent(JSON.stringify({ id: segment._id.toString(), name: params.name, rules: params.rules }))}` }
            ]
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Update segment
    {
      name: 'update_segment',
      description: 'Update an existing segment\'s name, description, rules, or settings. REQUIRES CONFIRMATION.',
      parameters: z.object({
        segmentId: z.string().describe('ID of the segment to update'),
        name: z.string().optional().describe('New name for the segment'),
        description: z.string().optional().describe('New description'),
        folder: z.string().optional().describe('New folder'),
        rules: z.array(segmentRuleSchema).optional().describe('New rules array'),
        refreshInterval: z.enum(['5min', '1hour', 'daily']).optional().describe('New refresh interval')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));

          const segment = await Segment.findById(params.segmentId);
          if (!segment) {
            return { success: false, message: 'Segment not found' };
          }

          const updates: any = { updatedAt: new Date() };
          if (params.name) updates.name = params.name;
          if (params.description !== undefined) updates.description = params.description;
          if (params.folder !== undefined) updates.folder = params.folder;
          if (params.refreshInterval) updates.refreshInterval = params.refreshInterval;

          if (params.rules) {
            updates.rules = params.rules;
            // Recalculate user count with new rules
            const preview = await mongoSegmentationService.previewSegment(params.rules);
            updates.userCount = preview.count;
            updates.lastCalculated = new Date();
          }

          await Segment.findByIdAndUpdate(params.segmentId, updates);

          return {
            success: true,
            message: `Updated segment "${params.name || (segment as any).name}"`,
            data: { id: params.segmentId, ...updates },
            actions: [
              { label: 'View Segment', type: 'view', url: `/segments` }
            ]
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // DELETE: Delete segment
    {
      name: 'delete_segment',
      description: 'Delete a segment. Cannot delete segments used by active campaigns or workflows. REQUIRES DOUBLE CONFIRMATION.',
      parameters: z.object({
        segmentId: z.string().describe('ID of the segment to delete'),
        confirmName: z.string().describe('Type the segment name to confirm deletion')
      }),
      type: 'delete',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));

          const segment = await Segment.findById(params.segmentId);
          if (!segment) {
            return { success: false, message: 'Segment not found' };
          }

          // Verify name confirmation
          if ((segment as any).name !== params.confirmName) {
            return {
              success: false,
              message: `Name confirmation doesn't match. You typed "${params.confirmName}" but the segment is named "${(segment as any).name}"`
            };
          }

          // Check if used by campaigns
          const Campaign = mongoose.models.Campaign || mongoose.model('Campaign', new mongoose.Schema({}, { strict: false }));
          const activeCampaigns = await Campaign.countDocuments({
            segment_id: params.segmentId,
            status: { $in: ['sending', 'scheduled', 'queued'] }
          });

          if (activeCampaigns > 0) {
            return {
              success: false,
              message: `Cannot delete: this segment is used by ${activeCampaigns} active campaign(s)`
            };
          }

          // Check if used by workflows
          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));
          const activeWorkflows = await Workflow.countDocuments({
            segmentId: params.segmentId,
            status: 'active'
          });

          if (activeWorkflows > 0) {
            return {
              success: false,
              message: `Cannot delete: this segment is used by ${activeWorkflows} active workflow(s)`
            };
          }

          // Safe to delete
          await Segment.findByIdAndDelete(params.segmentId);

          return {
            success: true,
            message: `Deleted segment "${(segment as any).name}"`,
            data: { deletedId: params.segmentId, deletedName: (segment as any).name }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Recalculate segment
    {
      name: 'recalculate_segment',
      description: 'Recalculate the user count for a segment based on its current rules',
      parameters: z.object({
        segmentId: z.string().describe('ID of the segment to recalculate')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));

          const segment = await Segment.findById(params.segmentId);
          if (!segment) {
            return { success: false, message: 'Segment not found' };
          }

          const result = await mongoSegmentationService.previewSegment((segment as any).rules || []);

          await Segment.findByIdAndUpdate(params.segmentId, {
            userCount: result.count,
            lastCalculated: new Date(),
            updatedAt: new Date()
          });

          return {
            success: true,
            message: `Recalculated "${(segment as any).name}": ${result.count} users`,
            data: {
              id: params.segmentId,
              name: (segment as any).name,
              previousCount: (segment as any).userCount,
              newCount: result.count
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    }
  ];

  /**
   * Get preview for write operations
   */
  protected async getPreview(skill: AgentSkill, params: any): Promise<any> {
    if (skill.name === 'create_segment' && params.rules) {
      try {
        const result = await mongoSegmentationService.previewSegment(params.rules);
        return {
          ...params,
          estimatedUserCount: result.count,
          sampleUsers: result.users.slice(0, 3).map((u: any) => ({
            email: u.email,
            name: u.firstName && u.lastName ? `${u.firstName} ${u.lastName}` : u.username
          }))
        };
      } catch {
        return params;
      }
    }
    return params;
  }
}

export const segmentsAgent = new SegmentsAgent();
