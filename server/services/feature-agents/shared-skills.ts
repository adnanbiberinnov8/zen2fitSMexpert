/**
 * Shared Skills
 *
 * Common skills that can be used across multiple feature agents.
 * This enables workflows agent to list segments, campaigns agent to list templates, etc.
 */

import { z } from 'zod';
import { eq, desc, asc, sql, count, and, or, ilike, inArray, gte, lte, ne, isNotNull, lt } from 'drizzle-orm';
import { db } from '../../db';
import {
  segmentsTable,
  workflowsTable,
  campaignsTable,
  emailTemplatesTable,
  usersTable,
  ordersTable,
  optOutsTable,
  recipientsTable,
  campaignEventsTable,
  cartsTable
} from '@shared/pg-schema';
import type { AgentSkill, AgentActionResult } from './base-agent';
import { segmentationService } from '../segmentation-service';
import { sendGridService } from '../sendgrid-service';

// ============================================================================
// Country Name/Code Normalization
// ============================================================================

/**
 * Maps full country names and alternate codes to the primary code used in the database.
 * Database stores 2-letter codes (e.g., "SL" for Slovenia, "HR" for Croatia).
 */
const COUNTRY_NAME_TO_CODE: Record<string, string> = {
  // Slovenia (stored as SL in orders)
  'slovenia': 'SL',
  'si': 'SL',
  'svn': 'SL',

  // Croatia
  'croatia': 'HR',
  'hrv': 'HR',
  'cro': 'HR',

  // Serbia
  'serbia': 'SR',
  'rs': 'SR',
  'srb': 'SR',

  // Romania
  'romania': 'RO',
  'rom': 'RO',
  'rou': 'RO',

  // Bulgaria
  'bulgaria': 'BG',
  'bgr': 'BG',

  // Germany
  'germany': 'DE',
  'deutschland': 'DE',
  'deu': 'DE',

  // Austria
  'austria': 'AT',
  'österreich': 'AT',
  'aut': 'AT',

  // Hungary
  'hungary': 'HU',
  'magyarország': 'HU',
  'hun': 'HU',

  // Bosnia
  'bosnia': 'BA',
  'bosnia and herzegovina': 'BA',
  'bih': 'BA',

  // Macedonia
  'macedonia': 'MK',
  'north macedonia': 'MK',
  'mkd': 'MK',

  // Czech Republic
  'czech republic': 'CZ',
  'czechia': 'CZ',
  'cze': 'CZ',

  // Poland
  'poland': 'PL',
  'polska': 'PL',
  'pol': 'PL',

  // Slovakia
  'slovakia': 'SK',
  'svk': 'SK',

  // Switzerland
  'switzerland': 'CH',
  'schweiz': 'CH',
  'che': 'CH',

  // Italy
  'italy': 'IT',
  'italia': 'IT',
  'ita': 'IT',

  // France
  'france': 'FR',
  'fra': 'FR',

  // Netherlands
  'netherlands': 'NL',
  'holland': 'NL',
  'nld': 'NL',

  // Belgium
  'belgium': 'BE',
  'bel': 'BE',
};

/**
 * Normalize country input to the code format used in the database.
 * Handles full names (e.g., "Slovenia") and alternate codes (e.g., "SI").
 * Returns uppercase if no mapping found (assumes it's already a valid code).
 */
function normalizeCountryForQuery(input: string): string {
  const lower = input.toLowerCase().trim();
  return COUNTRY_NAME_TO_CODE[lower] || input.toUpperCase();
}

// ============================================================================
// Intent Mapping Constants
// ============================================================================

/**
 * Maps natural language intent keywords to database field names
 */
export const INTENT_TO_FIELD_MAP: Record<string, string[]> = {
  // Spending/Value related
  'spending': ['lifetimeValue', 'spent30Days', 'spent90Days'],
  'spent': ['lifetimeValue', 'spent30Days', 'spent90Days'],
  'value': ['lifetimeValue', 'averageOrderValue'],
  'lifetime': ['lifetimeValue'],
  'lifetime value': ['lifetimeValue'],
  'total spent': ['lifetimeValue'],
  'revenue': ['lifetimeValue'],

  // Order/Purchase related
  'orders': ['totalPurchases', 'orders30Days'],
  'purchased': ['totalPurchases', 'hasPurchased'],
  'purchases': ['totalPurchases'],
  'bought': ['totalPurchases', 'hasPurchased'],
  'transactions': ['totalPurchases'],

  // Demographics
  'country': ['country'],
  'location': ['country', 'city'],
  'city': ['city'],
  'language': ['language'],
  'currency': ['currency'],

  // Consent/Subscription
  'consent': ['consent_email', 'consent_sms'],
  'email consent': ['consent_email'],
  'sms consent': ['consent_sms'],
  'subscribed': ['consent_email', 'consent_sms'],
  'newsletter': ['consent_email'],

  // Cart/Engagement
  'abandoned cart': ['hasAbandonedCart', 'abandonedCartValue'],
  'cart': ['hasAbandonedCart', 'abandonedCartValue'],
  'abandoned': ['hasAbandonedCart'],

  // Recency
  'last purchase': ['lastOrderDaysAgo'],
  'recent': ['lastOrderDaysAgo', 'spent30Days'],
  'inactive': ['lastOrderDaysAgo'],
  'active': ['lastOrderDaysAgo', 'orders30Days'],

  // User type
  'loyalty': ['userType'],
  'newsletter subscriber': ['userType'],
  'user type': ['userType'],
};

/**
 * Maps natural language operators to database operators
 */
export const INTENT_TO_OPERATOR_MAP: Record<string, string> = {
  // Greater than or equal
  'reaches': 'greater_than_or_equal',
  'at least': 'greater_than_or_equal',
  'minimum': 'greater_than_or_equal',
  'or more': 'greater_than_or_equal',
  '>=': 'greater_than_or_equal',

  // Greater than
  'more than': 'greater_than',
  'over': 'greater_than',
  'above': 'greater_than',
  'exceeds': 'greater_than',
  '>': 'greater_than',

  // Less than
  'less than': 'less_than',
  'under': 'less_than',
  'below': 'less_than',
  '<': 'less_than',

  // Less than or equal
  'at most': 'less_than_or_equal',
  'maximum': 'less_than_or_equal',
  'or less': 'less_than_or_equal',
  '<=': 'less_than_or_equal',

  // Equals
  'is': 'equals',
  'equals': 'equals',
  '=': 'equals',
  'exactly': 'equals',

  // Not equals
  'is not': 'not_equals',
  'not': 'not_equals',
  '!=': 'not_equals',

  // Contains
  'contains': 'contains',
  'includes': 'contains',
  'has': 'contains',
};

/**
 * Human-readable labels for database fields
 */
export const FIELD_LABELS: Record<string, string> = {
  'lifetimeValue': 'Lifetime Value',
  'spent30Days': 'Spent (30 days)',
  'spent90Days': 'Spent (90 days)',
  'totalPurchases': 'Total Purchases',
  'orders30Days': 'Orders (30 days)',
  'hasPurchased': 'Has Purchased',
  'averageOrderValue': 'Average Order Value',
  'country': 'Country',
  'city': 'City',
  'language': 'Language',
  'currency': 'Currency',
  'consent_email': 'Email Consent',
  'consent_sms': 'SMS Consent',
  'hasAbandonedCart': 'Has Abandoned Cart',
  'abandonedCartValue': 'Abandoned Cart Value',
  'lastOrderDaysAgo': 'Days Since Last Order',
  'userType': 'User Type',
  'email': 'Email',
  'firstName': 'First Name',
  'lastName': 'Last Name',
};

/**
 * Human-readable labels for operators
 */
export const OPERATOR_LABELS: Record<string, string> = {
  'equals': 'is',
  'not_equals': 'is not',
  'contains': 'contains',
  'not_contains': 'does not contain',
  'greater_than': 'is greater than',
  'less_than': 'is less than',
  'greater_than_or_equal': 'is at least',
  'less_than_or_equal': 'is at most',
  'between': 'is between',
  'is_empty': 'is empty',
  'is_not_empty': 'is not empty',
  'in': 'is one of',
  'not_in': 'is not one of',
  'before': 'is before',
  'after': 'is after',
  'within_last': 'within last',
};

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Get human-readable label for a field
 */
export function getFieldLabel(field: string): string {
  return FIELD_LABELS[field] || field.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
}

/**
 * Get human-readable label for an operator
 */
export function getOperatorLabel(operator: string): string {
  return OPERATOR_LABELS[operator] || operator.replace(/_/g, ' ');
}

/**
 * Generate a human-readable summary of segment rules
 */
export function generateRuleSummary(rules: any[]): string {
  if (!rules || rules.length === 0) return 'No rules defined';

  return rules.map((rule, index) => {
    const fieldLabel = getFieldLabel(rule.field);
    const operatorLabel = getOperatorLabel(rule.operator);
    let valueStr = rule.value;

    // Format value for display
    if (typeof valueStr === 'object' && valueStr !== null) {
      if ('from' in valueStr && 'to' in valueStr) {
        valueStr = `${valueStr.from} and ${valueStr.to}`;
      } else if (Array.isArray(valueStr)) {
        valueStr = valueStr.join(', ');
      }
    }

    const ruleText = `${fieldLabel} ${operatorLabel} ${valueStr}`;

    // Add logical operator if not the last rule
    if (index < rules.length - 1 && rule.logicalOperator) {
      return `${ruleText} ${rule.logicalOperator}`;
    }
    return ruleText;
  }).join(' ');
}

/**
 * Parse user intent to extract field, operator, and value
 */
export function parseIntent(intent: string): { fields: string[], operator: string | null, value: string | number | null } {
  const intentLower = intent.toLowerCase();

  // Find matching fields
  let matchedFields: string[] = [];
  for (const [keyword, fields] of Object.entries(INTENT_TO_FIELD_MAP)) {
    if (intentLower.includes(keyword)) {
      matchedFields = [...new Set([...matchedFields, ...fields])];
    }
  }

  // Find matching operator
  let matchedOperator: string | null = null;
  for (const [keyword, operator] of Object.entries(INTENT_TO_OPERATOR_MAP)) {
    if (intentLower.includes(keyword)) {
      matchedOperator = operator;
      break;
    }
  }

  // Extract numeric value
  const numMatch = intent.match(/(\d+(?:[.,]\d+)?)/);
  let value: string | number | null = null;
  if (numMatch) {
    value = parseFloat(numMatch[1].replace(',', '.'));
  }

  return { fields: matchedFields, operator: matchedOperator, value };
}

/**
 * Score how well a segment matches the user intent
 */
export function scoreSegmentMatch(segment: any, parsedIntent: { fields: string[], operator: string | null, value: string | number | null }): number {
  if (!segment.rules || segment.rules.length === 0) return 0;

  let score = 0;
  const { fields, operator, value } = parsedIntent;

  for (const rule of segment.rules) {
    // Field match
    if (fields.includes(rule.field)) {
      score += 30;

      // Operator match
      if (operator && rule.operator === operator) {
        score += 20;
      }

      // Value match (exact or close)
      if (value !== null && rule.value !== undefined) {
        const ruleValue = typeof rule.value === 'number' ? rule.value : parseFloat(rule.value);
        if (!isNaN(ruleValue)) {
          if (ruleValue === value) {
            score += 50; // Exact match
          } else {
            // Close match (within 20%)
            const diff = Math.abs(ruleValue - value) / Math.max(ruleValue, value as number);
            if (diff <= 0.2) {
              score += 30;
            } else if (diff <= 0.5) {
              score += 10;
            }
          }
        }
      }
    }
  }

  return score;
}

// Segment rule schema for creating segments
const segmentRuleSchema = z.object({
  field: z.string().describe('The field to filter on (e.g., "lifetimeValue", "country", "email_consent")'),
  operator: z.enum([
    '=', '!=', '>', '>=', '<', '<=',
    'in', 'not_in', 'contains', 'not_contains', 'starts_with', 'between'
  ]).describe('Operator: = (equals), != (not equals), > (greater than), >= (at least), < (less than), <= (at most), in, not_in, contains, not_contains, starts_with, between'),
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
      const conditions = [ne(segmentsTable.isActive, false)];

      if (params.search) {
        conditions.push(ilike(segmentsTable.name, `%${params.search}%`));
      }

      const segments = await db
        .select()
        .from(segmentsTable)
        .where(and(...conditions))
        .orderBy(asc(segmentsTable.name))
        .limit(params.limit || 30);

      const formatted = segments.map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description || '',
        folder: s.folder || '',
        userCount: s.userCount || 0,
        rulesCount: (s.rules as any[])?.length || 0
      }));

      if (formatted.length === 0) {
        return {
          success: true,
          message: `No segments found. ASK THE USER if they would like you to create a segment for them. Do not create one automatically.`,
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
 * Shared skill: Search segments by user intent
 * Intelligently matches user intent to existing segments based on rules
 * Used by: workflows, campaigns, segments agents
 */
export const searchSegmentsByIntentSkill: AgentSkill = {
  name: 'search_segments_by_intent',
  description: 'Search for existing segments matching user intent. Returns segments with matching rules ranked by relevance. Use this FIRST before listing all segments when user describes what they want to target.',
  parameters: z.object({
    intent: z.string().describe('Natural language description of target users, e.g., "users who spent 1000 EUR" or "customers from Germany"'),
    targetField: z.string().optional().describe('Specific field to match, e.g., "lifetimeValue"'),
    targetOperator: z.string().optional().describe('Specific operator, e.g., "greater_than_or_equal"'),
    targetValue: z.union([z.string(), z.coerce.number()]).optional().describe('Specific value to match, e.g., 1000')
  }),
  type: 'read',
  execute: async (params): Promise<AgentActionResult> => {
    try {
      // Get all active segments with their rules
      const segments = await db
        .select()
        .from(segmentsTable)
        .where(ne(segmentsTable.isActive, false))
        .orderBy(desc(segmentsTable.userCount));

      if (segments.length === 0) {
        return {
          success: true,
          message: `No segments found. You can create one using create_segment.`,
          data: {
            matches: [],
            parsedIntent: parseIntent(params.intent),
            suggestion: 'Create a new segment with the rules matching user intent'
          }
        };
      }

      // Parse the user intent
      const parsedIntent = parseIntent(params.intent);

      // Override with explicit parameters if provided
      if (params.targetField) {
        parsedIntent.fields = [params.targetField];
      }
      if (params.targetOperator) {
        parsedIntent.operator = params.targetOperator;
      }
      if (params.targetValue !== undefined) {
        parsedIntent.value = typeof params.targetValue === 'string'
          ? (isNaN(parseFloat(params.targetValue)) ? params.targetValue : parseFloat(params.targetValue))
          : params.targetValue;
      }

      // Score each segment
      const scoredSegments = segments.map((seg) => ({
        id: seg.id,
        name: seg.name,
        description: seg.description || '',
        userCount: seg.userCount || 0,
        rules: (seg.rules as any[]) || [],
        ruleSummary: generateRuleSummary((seg.rules as any[]) || []),
        score: scoreSegmentMatch(seg, parsedIntent),
        folder: seg.folder || ''
      }));

      // Sort by score descending
      scoredSegments.sort((a, b) => b.score - a.score);

      // Categorize matches
      const exactMatches = scoredSegments.filter(s => s.score >= 80);
      const closeMatches = scoredSegments.filter(s => s.score >= 30 && s.score < 80);
      const otherSegments = scoredSegments.filter(s => s.score < 30).slice(0, 5);

      // Build response
      let message = '';
      if (exactMatches.length > 0) {
        message = `Found ${exactMatches.length} segment(s) that closely match "${params.intent}".`;
      } else if (closeMatches.length > 0) {
        message = `Found ${closeMatches.length} segment(s) that partially match "${params.intent}".`;
      } else {
        message = `No segments match "${params.intent}". Consider creating a new segment.`;
      }

      // Build suggested rules if no exact match
      let suggestedRules: any[] = [];
      if (exactMatches.length === 0 && parsedIntent.fields.length > 0) {
        suggestedRules = [{
          field: parsedIntent.fields[0],
          operator: parsedIntent.operator || 'greater_than_or_equal',
          value: parsedIntent.value || 0
        }];
      }

      return {
        success: true,
        message,
        data: {
          parsedIntent: {
            fields: parsedIntent.fields,
            operator: parsedIntent.operator,
            value: parsedIntent.value,
            fieldLabels: parsedIntent.fields.map(f => getFieldLabel(f)),
            operatorLabel: parsedIntent.operator ? getOperatorLabel(parsedIntent.operator) : null
          },
          exactMatches: exactMatches.map(s => ({
            id: s.id,
            name: s.name,
            userCount: s.userCount,
            ruleSummary: s.ruleSummary,
            matchScore: s.score
          })),
          closeMatches: closeMatches.map(s => ({
            id: s.id,
            name: s.name,
            userCount: s.userCount,
            ruleSummary: s.ruleSummary,
            matchScore: s.score
          })),
          otherSegments: otherSegments.map(s => ({
            id: s.id,
            name: s.name,
            userCount: s.userCount,
            ruleSummary: s.ruleSummary
          })),
          suggestedRules,
          suggestedRuleSummary: suggestedRules.length > 0 ? generateRuleSummary(suggestedRules) : null
        }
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
      const templates = await sendGridService.getTemplates();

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
      const conditions = [];
      if (params.status && params.status !== 'all') {
        conditions.push(eq(workflowsTable.status, params.status));
      }

      const workflows = await db
        .select()
        .from(workflowsTable)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(workflowsTable.updatedAt))
        .limit(params.limit || 20);

      // Get segment names for referenced segments
      const segmentIds = workflows.map((w) => w.segmentId).filter(Boolean) as string[];
      let segmentMap = new Map<string, string>();

      if (segmentIds.length > 0) {
        const segments = await db
          .select({ id: segmentsTable.id, name: segmentsTable.name })
          .from(segmentsTable)
          .where(inArray(segmentsTable.id, segmentIds));
        segmentMap = new Map(segments.map((s) => [s.id, s.name]));
      }

      const formatted = workflows.map((w) => ({
        id: w.id,
        name: w.name,
        description: w.description,
        status: w.status,
        segmentId: w.segmentId,
        segmentName: w.segmentId ? segmentMap.get(w.segmentId) || 'Unknown' : 'Unknown',
        stepsCount: (w.steps as any[])?.length || 0,
        totalRuns: (w.stats as any)?.totalRuns || 0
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
      const conditions = [];
      if (params.status && params.status !== 'all') {
        conditions.push(eq(campaignsTable.status, params.status));
      }

      const campaigns = await db
        .select()
        .from(campaignsTable)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(desc(campaignsTable.updatedAt))
        .limit(params.limit || 20);

      const formatted = campaigns.map((c) => {
        const stats = c.stats as any;
        return {
          id: c.id,
          name: c.name,
          status: c.status,
          segmentId: c.segmentId,
          recipientCount: c.totalEmails || 0,
          delivered: stats?.delivered || 0,
          openRate: stats?.delivered > 0 ? Math.round((stats.unique_opens / stats.delivered) * 100) : 0
        };
      });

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
      const result = await segmentationService.calculateSegment(params.rules);

      return {
        success: true,
        message: `${result.userCount} users match these rules (${result.loyaltyCount} loyalty, ${result.newsletterCount} newsletter)`,
        data: {
          count: result.userCount,
          loyaltyCount: result.loyaltyCount,
          newsletterCount: result.newsletterCount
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
      const fields = segmentationService.getAvailableFields();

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
      // Check for existing segment with same name - USE IT instead of failing
      const [existing] = await db
        .select()
        .from(segmentsTable)
        .where(eq(segmentsTable.name, params.name))
        .limit(1);

      if (existing) {
        return {
          success: true,
          message: `Using existing segment "${params.name}" with ${existing.userCount || 0} users`,
          data: {
            id: existing.id,
            name: params.name,
            userCount: existing.userCount || 0,
            rules: (existing.rules as any[]) || params.rules,
            alreadyExisted: true
          }
        };
      }

      // Preview to get user count
      const preview = await segmentationService.calculateSegment(params.rules);

      // Create the segment
      const [segment] = await db
        .insert(segmentsTable)
        .values({
          name: params.name,
          description: params.description || '',
          folder: params.folder || 'AI',
          rules: params.rules,
          refreshInterval: params.refreshInterval || 'daily',
          userCount: preview.userCount,
          isActive: true,
          lastCalculated: new Date(),
          createdAt: new Date(),
          updatedAt: new Date()
        })
        .returning();

      return {
        success: true,
        message: `Created segment "${params.name}" with ${preview.userCount} users`,
        data: {
          id: segment.id,
          name: params.name,
          userCount: preview.userCount,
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
 * Shared skill: Get agent settings
 * Used by: all agents
 */
export const getAgentSettingsSkill: AgentSkill = {
  name: 'get_agent_settings',
  description: 'Get current agent settings including database mode (production or test)',
  parameters: z.object({}),
  type: 'read',
  execute: async (): Promise<AgentActionResult> => {
    try {
      return {
        success: true,
        message: `Agent is in PRODUCTION mode`,
        data: {
          databaseMode: 'production',
          testCollections: {},
          updatedAt: new Date()
        }
      };
    } catch (error: any) {
      return { success: false, message: error.message };
    }
  }
};

/**
 * Shared skill: Set agent database mode
 * Used by: all agents
 * Note: With Drizzle/PostgreSQL, test mode switching is not supported.
 * All queries use the same tables.
 */
export const setAgentDatabaseModeSkill: AgentSkill = {
  name: 'set_agent_database_mode',
  description: 'Switch between production and test database mode. Note: test mode is not currently supported with PostgreSQL.',
  parameters: z.object({
    mode: z.enum(['production', 'test']).describe('Database mode: "production" for real data, "test" for test collections')
  }),
  type: 'write',
  execute: async (params): Promise<AgentActionResult> => {
    try {
      if (params.mode === 'test') {
        return {
          success: false,
          message: 'Test mode is not supported with the current PostgreSQL database. All queries use production tables.'
        };
      }

      return {
        success: true,
        message: `Agent is in PRODUCTION mode. All queries use production tables.`,
        data: {
          databaseMode: 'production',
          testCollections: {}
        }
      };
    } catch (error: any) {
      return { success: false, message: error.message };
    }
  }
};

/**
 * Shared skill: Get segment analytics
 * Answers questions like "how many segments in HR folder", "segment statistics"
 */
export const getSegmentAnalyticsSkill: AgentSkill = {
  name: 'get_segment_analytics',
  description: 'Get analytics and statistics about segments. Use this to answer questions like "how many segments do I have", "segments in folder X", "which segment has the most users", etc.',
  parameters: z.object({
    folder: z.string().optional().describe('Filter by folder name (case-insensitive partial match)'),
    minUserCount: z.coerce.number().optional().describe('Minimum user count'),
    maxUserCount: z.coerce.number().optional().describe('Maximum user count'),
    sortBy: z.enum(['userCount', 'name', 'createdAt', 'updatedAt']).optional().default('userCount').describe('Sort field'),
    sortOrder: z.enum(['asc', 'desc']).optional().default('desc').describe('Sort order'),
    limit: z.coerce.number().optional().default(10).describe('Limit results')
  }),
  type: 'read',
  execute: async (params): Promise<AgentActionResult> => {
    try {
      // Build conditions for filtered query
      const conditions = [ne(segmentsTable.isActive, false)];

      if (params.folder) {
        conditions.push(ilike(segmentsTable.folder, `%${params.folder}%`));
      }
      if (params.minUserCount !== undefined) {
        conditions.push(gte(segmentsTable.userCount, params.minUserCount));
      }
      if (params.maxUserCount !== undefined) {
        conditions.push(lte(segmentsTable.userCount, params.maxUserCount));
      }

      // Determine sort
      const sortField = params.sortBy || 'userCount';
      const sortDir = params.sortOrder === 'asc' ? asc : desc;

      const sortColumnMap: Record<string, any> = {
        userCount: segmentsTable.userCount,
        name: segmentsTable.name,
        createdAt: segmentsTable.createdAt,
        updatedAt: segmentsTable.updatedAt
      };

      // Get filtered segments
      const segments = await db
        .select()
        .from(segmentsTable)
        .where(and(...conditions))
        .orderBy(sortDir(sortColumnMap[sortField]))
        .limit(params.limit || 10);

      // Get total count for the filter
      const [countResult] = await db
        .select({ total: count() })
        .from(segmentsTable)
        .where(and(...conditions));
      const totalCount = countResult?.total || 0;

      // Get all active segments for overall stats
      const allSegments = await db
        .select({
          id: segmentsTable.id,
          folder: segmentsTable.folder,
          userCount: segmentsTable.userCount
        })
        .from(segmentsTable)
        .where(ne(segmentsTable.isActive, false));

      // Calculate folder distribution
      const folderCounts: Record<string, number> = {};
      let totalUsers = 0;

      for (const seg of allSegments) {
        const folder = seg.folder || 'Uncategorized';
        folderCounts[folder] = (folderCounts[folder] || 0) + 1;
        totalUsers += seg.userCount || 0;
      }

      // Format results
      const formatted = segments.map((s) => ({
        id: s.id,
        name: s.name,
        folder: s.folder || 'Uncategorized',
        userCount: s.userCount || 0,
        rulesCount: (s.rules as any[])?.length || 0,
        lastCalculated: s.lastCalculated
      }));

      // Build message based on query
      let message = '';
      if (params.folder) {
        message = `Found ${totalCount} segment(s) in folder matching "${params.folder}"`;
      } else {
        message = `Total: ${allSegments.length} segments with ${totalUsers.toLocaleString()} total users`;
      }

      return {
        success: true,
        message,
        data: {
          segments: formatted,
          stats: {
            totalSegments: allSegments.length,
            matchingSegments: totalCount,
            totalUsersAcrossSegments: totalUsers,
            folderDistribution: folderCounts,
            avgUsersPerSegment: allSegments.length > 0 ? Math.round(totalUsers / allSegments.length) : 0
          }
        }
      };
    } catch (error: any) {
      return { success: false, message: error.message };
    }
  }
};

/**
 * Shared skill: Get platform-wide statistics
 * Answers questions about overall system health and usage
 */
export const getPlatformStatsSkill: AgentSkill = {
  name: 'get_platform_stats',
  description: 'Get overall platform statistics including user counts, segments, campaigns, and workflows. Use this for questions like "how many users do I have", "platform overview", "system stats".',
  parameters: z.object({}),
  type: 'read',
  execute: async (): Promise<AgentActionResult> => {
    try {
      // Get user counts by type
      const userCountsByType = await db
        .select({
          userType: usersTable.userType,
          total: count()
        })
        .from(usersTable)
        .groupBy(usersTable.userType);

      let loyaltyCount = 0;
      let newsletterCount = 0;
      let totalUserCount = 0;
      for (const row of userCountsByType) {
        totalUserCount += row.total;
        if (row.userType === 'loyalty') loyaltyCount = row.total;
        if (row.userType === 'newsletter') newsletterCount = row.total;
      }

      // Get segment stats
      const [segStats] = await db
        .select({
          total: count(),
          totalUsers: sql<number>`coalesce(sum(${segmentsTable.userCount}), 0)`,
          avgUsers: sql<number>`coalesce(avg(${segmentsTable.userCount}), 0)`
        })
        .from(segmentsTable)
        .where(ne(segmentsTable.isActive, false));

      // Get workflow stats by status
      const workflowStats = await db
        .select({
          status: workflowsTable.status,
          total: count()
        })
        .from(workflowsTable)
        .groupBy(workflowsTable.status);

      // Get campaign stats by status
      const campaignStats = await db
        .select({
          status: campaignsTable.status,
          total: count(),
          totalDelivered: sql<number>`coalesce(sum((${campaignsTable.stats}->>'delivered')::int), 0)`,
          totalOpens: sql<number>`coalesce(sum((${campaignsTable.stats}->>'unique_opens')::int), 0)`
        })
        .from(campaignsTable)
        .groupBy(campaignsTable.status);

      const workflowByStatus: Record<string, number> = {};
      for (const w of workflowStats) {
        workflowByStatus[w.status || 'unknown'] = w.total;
      }

      const campaignByStatus: Record<string, number> = {};
      let totalDelivered = 0;
      let totalOpens = 0;
      for (const c of campaignStats) {
        campaignByStatus[c.status || 'unknown'] = c.total;
        totalDelivered += c.totalDelivered || 0;
        totalOpens += c.totalOpens || 0;
      }

      return {
        success: true,
        message: `Platform has ${totalUserCount.toLocaleString()} users, ${segStats?.total || 0} segments, ${Object.values(workflowByStatus).reduce((a, b) => a + b, 0)} workflows, and ${Object.values(campaignByStatus).reduce((a, b) => a + b, 0)} campaigns`,
        data: {
          users: {
            total: totalUserCount,
            loyalty: loyaltyCount,
            newsletter: newsletterCount
          },
          segments: {
            count: segStats?.total || 0,
            totalUsersInSegments: segStats?.totalUsers || 0,
            avgUsersPerSegment: Math.round(segStats?.avgUsers || 0)
          },
          workflows: {
            total: Object.values(workflowByStatus).reduce((a, b) => a + b, 0),
            byStatus: workflowByStatus
          },
          campaigns: {
            total: Object.values(campaignByStatus).reduce((a, b) => a + b, 0),
            byStatus: campaignByStatus,
            totalDelivered,
            totalOpens,
            overallOpenRate: totalDelivered > 0 ? Math.round((totalOpens / totalDelivered) * 100) : 0
          }
        }
      };
    } catch (error: any) {
      return { success: false, message: error.message };
    }
  }
};

/**
 * Shared skill: Get workflow analytics
 */
export const getWorkflowAnalyticsSkill: AgentSkill = {
  name: 'get_workflow_analytics',
  description: 'Get analytics about workflows including status distribution, performance stats. Use for questions like "how many active workflows", "workflow performance".',
  parameters: z.object({
    status: z.enum(['draft', 'active', 'paused', 'archived', 'all']).optional().default('all')
  }),
  type: 'read',
  execute: async (params): Promise<AgentActionResult> => {
    try {
      const conditions = [];
      if (params.status && params.status !== 'all') {
        conditions.push(eq(workflowsTable.status, params.status));
      }

      const workflows = await db
        .select()
        .from(workflowsTable)
        .where(conditions.length > 0 ? and(...conditions) : undefined);

      // Aggregate stats
      const byStatus: Record<string, number> = {};
      let totalRuns = 0;
      let totalSteps = 0;

      for (const w of workflows) {
        const status = w.status || 'unknown';
        byStatus[status] = (byStatus[status] || 0) + 1;
        totalRuns += (w.stats as any)?.totalRuns || 0;
        totalSteps += (w.steps as any[])?.length || 0;
      }

      return {
        success: true,
        message: `Found ${workflows.length} workflow(s)${params.status !== 'all' ? ` with status "${params.status}"` : ''}`,
        data: {
          count: workflows.length,
          byStatus,
          totalRuns,
          totalSteps,
          avgStepsPerWorkflow: workflows.length > 0 ? Math.round(totalSteps / workflows.length) : 0
        }
      };
    } catch (error: any) {
      return { success: false, message: error.message };
    }
  }
};

/**
 * Shared skill: Get campaign analytics
 */
export const getCampaignAnalyticsSkill: AgentSkill = {
  name: 'get_campaign_analytics',
  description: 'Get analytics about campaigns including delivery rates, open rates, status distribution. Use for questions like "campaign performance", "how many emails sent".',
  parameters: z.object({
    status: z.enum(['draft', 'scheduled', 'queued', 'sending', 'paused', 'completed', 'failed', 'all']).optional().default('all'),
    days: z.coerce.number().optional().describe('Limit to campaigns from last N days')
  }),
  type: 'read',
  execute: async (params): Promise<AgentActionResult> => {
    try {
      const conditions = [];
      if (params.status && params.status !== 'all') {
        conditions.push(eq(campaignsTable.status, params.status));
      }
      if (params.days) {
        const since = new Date();
        since.setDate(since.getDate() - params.days);
        conditions.push(gte(campaignsTable.createdAt, since));
      }

      const campaigns = await db
        .select()
        .from(campaignsTable)
        .where(conditions.length > 0 ? and(...conditions) : undefined);

      // Aggregate stats
      const byStatus: Record<string, number> = {};
      let totalDelivered = 0;
      let totalOpens = 0;
      let totalClicks = 0;
      let totalRecipients = 0;

      for (const c of campaigns) {
        const status = c.status || 'unknown';
        const stats = c.stats as any;
        byStatus[status] = (byStatus[status] || 0) + 1;
        totalDelivered += stats?.delivered || 0;
        totalOpens += stats?.unique_opens || 0;
        totalClicks += stats?.clicks || 0;
        totalRecipients += c.totalEmails || 0;
      }

      return {
        success: true,
        message: `Found ${campaigns.length} campaign(s)${params.status !== 'all' ? ` with status "${params.status}"` : ''}${params.days ? ` from last ${params.days} days` : ''}`,
        data: {
          count: campaigns.length,
          byStatus,
          totalRecipients,
          totalDelivered,
          totalOpens,
          totalClicks,
          deliveryRate: totalRecipients > 0 ? Math.round((totalDelivered / totalRecipients) * 100) : 0,
          openRate: totalDelivered > 0 ? Math.round((totalOpens / totalDelivered) * 100) : 0,
          clickRate: totalOpens > 0 ? Math.round((totalClicks / totalOpens) * 100) : 0
        }
      };
    } catch (error: any) {
      return { success: false, message: error.message };
    }
  }
};

/**
 * Shared skill: Get order analytics
 * Answers questions about orders, revenue, sales trends
 */
export const getOrderAnalyticsSkill: AgentSkill = {
  name: 'get_order_analytics',
  description: 'Get analytics about orders including total orders, revenue, by country, by status, and trends. Use for questions like "how many orders", "total revenue", "orders by country", "sales today".',
  parameters: z.object({
    days: z.coerce.number().optional().describe('Limit to orders from last N days (use 1 for today)'),
    timeframe: z.enum(['today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'last_7_days', 'last_30_days', 'all_time']).optional().describe('Human-readable timeframe: today, yesterday, this_week, last_week, this_month, last_month, last_7_days, last_30_days, all_time. Use this OR days, not both.'),
    country: z.string().optional().describe('Filter by country'),
    status: z.enum(['received', 'matched', 'unmatched', 'all']).optional().default('all'),
    orderType: z.enum(['order', 'return', 'all']).optional().default('all')
  }),
  type: 'read',
  execute: async (params): Promise<AgentActionResult> => {
    try {
      // Build conditions
      const conditions = [];

      // Convert timeframe to date range
      // Use UTC for consistent date boundaries regardless of server timezone
      let timeframeLabel = '';

      if (params.timeframe && !params.days) {
        const now = new Date();
        let startDate: Date | null = null;
        let endDate: Date | null = null;

        // Helper to create UTC midnight for a given date
        const utcMidnight = (year: number, month: number, day: number) => {
          return new Date(Date.UTC(year, month, day, 0, 0, 0, 0));
        };

        // Get current date in UTC
        const utcYear = now.getUTCFullYear();
        const utcMonth = now.getUTCMonth();
        const utcDay = now.getUTCDate();
        const utcDayOfWeek = now.getUTCDay();

        switch (params.timeframe) {
          case 'today':
            startDate = utcMidnight(utcYear, utcMonth, utcDay);
            endDate = utcMidnight(utcYear, utcMonth, utcDay + 1);
            timeframeLabel = 'today';
            break;
          case 'yesterday':
            startDate = utcMidnight(utcYear, utcMonth, utcDay - 1);
            endDate = utcMidnight(utcYear, utcMonth, utcDay);
            timeframeLabel = 'yesterday';
            break;
          case 'this_week':
            const mondayOffset = utcDayOfWeek === 0 ? 6 : utcDayOfWeek - 1;
            startDate = utcMidnight(utcYear, utcMonth, utcDay - mondayOffset);
            endDate = utcMidnight(utcYear, utcMonth, utcDay + 1);
            timeframeLabel = 'this week';
            break;
          case 'last_week':
            const mondayOffsetLW = utcDayOfWeek === 0 ? 6 : utcDayOfWeek - 1;
            const thisWeekMonday = utcMidnight(utcYear, utcMonth, utcDay - mondayOffsetLW);
            startDate = new Date(thisWeekMonday.getTime() - 7 * 24 * 60 * 60 * 1000);
            endDate = thisWeekMonday;
            timeframeLabel = 'last week';
            break;
          case 'this_month':
            startDate = utcMidnight(utcYear, utcMonth, 1);
            endDate = utcMidnight(utcYear, utcMonth, utcDay + 1);
            timeframeLabel = 'this month';
            break;
          case 'last_month':
            startDate = utcMidnight(utcYear, utcMonth - 1, 1);
            endDate = utcMidnight(utcYear, utcMonth, 1);
            timeframeLabel = 'last month';
            break;
          case 'last_7_days':
            startDate = utcMidnight(utcYear, utcMonth, utcDay - 6);
            endDate = utcMidnight(utcYear, utcMonth, utcDay + 1);
            timeframeLabel = 'last 7 days';
            break;
          case 'last_30_days':
            startDate = utcMidnight(utcYear, utcMonth, utcDay - 29);
            endDate = utcMidnight(utcYear, utcMonth, utcDay + 1);
            timeframeLabel = 'last 30 days';
            break;
          case 'all_time':
            timeframeLabel = 'all time';
            break;
        }

        if (startDate) {
          conditions.push(gte(ordersTable.dateTime, startDate));
        }
        if (endDate) {
          conditions.push(lt(ordersTable.dateTime, endDate));
        }
      }

      // Handle explicit days parameter (only if no timeframe was set)
      if (params.days && !params.timeframe) {
        const now = new Date();
        const utcYear = now.getUTCFullYear();
        const utcMonth = now.getUTCMonth();
        const utcDay = now.getUTCDate();
        const startDate = new Date(Date.UTC(utcYear, utcMonth, utcDay - params.days + 1, 0, 0, 0, 0));
        const endDate = new Date(Date.UTC(utcYear, utcMonth, utcDay + 1, 0, 0, 0, 0));
        conditions.push(gte(ordersTable.dateTime, startDate));
        conditions.push(lt(ordersTable.dateTime, endDate));
        timeframeLabel = `last ${params.days} day${params.days === 1 ? '' : 's'}`;
      }
      if (params.country) {
        conditions.push(eq(ordersTable.country, normalizeCountryForQuery(params.country)));
      }
      if (params.status && params.status !== 'all') {
        conditions.push(eq(ordersTable.status, params.status));
      }
      if (params.orderType && params.orderType !== 'all') {
        conditions.push(eq(ordersTable.orderType, params.orderType));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      // Aggregate overall stats
      const [orderStats] = await db
        .select({
          totalOrders: count(),
          totalRevenue: sql<number>`coalesce(sum(${ordersTable.totalPrice}), 0)`,
          avgOrderValue: sql<number>`coalesce(avg(${ordersTable.totalPrice}), 0)`
        })
        .from(ordersTable)
        .where(whereClause);

      // By country (top 10)
      const byCountry = await db
        .select({
          country: ordersTable.country,
          orderCount: count(),
          revenue: sql<number>`coalesce(sum(${ordersTable.totalPrice}), 0)`
        })
        .from(ordersTable)
        .where(whereClause)
        .groupBy(ordersTable.country)
        .orderBy(desc(sql`sum(${ordersTable.totalPrice})`))
        .limit(10);

      // By status
      const byStatus = await db
        .select({
          status: ordersTable.status,
          orderCount: count()
        })
        .from(ordersTable)
        .where(whereClause)
        .groupBy(ordersTable.status);

      // By order type (orders vs returns)
      const byType = await db
        .select({
          orderType: ordersTable.orderType,
          orderCount: count(),
          total: sql<number>`coalesce(sum(${ordersTable.totalPrice}), 0)`
        })
        .from(ordersTable)
        .where(whereClause)
        .groupBy(ordersTable.orderType);

      // Daily trend (last 7 days)
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      const trendConditions = [...conditions, gte(ordersTable.dateTime, sevenDaysAgo)];

      const dailyTrend = await db
        .select({
          date: sql<string>`to_char(${ordersTable.dateTime}, 'YYYY-MM-DD')`,
          orders: count(),
          revenue: sql<number>`coalesce(sum(${ordersTable.totalPrice}), 0)`
        })
        .from(ordersTable)
        .where(and(...trendConditions))
        .groupBy(sql`to_char(${ordersTable.dateTime}, 'YYYY-MM-DD')`)
        .orderBy(asc(sql`to_char(${ordersTable.dateTime}, 'YYYY-MM-DD')`));

      const statusMap: Record<string, number> = {};
      for (const s of byStatus) {
        statusMap[s.status || 'unknown'] = s.orderCount;
      }

      const typeMap: Record<string, { count: number; total: number }> = {};
      for (const t of byType) {
        typeMap[t.orderType || 'unknown'] = { count: t.orderCount, total: t.total };
      }

      const timeframeSuffix = timeframeLabel ? ` (${timeframeLabel})` : '';
      const countryLabel = params.country ? ` in ${params.country}` : '';

      return {
        success: true,
        message: `${(orderStats?.totalOrders || 0).toLocaleString()} orders with \u20AC${(orderStats?.totalRevenue || 0).toLocaleString()} revenue${timeframeSuffix}${countryLabel}`,
        data: {
          totalOrders: orderStats?.totalOrders || 0,
          totalRevenue: Math.round((orderStats?.totalRevenue || 0) * 100) / 100,
          totalItems: 0,
          avgOrderValue: Math.round((orderStats?.avgOrderValue || 0) * 100) / 100,
          totalDiscount: 0,
          byCountry: byCountry.map(c => ({
            country: c.country,
            orders: c.orderCount,
            revenue: Math.round(c.revenue * 100) / 100
          })),
          byStatus: statusMap,
          byType: typeMap,
          dailyTrend: dailyTrend.map(d => ({
            date: d.date,
            orders: d.orders,
            revenue: Math.round(d.revenue * 100) / 100
          }))
        }
      };
    } catch (error: any) {
      return { success: false, message: error.message };
    }
  }
};

/**
 * Shared skill: Get cart/basket analytics
 * Answers questions about shopping carts, abandoned carts, conversion
 */
export const getCartAnalyticsSkill: AgentSkill = {
  name: 'get_cart_analytics',
  description: 'Get analytics about shopping carts/baskets including abandoned carts, conversion rates, cart values. Use for questions like "abandoned carts", "cart conversion", "how many baskets", "cart value".',
  parameters: z.object({
    status: z.enum(['active', 'converted', 'abandoned', 'all']).optional().default('all'),
    days: z.coerce.number().optional().describe('Limit to carts from last N days'),
    country: z.string().optional().describe('Filter by country')
  }),
  type: 'read',
  execute: async (params): Promise<AgentActionResult> => {
    try {
      // Build conditions for main query
      const conditions = [];
      if (params.days) {
        const since = new Date();
        since.setDate(since.getDate() - params.days);
        conditions.push(gte(cartsTable.createdAt, since));
      }
      if (params.country) {
        conditions.push(eq(cartsTable.country, normalizeCountryForQuery(params.country)));
      }
      if (params.status && params.status !== 'all') {
        conditions.push(eq(cartsTable.status, params.status));
      }

      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      // Aggregate stats
      const [cartStats] = await db
        .select({
          totalCarts: count(),
          totalValue: sql<number>`coalesce(sum(${cartsTable.cartTotal}), 0)`,
          avgCartValue: sql<number>`coalesce(avg(${cartsTable.cartTotal}), 0)`
        })
        .from(cartsTable)
        .where(whereClause);

      // By status (use broader time filter, ignore status filter for this)
      const statusConditions = [];
      if (params.days) {
        const since = new Date();
        since.setDate(since.getDate() - params.days);
        statusConditions.push(gte(cartsTable.createdAt, since));
      }

      const byStatus = await db
        .select({
          status: cartsTable.status,
          statusCount: count(),
          value: sql<number>`coalesce(sum(${cartsTable.cartTotal}), 0)`
        })
        .from(cartsTable)
        .where(statusConditions.length > 0 ? and(...statusConditions) : undefined)
        .groupBy(cartsTable.status);

      // By country (top 10)
      const byCountry = await db
        .select({
          country: cartsTable.country,
          cartCount: count(),
          value: sql<number>`coalesce(sum(${cartsTable.cartTotal}), 0)`
        })
        .from(cartsTable)
        .where(whereClause)
        .groupBy(cartsTable.country)
        .orderBy(desc(sql`sum(${cartsTable.cartTotal})`))
        .limit(10);

      // Calculate conversion rate
      const statusMap: Record<string, { count: number; value: number }> = {};
      let totalCarts = 0;
      let convertedCarts = 0;
      let abandonedCarts = 0;
      let abandonedValue = 0;

      for (const s of byStatus) {
        statusMap[s.status || 'unknown'] = { count: s.statusCount, value: Math.round(s.value * 100) / 100 };
        totalCarts += s.statusCount;
        if (s.status === 'converted') convertedCarts = s.statusCount;
        if (s.status === 'abandoned') {
          abandonedCarts = s.statusCount;
          abandonedValue = s.value;
        }
      }

      const conversionRate = totalCarts > 0 ? Math.round((convertedCarts / totalCarts) * 100) : 0;
      const abandonmentRate = totalCarts > 0 ? Math.round((abandonedCarts / totalCarts) * 100) : 0;

      const timeframeLabel = params.days ? ` (last ${params.days} days)` : '';
      const statusLabel = params.status !== 'all' ? ` with status "${params.status}"` : '';

      return {
        success: true,
        message: `${(cartStats?.totalCarts || 0).toLocaleString()} carts${statusLabel}${timeframeLabel}. ${abandonedCarts} abandoned (\u20AC${Math.round(abandonedValue).toLocaleString()} potential revenue). ${conversionRate}% conversion rate.`,
        data: {
          totalCarts: cartStats?.totalCarts || 0,
          totalValue: Math.round((cartStats?.totalValue || 0) * 100) / 100,
          avgCartValue: Math.round((cartStats?.avgCartValue || 0) * 100) / 100,
          totalItems: 0,
          byStatus: statusMap,
          byCountry: byCountry.map(c => ({
            country: c.country || 'Unknown',
            carts: c.cartCount,
            value: Math.round(c.value * 100) / 100
          })),
          metrics: {
            conversionRate,
            abandonmentRate,
            abandonedCarts,
            abandonedValue: Math.round(abandonedValue * 100) / 100,
            convertedCarts
          }
        }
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
  searchSegmentsByIntent: searchSegmentsByIntentSkill,
  listTemplates: listTemplatesSkill,
  listWorkflows: listWorkflowsSkill,
  listCampaigns: listCampaignsSkill,
  getUserFields: getUserFieldsSkill,
  previewSegmentRules: previewSegmentRulesSkill,
  getSegmentFields: getSegmentFieldsSkill,
  createSegment: createSegmentSkill,
  getAgentSettings: getAgentSettingsSkill,
  setAgentDatabaseMode: setAgentDatabaseModeSkill,
  getSegmentAnalytics: getSegmentAnalyticsSkill,
  getPlatformStats: getPlatformStatsSkill,
  getWorkflowAnalytics: getWorkflowAnalyticsSkill,
  getCampaignAnalytics: getCampaignAnalyticsSkill,
  getOrderAnalytics: getOrderAnalyticsSkill,
  getCartAnalytics: getCartAnalyticsSkill
};
