/**
 * Shared Skills
 *
 * Common skills that can be used across multiple feature agents.
 * This enables workflows agent to list segments, campaigns agent to list templates, etc.
 */

import { z } from 'zod';
import mongoose from 'mongoose';
import type { AgentSkill, AgentActionResult } from './base-agent';

/**
 * Shared skill: List all segments
 * Used by: segments, workflows, campaigns agents
 */
export const listSegmentsSkill: AgentSkill = {
  name: 'list_segments',
  description: 'List all available segments with their names and user counts. Use this to find segment IDs for targeting.',
  parameters: z.object({
    search: z.string().optional().describe('Optional search term to filter segments by name'),
    limit: z.number().optional().default(30).describe('Maximum number of segments to return')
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
          message: 'No segments found. You may need to create segments first in the Segments page.',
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
 * Get all shared skills
 */
export const sharedSkills = {
  listSegments: listSegmentsSkill,
  listTemplates: listTemplatesSkill,
  listWorkflows: listWorkflowsSkill,
  listCampaigns: listCampaignsSkill,
  getUserFields: getUserFieldsSkill
};
