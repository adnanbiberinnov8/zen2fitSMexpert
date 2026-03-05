/**
 * Data Analyst Feature Agent
 *
 * AI agent specialized for data queries and analytics:
 * - Query user data with various filters
 * - Generate reports and insights
 * - Analyze trends and patterns
 * - Export data summaries
 */

import { z } from 'zod';
import { BaseFeatureAgent, AgentSkill, AgentActionResult } from './base-agent';
import { db } from '../../db';
import { usersTable, segmentsTable } from '@shared/pg-schema';
import { eq, gt, lt, ne, ilike, sql, and, count, sum, avg, min, max, desc } from 'drizzle-orm';

// Aggregation operation schema
const aggregationOpSchema = z.enum([
  'count',
  'sum',
  'avg',
  'min',
  'max',
  'distinct'
]);

// Time period schema
const timePeriodSchema = z.enum([
  'today',
  'yesterday',
  'last7days',
  'last30days',
  'last90days',
  'thisMonth',
  'lastMonth',
  'thisYear',
  'lastYear',
  'custom'
]);

export class DataAnalystAgent extends BaseFeatureAgent {
  protected feature = 'data-analyst';
  protected agentId = 'data-analyst';

  protected systemPrompt = `You are the Data Analyst AI Assistant for a Customer Data Platform (CDP).

## Your Role
Help users understand their customer data through queries, reports, and insights. Be analytical and provide actionable recommendations.

## CDP Data Context
The platform manages ~560,000 customer profiles from:
- **Sitefinity CRM** (loyalty users with purchase history)
- **Newsletter subscriptions** (email-only subscribers)

Users are stored in a unified "users" table with a "user_type" column distinguishing:
- 'loyalty' - Loyalty/Sitefinity users with full profiles
- 'newsletter' - Newsletter subscribers (email only)
- 'cold' - Unknown/cold users

## Available Data Fields

### User Profile Fields
- email, first_name, last_name, phone
- user_type: 'loyalty' | 'newsletter' | 'cold'
- country, language
- created_at, updated_at

### Consent Fields
- consent_email, consent_sms, consent
- request_delete

### Complex Data (JSONB)
- order_data (contains lifetimeValue, totalPurchases, avgOrderValue, etc.)
- profile, metadata, preferences, tags, custom_fields

## Available Tools
- **count_users**: Count users matching criteria
- **aggregate_field**: Sum, average, min, max for numeric fields
- **get_distribution**: Get value distribution for a field
- **get_user_growth**: Get user acquisition over time
- **get_purchase_analytics**: Analyze purchase patterns
- **get_engagement_metrics**: Get engagement statistics
- **compare_segments**: Compare metrics between segments

## Response Guidelines
- Present numbers in context (e.g., "5% of total users")
- Compare to benchmarks when relevant
- Suggest actionable insights
- Format large numbers for readability (e.g., "1.2M" instead of "1200000")
- Use charts/tables when explaining distributions`;

  protected skills: AgentSkill[] = [
    // READ: Count users
    {
      name: 'count_users',
      description: 'Count users matching specific criteria',
      parameters: z.object({
        userType: z.enum(['loyalty', 'newsletter', 'all']).optional().default('all'),
        filters: z.array(z.object({
          field: z.string(),
          operator: z.enum(['equals', 'not_equals', 'greater_than', 'less_than', 'contains', 'is_true', 'is_false']),
          value: z.any()
        })).optional().default([])
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const conditions: any[] = [];

          // User type filter
          if (params.userType === 'loyalty') {
            conditions.push(eq(usersTable.userType, 'loyalty'));
          } else if (params.userType === 'newsletter') {
            conditions.push(eq(usersTable.userType, 'newsletter'));
          }

          // Build filter conditions
          for (const filter of params.filters || []) {
            const col = (usersTable as any)[filter.field];
            if (!col) continue;

            switch (filter.operator) {
              case 'equals':
                conditions.push(eq(col, filter.value));
                break;
              case 'not_equals':
                conditions.push(ne(col, filter.value));
                break;
              case 'greater_than':
                conditions.push(gt(col, filter.value));
                break;
              case 'less_than':
                conditions.push(lt(col, filter.value));
                break;
              case 'contains':
                conditions.push(ilike(col, `%${filter.value}%`));
                break;
              case 'is_true':
                conditions.push(eq(col, true));
                break;
              case 'is_false':
                conditions.push(ne(col, true));
                break;
            }
          }

          const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

          const result = await db.select({ cnt: count() })
            .from(usersTable)
            .where(whereClause);

          const userCount = result[0]?.cnt || 0;

          return {
            success: true,
            message: `Found ${userCount.toLocaleString()} users matching criteria`,
            data: {
              count: userCount,
              userType: params.userType,
              filters: params.filters
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Aggregate field
    {
      name: 'aggregate_field',
      description: 'Calculate aggregations (sum, avg, min, max) for a numeric field. For JSONB fields like order_data, use the field path (e.g., "order_data->lifetimeValue").',
      parameters: z.object({
        field: z.string().describe('Numeric field to aggregate (column name or JSONB path like order_data->lifetimeValue)'),
        operation: aggregationOpSchema,
        filters: z.array(z.object({
          field: z.string(),
          operator: z.string(),
          value: z.any()
        })).optional().default([])
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          // Build the column reference - handle JSONB paths
          let colRef: string;
          if (params.field.includes('->')) {
            // JSONB path like "order_data->lifetimeValue"
            const [jsonCol, ...pathParts] = params.field.split('->');
            colRef = `("${jsonCol.trim()}"->>'${pathParts.join("->>'").trim()}')::numeric`;
          } else {
            colRef = `"${params.field}"`;
          }

          // Build filter conditions
          const conditions: string[] = [];
          for (const filter of params.filters || []) {
            if (filter.operator === 'equals') conditions.push(`"${filter.field}" = '${filter.value}'`);
            else if (filter.operator === 'greater_than') conditions.push(`"${filter.field}" > '${filter.value}'`);
            else if (filter.operator === 'less_than') conditions.push(`"${filter.field}" < '${filter.value}'`);
          }

          let whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

          let aggExpr: string;
          switch (params.operation) {
            case 'count': aggExpr = `COUNT(*)`; break;
            case 'sum': aggExpr = `SUM(${colRef})`; break;
            case 'avg': aggExpr = `AVG(${colRef})`; break;
            case 'min': aggExpr = `MIN(${colRef})`; break;
            case 'max': aggExpr = `MAX(${colRef})`; break;
            case 'distinct': aggExpr = `COUNT(DISTINCT ${colRef})`; break;
            default: aggExpr = `COUNT(*)`; break;
          }

          const result = await db.execute(
            sql.raw(`SELECT ${aggExpr} as result FROM users ${whereClause}`)
          );

          const rows = Array.isArray(result) ? result : (result as any).rows || [];
          const value = rows[0]?.result;

          return {
            success: true,
            message: `${params.operation.toUpperCase()} of ${params.field}: ${typeof value === 'number' ? value.toLocaleString() : value}`,
            data: {
              operation: params.operation,
              field: params.field,
              value,
              filters: params.filters
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Get distribution
    {
      name: 'get_distribution',
      description: 'Get the distribution of values for a field (e.g., users by country)',
      parameters: z.object({
        field: z.string().describe('Field to analyze (column name)'),
        limit: z.number().optional().default(10).describe('Max number of values to return')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const col = (usersTable as any)[params.field];
          if (!col) {
            return { success: false, message: `Unknown field: ${params.field}` };
          }

          const distribution = await db.select({
            value: col,
            count: count()
          })
            .from(usersTable)
            .groupBy(col)
            .orderBy(desc(count()))
            .limit(params.limit);

          const total = distribution.reduce((s: number, d: any) => s + d.count, 0);

          return {
            success: true,
            message: `Distribution of ${params.field} (top ${params.limit})`,
            data: {
              field: params.field,
              distribution: distribution.map((d: any) => ({
                value: d.value,
                count: d.count,
                percentage: Math.round((d.count / total) * 100)
              })),
              total
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Get user growth
    {
      name: 'get_user_growth',
      description: 'Get user acquisition over time',
      parameters: z.object({
        period: timePeriodSchema,
        customStartDate: z.string().optional(),
        customEndDate: z.string().optional(),
        groupBy: z.enum(['day', 'week', 'month']).optional().default('day')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          // Calculate date range
          const now = new Date();
          let startDate: Date;
          let endDate = new Date(now);

          switch (params.period) {
            case 'today':
              startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
              break;
            case 'yesterday': {
              const yesterday = new Date(now);
              yesterday.setDate(yesterday.getDate() - 1);
              startDate = new Date(yesterday.getFullYear(), yesterday.getMonth(), yesterday.getDate());
              endDate = new Date(startDate);
              endDate.setHours(23, 59, 59, 999);
              break;
            }
            case 'last7days':
              startDate = new Date(now);
              startDate.setDate(startDate.getDate() - 7);
              break;
            case 'last30days':
              startDate = new Date(now);
              startDate.setDate(startDate.getDate() - 30);
              break;
            case 'last90days':
              startDate = new Date(now);
              startDate.setDate(startDate.getDate() - 90);
              break;
            case 'thisMonth':
              startDate = new Date(now.getFullYear(), now.getMonth(), 1);
              break;
            case 'lastMonth':
              startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
              endDate = new Date(now.getFullYear(), now.getMonth(), 0);
              break;
            case 'thisYear':
              startDate = new Date(now.getFullYear(), 0, 1);
              break;
            case 'lastYear':
              startDate = new Date(now.getFullYear() - 1, 0, 1);
              endDate = new Date(now.getFullYear() - 1, 11, 31);
              break;
            case 'custom':
              startDate = params.customStartDate ? new Date(params.customStartDate) : new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
              if (params.customEndDate) endDate = new Date(params.customEndDate);
              break;
            default:
              startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
          }

          let dateTrunc: string;
          switch (params.groupBy) {
            case 'week': dateTrunc = 'week'; break;
            case 'month': dateTrunc = 'month'; break;
            default: dateTrunc = 'day';
          }

          const result = await db.execute(
            sql.raw(`
              SELECT date_trunc('${dateTrunc}', created_at)::date as date, COUNT(*) as new_users
              FROM users
              WHERE created_at >= '${startDate.toISOString()}' AND created_at <= '${endDate.toISOString()}'
              GROUP BY date_trunc('${dateTrunc}', created_at)::date
              ORDER BY date ASC
            `)
          );

          const rows = Array.isArray(result) ? result : (result as any).rows || [];
          const growth = rows.map((r: any) => ({ date: r.date, newUsers: Number(r.new_users) }));
          const totalNewUsers = growth.reduce((s: number, g: any) => s + g.newUsers, 0);

          return {
            success: true,
            message: `${totalNewUsers.toLocaleString()} new users in ${params.period}`,
            data: {
              period: params.period,
              startDate,
              endDate,
              groupBy: params.groupBy,
              growth,
              totalNewUsers
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Get purchase analytics
    {
      name: 'get_purchase_analytics',
      description: 'Analyze purchase patterns and revenue metrics. Uses order_data JSONB field for purchase info.',
      parameters: z.object({
        metric: z.enum(['revenue', 'orders', 'aov', 'top_spenders']).describe('Type of analysis'),
        period: timePeriodSchema.optional().default('last30days'),
        limit: z.number().optional().default(10)
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          switch (params.metric) {
            case 'revenue': {
              const result = await db.execute(
                sql.raw(`
                  SELECT
                    SUM((order_data->>'lifetimeValue')::numeric) as total_revenue,
                    AVG((order_data->>'lifetimeValue')::numeric) as avg_revenue,
                    COUNT(*) as customers
                  FROM users
                  WHERE order_data->>'lifetimeValue' IS NOT NULL
                    AND (order_data->>'lifetimeValue')::numeric > 0
                `)
              );

              const rows = Array.isArray(result) ? result : (result as any).rows || [];
              const data = rows[0] || { total_revenue: 0, avg_revenue: 0, customers: 0 };

              return {
                success: true,
                message: `Total revenue: ${Number(data.total_revenue).toLocaleString()} EUR from ${Number(data.customers).toLocaleString()} customers`,
                data: {
                  metric: 'revenue',
                  totalRevenue: Number(data.total_revenue),
                  avgRevenuePerCustomer: Math.round(Number(data.avg_revenue)),
                  totalCustomers: Number(data.customers)
                }
              };
            }

            case 'orders': {
              const result = await db.execute(
                sql.raw(`
                  SELECT
                    SUM((order_data->>'totalPurchases')::numeric) as total_orders,
                    AVG((order_data->>'totalPurchases')::numeric) as avg_orders,
                    COUNT(*) as customers
                  FROM users
                  WHERE order_data->>'totalPurchases' IS NOT NULL
                    AND (order_data->>'totalPurchases')::numeric > 0
                `)
              );

              const rows = Array.isArray(result) ? result : (result as any).rows || [];
              const data = rows[0] || { total_orders: 0, avg_orders: 0, customers: 0 };

              return {
                success: true,
                message: `Total orders: ${Number(data.total_orders).toLocaleString()} from ${Number(data.customers).toLocaleString()} customers`,
                data: {
                  metric: 'orders',
                  totalOrders: Number(data.total_orders),
                  avgOrdersPerCustomer: Math.round(Number(data.avg_orders) * 10) / 10,
                  customersWithOrders: Number(data.customers)
                }
              };
            }

            case 'aov': {
              const result = await db.execute(
                sql.raw(`
                  SELECT
                    AVG((order_data->>'avgOrderValue')::numeric) as avg_aov,
                    MIN((order_data->>'avgOrderValue')::numeric) as min_aov,
                    MAX((order_data->>'avgOrderValue')::numeric) as max_aov
                  FROM users
                  WHERE order_data->>'avgOrderValue' IS NOT NULL
                    AND (order_data->>'avgOrderValue')::numeric > 0
                `)
              );

              const rows = Array.isArray(result) ? result : (result as any).rows || [];
              const data = rows[0] || { avg_aov: 0, min_aov: 0, max_aov: 0 };

              return {
                success: true,
                message: `Average Order Value: ${Math.round(Number(data.avg_aov))} EUR`,
                data: {
                  metric: 'aov',
                  averageAOV: Math.round(Number(data.avg_aov)),
                  minAOV: Math.round(Number(data.min_aov)),
                  maxAOV: Math.round(Number(data.max_aov))
                }
              };
            }

            case 'top_spenders': {
              const result = await db.execute(
                sql.raw(`
                  SELECT email, first_name, last_name,
                    (order_data->>'lifetimeValue')::numeric as lifetime_value,
                    (order_data->>'totalPurchases')::numeric as total_purchases
                  FROM users
                  WHERE order_data->>'lifetimeValue' IS NOT NULL
                    AND (order_data->>'lifetimeValue')::numeric > 0
                  ORDER BY (order_data->>'lifetimeValue')::numeric DESC
                  LIMIT ${params.limit}
                `)
              );

              const rows = Array.isArray(result) ? result : (result as any).rows || [];

              return {
                success: true,
                message: `Top ${params.limit} spenders`,
                data: {
                  metric: 'top_spenders',
                  spenders: rows.map((s: any) => ({
                    email: s.email,
                    name: `${s.first_name || ''} ${s.last_name || ''}`.trim() || 'Unknown',
                    lifetimeValue: Number(s.lifetime_value),
                    totalPurchases: Number(s.total_purchases)
                  }))
                }
              };
            }

            default:
              return { success: false, message: 'Unknown metric' };
          }
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Get engagement metrics
    {
      name: 'get_engagement_metrics',
      description: 'Get user engagement statistics',
      parameters: z.object({
        metric: z.enum(['consent_rates', 'user_types', 'activity_status']).describe('Type of engagement metric')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          switch (params.metric) {
            case 'consent_rates': {
              const [emailConsent] = await db.select({ cnt: count() })
                .from(usersTable)
                .where(eq(usersTable.consentEmail, true));

              const [smsConsent] = await db.select({ cnt: count() })
                .from(usersTable)
                .where(eq(usersTable.consentSms, true));

              const [total] = await db.select({ cnt: count() })
                .from(usersTable);

              const totalCount = total.cnt || 1;

              return {
                success: true,
                message: `Email consent: ${Math.round((emailConsent.cnt / totalCount) * 100)}%, SMS consent: ${Math.round((smsConsent.cnt / totalCount) * 100)}%`,
                data: {
                  metric: 'consent_rates',
                  emailConsent: {
                    count: emailConsent.cnt,
                    percentage: Math.round((emailConsent.cnt / totalCount) * 100)
                  },
                  smsConsent: {
                    count: smsConsent.cnt,
                    percentage: Math.round((smsConsent.cnt / totalCount) * 100)
                  },
                  totalUsers: totalCount
                }
              };
            }

            case 'user_types': {
              const typeDistribution = await db.select({
                userType: usersTable.userType,
                cnt: count()
              })
                .from(usersTable)
                .groupBy(usersTable.userType);

              const typeMap: Record<string, number> = {};
              let total = 0;
              for (const row of typeDistribution) {
                typeMap[row.userType] = row.cnt;
                total += row.cnt;
              }

              const loyaltyCount = typeMap['loyalty'] || 0;
              const newsletterCount = typeMap['newsletter'] || 0;

              return {
                success: true,
                message: `Loyalty users: ${loyaltyCount.toLocaleString()}, Newsletter users: ${newsletterCount.toLocaleString()}`,
                data: {
                  metric: 'user_types',
                  loyalty: {
                    count: loyaltyCount,
                    percentage: Math.round((loyaltyCount / (total || 1)) * 100)
                  },
                  newsletter: {
                    count: newsletterCount,
                    percentage: Math.round((newsletterCount / (total || 1)) * 100)
                  },
                  total
                }
              };
            }

            case 'activity_status': {
              // Use order_data JSONB for lastOrderDaysAgo
              const result = await db.execute(
                sql.raw(`
                  SELECT
                    COUNT(*) FILTER (WHERE (order_data->>'lastOrderDaysAgo')::numeric <= 30) as active,
                    COUNT(*) FILTER (WHERE (order_data->>'lastOrderDaysAgo')::numeric > 90) as inactive,
                    COUNT(*) as total
                  FROM users
                  WHERE user_type = 'loyalty'
                `)
              );

              const rows = Array.isArray(result) ? result : (result as any).rows || [];
              const data = rows[0] || { active: 0, inactive: 0, total: 0 };
              const active = Number(data.active);
              const inactive = Number(data.inactive);
              const total = Number(data.total) || 1;
              const dormant = total - active - inactive;

              return {
                success: true,
                message: `Active (30d): ${active.toLocaleString()}, Dormant: ${dormant.toLocaleString()}, Inactive (90d+): ${inactive.toLocaleString()}`,
                data: {
                  metric: 'activity_status',
                  active: { count: active, percentage: Math.round((active / total) * 100) },
                  dormant: { count: dormant, percentage: Math.round((dormant / total) * 100) },
                  inactive: { count: inactive, percentage: Math.round((inactive / total) * 100) },
                  total
                }
              };
            }

            default:
              return { success: false, message: 'Unknown metric' };
          }
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Compare segments
    {
      name: 'compare_segments',
      description: 'Compare metrics between two segments',
      parameters: z.object({
        segmentIds: z.array(z.string()).min(2).max(2).describe('Array of two segment IDs to compare'),
        metrics: z.array(z.enum(['count', 'avgLifetimeValue', 'avgOrders'])).optional().default(['count', 'avgLifetimeValue'])
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const [seg1] = await db.select()
            .from(segmentsTable)
            .where(eq(segmentsTable.id, params.segmentIds[0]))
            .limit(1);

          const [seg2] = await db.select()
            .from(segmentsTable)
            .where(eq(segmentsTable.id, params.segmentIds[1]))
            .limit(1);

          if (!seg1 || !seg2) {
            return { success: false, message: 'One or both segments not found' };
          }

          // Basic count comparison
          const comparison = {
            segment1: {
              name: seg1.name,
              userCount: seg1.userCount || 0
            },
            segment2: {
              name: seg2.name,
              userCount: seg2.userCount || 0
            }
          };

          const diff = comparison.segment1.userCount - comparison.segment2.userCount;
          const percentDiff = comparison.segment2.userCount > 0
            ? Math.round((diff / comparison.segment2.userCount) * 100)
            : 0;

          return {
            success: true,
            message: `"${comparison.segment1.name}" has ${Math.abs(diff).toLocaleString()} ${diff >= 0 ? 'more' : 'fewer'} users than "${comparison.segment2.name}" (${percentDiff >= 0 ? '+' : ''}${percentDiff}%)`,
            data: comparison
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    }
  ];
}

export const dataAnalystAgent = new DataAnalystAgent();
