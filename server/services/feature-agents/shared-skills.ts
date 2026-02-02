/**
 * Shared Skills
 *
 * Common skills that can be used across multiple feature agents.
 * This enables workflows agent to list segments, campaigns agent to list templates, etc.
 */

import { z } from 'zod';
import mongoose from 'mongoose';
import type { AgentSkill, AgentActionResult } from './base-agent';
import { mongoSegmentationService } from '../mongo-segmentation-service';

// Segment rule schema for creating segments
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
    z.coerce.number(),
    z.boolean(),
    z.array(z.string()),
    z.object({ from: z.union([z.string(), z.coerce.number()]), to: z.union([z.string(), z.coerce.number()]) })
  ]).describe('The value to compare against'),
  logicalOperator: z.enum(['AND', 'OR']).optional().describe('Logical operator to combine with the next rule')
});

/**
 * Shared skill: List all segments
 * Used by: segments, workflows, campaigns agents
 */
export const listSegmentsSkill: AgentSkill = {
  name: 'list_segments',
  description: 'List all available segments with their names and user counts. Use this to find segment IDs for targeting.',
  parameters: z.object({
    search: z.string().optional().describe('Optional search term to filter segments by name'),
    limit: z.coerce.number().optional().default(30).describe('Maximum number of segments to return')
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
        .limit(params.limit || 30)
        .lean();

      const formatted = segments.map((s: any) => ({
        id: s._id.toString(),
        name: s.name,
        description: s.description || '',
        folder: s.folder || '',
        userCount: s.userCount || 0,
        rulesCount: s.rules?.length || 0
      }));

      if (formatted.length === 0) {
        return {
          success: true,
          message: 'No segments found. You can create one using the create_segment tool. First use get_segment_fields to see available fields, then preview_segment_rules to test your rules.',
          data: []
        };
      }

      return {
        success: true,
        message: `Found ${formatted.length} segment(s). Use the 'id' field when creating workflows or campaigns.`,
        data: formatted
      };
    } catch (error: any) {
      return { success: false, message: error.message };
    }
  }
};

/**
 * Shared skill: List SendGrid templates
 * Used by: workflows, campaigns agents
 */
export const listTemplatesSkill: AgentSkill = {
  name: 'list_templates',
  description: 'List all available SendGrid email templates. Use this to find template IDs for workflows or campaigns.',
  parameters: z.object({
    search: z.string().optional().describe('Optional search term to filter templates by name')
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

      const formatted = filtered.slice(0, 30).map((t: any) => ({
        id: t.id,
        name: t.name,
        versions: t.versions?.length || 0,
        updatedAt: t.updated_at
      }));

      if (formatted.length === 0) {
        return {
          success: true,
          message: 'No templates found. Make sure you have SendGrid templates configured.',
          data: []
        };
      }

      return {
        success: true,
        message: `Found ${formatted.length} template(s). Use the 'id' field when creating workflows or campaigns.`,
        data: formatted
      };
    } catch (error: any) {
      return { success: false, message: `Failed to fetch templates: ${error.message}` };
    }
  }
};

/**
 * Shared skill: List workflows
 * Used by: workflows, campaigns agents
 */
export const listWorkflowsSkill: AgentSkill = {
  name: 'list_workflows',
  description: 'List all workflows with their status and statistics',
  parameters: z.object({
    status: z.enum(['draft', 'active', 'paused', 'archived', 'all']).optional().default('all').describe('Filter by status'),
    limit: z.coerce.number().optional().default(20).describe('Maximum number to return')
  }),
  type: 'read',
  execute: async (params): Promise<AgentActionResult> => {
    try {
      const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));
      const query: any = {};
      if (params.status && params.status !== 'all') {
        query.status = params.status;
      }

      const workflows = await Workflow.find(query)
        .sort({ updatedAt: -1 })
        .limit(params.limit || 20)
        .lean();

      // Get segment names
      const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
      const segmentIds = workflows.map((w: any) => w.segmentId).filter(Boolean);
      const segments = await Segment.find({ _id: { $in: segmentIds } }).lean();
      const segmentMap = new Map(segments.map((s: any) => [s._id.toString(), s.name]));

      const formatted = workflows.map((w: any) => ({
        id: w._id.toString(),
        name: w.name,
        description: w.description,
        status: w.status,
        segmentId: w.segmentId,
        segmentName: segmentMap.get(w.segmentId) || 'Unknown',
        stepsCount: w.steps?.length || 0,
        totalRuns: w.stats?.totalRuns || 0
      }));

      return {
        success: true,
        message: `Found ${formatted.length} workflow(s)`,
        data: formatted
      };
    } catch (error: any) {
      return { success: false, message: error.message };
    }
  }
};

/**
 * Shared skill: List campaigns
 * Used by: campaigns agent
 */
export const listCampaignsSkill: AgentSkill = {
  name: 'list_campaigns',
  description: 'List all campaigns with their status and statistics',
  parameters: z.object({
    status: z.enum(['draft', 'scheduled', 'queued', 'sending', 'paused', 'completed', 'failed', 'all']).optional().default('all').describe('Filter by status'),
    limit: z.coerce.number().optional().default(20).describe('Maximum number to return')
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
        segmentId: c.segment_id,
        recipientCount: c.recipient_count || 0,
        delivered: c.stats?.delivered || 0,
        openRate: c.stats?.delivered > 0 ? Math.round((c.stats.unique_opens / c.stats.delivered) * 100) : 0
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
};

/**
 * Shared skill: Get user fields for variable mapping
 * Used by: campaigns agent
 */
export const getUserFieldsSkill: AgentSkill = {
  name: 'get_user_fields',
  description: 'Get available user fields that can be mapped to email template variables',
  parameters: z.object({}),
  type: 'read',
  execute: async (): Promise<AgentActionResult> => {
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
      message: `${fields.length} user fields available for template variable mapping`,
      data: fields
    };
  }
};

/**
 * Shared skill: Preview segment rules
 * Used by: segments, workflows, campaigns agents
 */
export const previewSegmentRulesSkill: AgentSkill = {
  name: 'preview_segment_rules',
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
};

/**
 * Shared skill: Get available segmentation fields
 * Used by: segments, workflows, campaigns agents
 */
export const getSegmentFieldsSkill: AgentSkill = {
  name: 'get_segment_fields',
  description: 'Get all available fields that can be used in segmentation rules. Call this to know what fields you can use when creating segments.',
  parameters: z.object({}),
  type: 'read',
  execute: async (): Promise<AgentActionResult> => {
    try {
      const fields = mongoSegmentationService.getAvailableFields();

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
};

/**
 * Shared skill: Create a segment
 * Used by: segments, workflows, campaigns agents
 * This allows any agent to create segments when needed
 */
export const createSegmentSkill: AgentSkill = {
  name: 'create_segment',
  description: 'Create a new user segment with the specified rules. Use preview_segment_rules first to test your rules. REQUIRES CONFIRMATION.',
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
          { label: 'View Segment', type: 'view', url: `/segments` }
        ]
      };
    } catch (error: any) {
      return { success: false, message: error.message };
    }
  }
};

/**
 * Get all shared skills
 */
export const sharedSkills = {
  listSegments: listSegmentsSkill,
  listTemplates: listTemplatesSkill,
  listWorkflows: listWorkflowsSkill,
  listCampaigns: listCampaignsSkill,
  getUserFields: getUserFieldsSkill,
  previewSegmentRules: previewSegmentRulesSkill,
  getSegmentFields: getSegmentFieldsSkill,
  createSegment: createSegmentSkill
};
