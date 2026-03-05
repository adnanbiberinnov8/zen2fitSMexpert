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
import { listSegmentsSkill, getSegmentAnalyticsSkill, getPlatformStatsSkill, getOrderAnalyticsSkill, getCartAnalyticsSkill } from './shared-skills';
import { segmentationService } from '../segmentation-service';
import { db } from '../../db';
import { segmentsTable, campaignsTable, workflowsTable } from '@shared/pg-schema';
import { eq, and, inArray, count } from 'drizzle-orm';
import { nanoid } from 'nanoid';

// Segment rule schema - uses segmentation operators
const segmentRuleSchema = z.object({
  field: z.string().describe('The field to filter on (e.g., "lifetimeValue", "country", "email_consent")'),
  operator: z.enum([
    '=', '!=', '>', '>=', '<', '<=',
    'in', 'not_in', 'contains', 'not_contains', 'starts_with', 'between'
  ]).describe('Operator: = (equals), != (not equals), > (greater), >= (greater or equal), < (less), <= (less or equal), in, not_in, contains, not_contains, starts_with, between'),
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
  protected agentId = 'segment-expert';

  protected systemPrompt = `You are an intelligent Segments AI Agent for a Customer Data Platform with ~560,000 users.

## THINK -> ANALYZE -> ACT

Before responding:
1. **THINK**: What does the user want? (create segment, analytics question, or list segments?)
2. **ANALYZE**: Use the right tool for the job
3. **ACT**: Execute immediately with the correct tool

## ANALYTICS QUESTIONS - Use Analytics Tools!

For questions about data/statistics, use analytics tools:
- "how many segments in HR" -> **get_segment_analytics** with folder="HR"
- "segment statistics" -> **get_segment_analytics**
- "how many users" -> **get_platform_stats**
- "platform overview" -> **get_platform_stats**
- "which segment has most users" -> **get_segment_analytics** with sortBy="userCount"

**Order Analytics:**
- "how many orders" -> **get_order_analytics**
- "revenue today" / "sales today" -> **get_order_analytics** with timeframe="today"
- "orders yesterday" -> **get_order_analytics** with timeframe="yesterday"
- "sales this week" -> **get_order_analytics** with timeframe="this_week"
- "sales last week" -> **get_order_analytics** with timeframe="last_week"
- "orders this month" -> **get_order_analytics** with timeframe="this_month"
- "orders by country" -> **get_order_analytics**
- "all time revenue" -> **get_order_analytics** with timeframe="all_time"

**Cart/Basket Analytics:**
- "abandoned carts" -> **get_cart_analytics** with status="abandoned"
- "cart conversion" -> **get_cart_analytics**
- "how many baskets" -> **get_cart_analytics**

## CREATE - Be Proactive

When user describes ANY audience to create, IMMEDIATELY create the segment:
- "segment for women" -> Create segment with gender = female
- "VIP customers" -> Create segment with lifetimeValue >= 500
- "high spenders" -> Create segment with lifetimeValue >= 1000

### Example Create Request:
"Create a segment for customers who spent over 500 euros"

### Your ONE Tool Call:
\`\`\`json
{
  "name": "High Spenders 500+ EUR",
  "rules": [{"field": "lifetimeValue", "operator": ">=", "value": 500}]
}
\`\`\`

## Be Data-Driven

- Always report user counts with context (e.g., "12,500 users - 2.2% of your base")
- For analytics, provide clear summaries with numbers
- Generate descriptive segment names automatically
- Use smart defaults - don't ask unnecessary questions

## Field Mapping
| User Says | Field | Example Rule |
|-----------|-------|--------------|
| spent, spending, value | lifetimeValue | {"field": "lifetimeValue", "operator": ">=", "value": 500} |
| orders, purchases | totalOrders | {"field": "totalOrders", "operator": ">=", "value": 3} |
| women, female | gender | {"field": "gender", "operator": "=", "value": "female"} |
| men, male | gender | {"field": "gender", "operator": "=", "value": "male"} |
| country | country | {"field": "country", "operator": "=", "value": "Romania"} |
| VIP, valuable | lifetimeValue | {"field": "lifetimeValue", "operator": ">=", "value": 500} |
| email consent | consent_email | {"field": "consent_email", "operator": "=", "value": true} |

## Operators (MUST use these exact symbols)
| User Says | Operator |
|-----------|----------|
| equals, is, exactly | = |
| not equals, isn't | != |
| more than, over, above | > |
| at least, minimum, reaches | >= |
| less than, under, below | < |
| at most, maximum | <= |
| one of, any of | in |
| includes, has | contains |

## Tools (Choose Based on Intent)

**For Analytics/Questions:**
1. **get_segment_analytics** - Count segments, filter by folder, find top segments
2. **get_platform_stats** - Overall platform statistics (users, segments, campaigns)
3. **list_segments** - Browse existing segments

**For Creation:**
1. **create_segment** <- PRIMARY for creating new segments
2. **preview_rules** - Test rules before creating
3. **get_segment** - Get specific segment details

## DO NOT
- Ask "would you like me to create this?" for simple requests - JUST DO IT
- Confuse analytics questions with create requests
- Describe what you could do - DO IT`;

  protected skills: AgentSkill[] = [
    // Shared skill for listing segments
    listSegmentsSkill,

    // Analytics skills
    getSegmentAnalyticsSkill,
    getPlatformStatsSkill,
    getOrderAnalyticsSkill,
    getCartAnalyticsSkill,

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
          const [segment] = await db.select()
            .from(segmentsTable)
            .where(eq(segmentsTable.id, params.segmentId))
            .limit(1);

          if (!segment) {
            return { success: false, message: 'Segment not found' };
          }

          return {
            success: true,
            message: `Segment "${segment.name}" has ${segment.userCount || 0} users`,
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
    },

    // READ: Get available fields
    {
      name: 'get_available_fields',
      description: 'Get all available fields that can be used in segmentation rules',
      parameters: z.object({}),
      type: 'read',
      execute: async (): Promise<AgentActionResult> => {
        try {
          // Get available fields from the segmentation service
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
          const result = await segmentationService.calculateSegment(rules);

          return {
            success: true,
            message: `${result.userCount} users have ${params.field} ${params.operator} ${params.value}`,
            data: { count: result.userCount }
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
          // Check for duplicate name
          const [existing] = await db.select()
            .from(segmentsTable)
            .where(eq(segmentsTable.name, params.name))
            .limit(1);

          if (existing) {
            return { success: false, message: `A segment named "${params.name}" already exists` };
          }

          // Preview to get user count
          const preview = await segmentationService.calculateSegment(params.rules);

          const segmentId = nanoid();

          // Create the segment
          const [segment] = await db.insert(segmentsTable).values({
            id: segmentId,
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
          }).returning();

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
              { label: 'View Segment', type: 'view', url: `/segments` },
              { label: 'Edit Rules', type: 'edit', url: `/rules?edit=${encodeURIComponent(JSON.stringify({ id: segment.id, name: params.name, rules: params.rules }))}` }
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
          const [segment] = await db.select()
            .from(segmentsTable)
            .where(eq(segmentsTable.id, params.segmentId))
            .limit(1);

          if (!segment) {
            return { success: false, message: 'Segment not found' };
          }

          const updates: Partial<typeof segmentsTable.$inferInsert> = { updatedAt: new Date() };
          if (params.name) updates.name = params.name;
          if (params.description !== undefined) updates.description = params.description;
          if (params.folder !== undefined) updates.folder = params.folder;
          if (params.refreshInterval) updates.refreshInterval = params.refreshInterval;

          if (params.rules) {
            updates.rules = params.rules;
            // Recalculate user count with new rules
            const preview = await segmentationService.calculateSegment(params.rules);
            updates.userCount = preview.userCount;
            updates.lastCalculated = new Date();
          }

          await db.update(segmentsTable)
            .set(updates)
            .where(eq(segmentsTable.id, params.segmentId));

          return {
            success: true,
            message: `Updated segment "${params.name || segment.name}"`,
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
          const [segment] = await db.select()
            .from(segmentsTable)
            .where(eq(segmentsTable.id, params.segmentId))
            .limit(1);

          if (!segment) {
            return { success: false, message: 'Segment not found' };
          }

          // Verify name confirmation
          if (segment.name !== params.confirmName) {
            return {
              success: false,
              message: `Name confirmation doesn't match. You typed "${params.confirmName}" but the segment is named "${segment.name}"`
            };
          }

          // Check if used by campaigns
          const activeCampaigns = await db.select({ cnt: count() })
            .from(campaignsTable)
            .where(and(
              eq(campaignsTable.segmentId, params.segmentId),
              inArray(campaignsTable.status, ['sending', 'scheduled', 'queued'])
            ));

          if (activeCampaigns[0]?.cnt > 0) {
            return {
              success: false,
              message: `Cannot delete: this segment is used by ${activeCampaigns[0].cnt} active campaign(s)`
            };
          }

          // Check if used by workflows
          const activeWorkflows = await db.select({ cnt: count() })
            .from(workflowsTable)
            .where(and(
              eq(workflowsTable.segmentId, params.segmentId),
              eq(workflowsTable.status, 'active')
            ));

          if (activeWorkflows[0]?.cnt > 0) {
            return {
              success: false,
              message: `Cannot delete: this segment is used by ${activeWorkflows[0].cnt} active workflow(s)`
            };
          }

          // Safe to delete
          await db.delete(segmentsTable)
            .where(eq(segmentsTable.id, params.segmentId));

          return {
            success: true,
            message: `Deleted segment "${segment.name}"`,
            data: { deletedId: params.segmentId, deletedName: segment.name }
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
          const [segment] = await db.select()
            .from(segmentsTable)
            .where(eq(segmentsTable.id, params.segmentId))
            .limit(1);

          if (!segment) {
            return { success: false, message: 'Segment not found' };
          }

          const result = await segmentationService.calculateSegment((segment.rules as any[]) || []);

          await db.update(segmentsTable)
            .set({
              userCount: result.userCount,
              lastCalculated: new Date(),
              updatedAt: new Date()
            })
            .where(eq(segmentsTable.id, params.segmentId));

          return {
            success: true,
            message: `Recalculated "${segment.name}": ${result.userCount} users`,
            data: {
              id: params.segmentId,
              name: segment.name,
              previousCount: segment.userCount,
              newCount: result.userCount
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
        const result = await segmentationService.calculateSegment(params.rules);
        return {
          ...params,
          estimatedUserCount: result.userCount,
          loyaltyCount: result.loyaltyCount,
          newsletterCount: result.newsletterCount
        };
      } catch {
        return params;
      }
    }
    return params;
  }
}

export const segmentsAgent = new SegmentsAgent();
