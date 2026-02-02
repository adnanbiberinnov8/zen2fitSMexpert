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
import mongoose from 'mongoose';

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

Users are stored in two collections:
- \`all_users_v2\` - Loyalty/Sitefinity users with full profiles
- \`all_users_newsletter\` - Newsletter subscribers (email only)

## Available Data Fields

### User Profile Fields
- email, firstName, lastName, phone
- userType: 'loyalty' | 'newsletter' | 'unknown'
- country, currency, language
- createdAt, updatedAt

### Consent Fields
- consent_email, consent_sms, consent_phone
- request_delete

### Purchase/Activity Fields (loyalty users)
- lifetimeValue (total EUR spent)
- totalPurchases (order count)
- avgOrderValue
- lastOrderDaysAgo
- firstOrderDate, lastOrderDate
- spent30Days, spent90Days

### Computed Fields
- hasAbandonedCart
- isVIP (lifetimeValue >= 1000)

## Available Tools
- **count_users**: Count users matching criteria
- **aggregate_field**: Sum, average, min, max for numeric fields
- **get_distribution**: Get value distribution for a field
- **get_top_values**: Get most common values for a field
- **get_time_series**: Get data over time periods
- **compare_segments**: Compare metrics between segments
- **get_user_growth**: Get user acquisition over time
- **get_purchase_analytics**: Analyze purchase patterns
- **get_engagement_metrics**: Get engagement statistics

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
          const AllUsersV2 = mongoose.models.AllUsersV2 || mongoose.model('AllUsersV2', new mongoose.Schema({}, { strict: false }), 'all_users_v2');
          const NewsletterUsers = mongoose.models.NewsletterUsers || mongoose.model('NewsletterUsers', new mongoose.Schema({}, { strict: false }), 'all_users_newsletter');

          const buildQuery = (filters: any[]) => {
            const query: any = {};
            for (const filter of filters) {
              switch (filter.operator) {
                case 'equals':
                  query[filter.field] = filter.value;
                  break;
                case 'not_equals':
                  query[filter.field] = { $ne: filter.value };
                  break;
                case 'greater_than':
                  query[filter.field] = { $gt: filter.value };
                  break;
                case 'less_than':
                  query[filter.field] = { $lt: filter.value };
                  break;
                case 'contains':
                  query[filter.field] = { $regex: filter.value, $options: 'i' };
                  break;
                case 'is_true':
                  query[filter.field] = true;
                  break;
                case 'is_false':
                  query[filter.field] = { $ne: true };
                  break;
              }
            }
            return query;
          };

          const query = buildQuery(params.filters || []);
          let count = 0;

          if (params.userType === 'loyalty' || params.userType === 'all') {
            count += await AllUsersV2.countDocuments(query);
          }
          if (params.userType === 'newsletter' || params.userType === 'all') {
            count += await NewsletterUsers.countDocuments(query);
          }

          return {
            success: true,
            message: `Found ${count.toLocaleString()} users matching criteria`,
            data: {
              count,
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
      description: 'Calculate aggregations (sum, avg, min, max) for a numeric field',
      parameters: z.object({
        field: z.string().describe('Numeric field to aggregate'),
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
          const AllUsersV2 = mongoose.models.AllUsersV2 || mongoose.model('AllUsersV2', new mongoose.Schema({}, { strict: false }), 'all_users_v2');

          const matchStage: any = {};
          for (const filter of params.filters || []) {
            if (filter.operator === 'equals') matchStage[filter.field] = filter.value;
            else if (filter.operator === 'greater_than') matchStage[filter.field] = { $gt: filter.value };
            else if (filter.operator === 'less_than') matchStage[filter.field] = { $lt: filter.value };
          }

          let groupOp: any;
          switch (params.operation) {
            case 'count': groupOp = { $sum: 1 }; break;
            case 'sum': groupOp = { $sum: `$${params.field}` }; break;
            case 'avg': groupOp = { $avg: `$${params.field}` }; break;
            case 'min': groupOp = { $min: `$${params.field}` }; break;
            case 'max': groupOp = { $max: `$${params.field}` }; break;
            case 'distinct': groupOp = { $addToSet: `$${params.field}` }; break;
          }

          const pipeline: any[] = [];
          if (Object.keys(matchStage).length > 0) {
            pipeline.push({ $match: matchStage });
          }
          pipeline.push({ $group: { _id: null, result: groupOp } });

          const result = await AllUsersV2.aggregate(pipeline);
          let value = result[0]?.result;

          if (params.operation === 'distinct' && Array.isArray(value)) {
            value = value.length;
          }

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
        field: z.string().describe('Field to analyze'),
        limit: z.number().optional().default(10).describe('Max number of values to return')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const AllUsersV2 = mongoose.models.AllUsersV2 || mongoose.model('AllUsersV2', new mongoose.Schema({}, { strict: false }), 'all_users_v2');

          const distribution = await AllUsersV2.aggregate([
            { $group: { _id: `$${params.field}`, count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $limit: params.limit },
            { $project: { _id: 0, value: '$_id', count: 1 } }
          ]);

          const total = distribution.reduce((sum: number, d: any) => sum + d.count, 0);

          return {
            success: true,
            message: `Distribution of ${params.field} (top ${params.limit})`,
            data: {
              field: params.field,
              distribution: distribution.map((d: any) => ({
                ...d,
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
          const AllUsersV2 = mongoose.models.AllUsersV2 || mongoose.model('AllUsersV2', new mongoose.Schema({}, { strict: false }), 'all_users_v2');

          // Calculate date range
          const now = new Date();
          let startDate: Date;
          let endDate = now;

          switch (params.period) {
            case 'today':
              startDate = new Date(now.setHours(0, 0, 0, 0));
              break;
            case 'yesterday':
              startDate = new Date(now.setDate(now.getDate() - 1));
              startDate.setHours(0, 0, 0, 0);
              endDate = new Date(startDate);
              endDate.setHours(23, 59, 59, 999);
              break;
            case 'last7days':
              startDate = new Date(now.setDate(now.getDate() - 7));
              break;
            case 'last30days':
              startDate = new Date(now.setDate(now.getDate() - 30));
              break;
            case 'last90days':
              startDate = new Date(now.setDate(now.getDate() - 90));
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
              startDate = params.customStartDate ? new Date(params.customStartDate) : new Date(now.setDate(now.getDate() - 30));
              if (params.customEndDate) endDate = new Date(params.customEndDate);
              break;
            default:
              startDate = new Date(now.setDate(now.getDate() - 30));
          }

          let dateFormat: string;
          switch (params.groupBy) {
            case 'week': dateFormat = '%Y-W%V'; break;
            case 'month': dateFormat = '%Y-%m'; break;
            default: dateFormat = '%Y-%m-%d';
          }

          const growth = await AllUsersV2.aggregate([
            { $match: { createdAt: { $gte: startDate, $lte: endDate } } },
            {
              $group: {
                _id: { $dateToString: { format: dateFormat, date: '$createdAt' } },
                newUsers: { $sum: 1 }
              }
            },
            { $sort: { _id: 1 } },
            { $project: { _id: 0, date: '$_id', newUsers: 1 } }
          ]);

          const totalNewUsers = growth.reduce((sum: number, g: any) => sum + g.newUsers, 0);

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
      description: 'Analyze purchase patterns and revenue metrics',
      parameters: z.object({
        metric: z.enum(['revenue', 'orders', 'aov', 'top_spenders']).describe('Type of analysis'),
        period: timePeriodSchema.optional().default('last30days'),
        limit: z.number().optional().default(10)
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const AllUsersV2 = mongoose.models.AllUsersV2 || mongoose.model('AllUsersV2', new mongoose.Schema({}, { strict: false }), 'all_users_v2');

          switch (params.metric) {
            case 'revenue': {
              const result = await AllUsersV2.aggregate([
                { $match: { lifetimeValue: { $gt: 0 } } },
                {
                  $group: {
                    _id: null,
                    totalRevenue: { $sum: '$lifetimeValue' },
                    avgRevenue: { $avg: '$lifetimeValue' },
                    customers: { $sum: 1 }
                  }
                }
              ]);

              const data = result[0] || { totalRevenue: 0, avgRevenue: 0, customers: 0 };

              return {
                success: true,
                message: `Total revenue: ${data.totalRevenue.toLocaleString()} EUR from ${data.customers.toLocaleString()} customers`,
                data: {
                  metric: 'revenue',
                  totalRevenue: data.totalRevenue,
                  avgRevenuePerCustomer: Math.round(data.avgRevenue),
                  totalCustomers: data.customers
                }
              };
            }

            case 'orders': {
              const result = await AllUsersV2.aggregate([
                { $match: { totalPurchases: { $gt: 0 } } },
                {
                  $group: {
                    _id: null,
                    totalOrders: { $sum: '$totalPurchases' },
                    avgOrders: { $avg: '$totalPurchases' },
                    customers: { $sum: 1 }
                  }
                }
              ]);

              const data = result[0] || { totalOrders: 0, avgOrders: 0, customers: 0 };

              return {
                success: true,
                message: `Total orders: ${data.totalOrders.toLocaleString()} from ${data.customers.toLocaleString()} customers`,
                data: {
                  metric: 'orders',
                  totalOrders: data.totalOrders,
                  avgOrdersPerCustomer: Math.round(data.avgOrders * 10) / 10,
                  customersWithOrders: data.customers
                }
              };
            }

            case 'aov': {
              const result = await AllUsersV2.aggregate([
                { $match: { avgOrderValue: { $gt: 0 } } },
                {
                  $group: {
                    _id: null,
                    avgAOV: { $avg: '$avgOrderValue' },
                    minAOV: { $min: '$avgOrderValue' },
                    maxAOV: { $max: '$avgOrderValue' }
                  }
                }
              ]);

              const data = result[0] || { avgAOV: 0, minAOV: 0, maxAOV: 0 };

              return {
                success: true,
                message: `Average Order Value: ${Math.round(data.avgAOV)} EUR`,
                data: {
                  metric: 'aov',
                  averageAOV: Math.round(data.avgAOV),
                  minAOV: Math.round(data.minAOV),
                  maxAOV: Math.round(data.maxAOV)
                }
              };
            }

            case 'top_spenders': {
              const topSpenders = await AllUsersV2.find({ lifetimeValue: { $gt: 0 } })
                .sort({ lifetimeValue: -1 })
                .limit(params.limit)
                .select('email firstName lastName lifetimeValue totalPurchases')
                .lean();

              return {
                success: true,
                message: `Top ${params.limit} spenders`,
                data: {
                  metric: 'top_spenders',
                  spenders: topSpenders.map((s: any) => ({
                    email: s.email,
                    name: `${s.firstName || ''} ${s.lastName || ''}`.trim() || 'Unknown',
                    lifetimeValue: s.lifetimeValue,
                    totalPurchases: s.totalPurchases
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
          const AllUsersV2 = mongoose.models.AllUsersV2 || mongoose.model('AllUsersV2', new mongoose.Schema({}, { strict: false }), 'all_users_v2');
          const NewsletterUsers = mongoose.models.NewsletterUsers || mongoose.model('NewsletterUsers', new mongoose.Schema({}, { strict: false }), 'all_users_newsletter');

          switch (params.metric) {
            case 'consent_rates': {
              const [emailConsent, smsConsent, total] = await Promise.all([
                AllUsersV2.countDocuments({ consent_email: true }),
                AllUsersV2.countDocuments({ consent_sms: true }),
                AllUsersV2.countDocuments({})
              ]);

              return {
                success: true,
                message: `Email consent: ${Math.round((emailConsent / total) * 100)}%, SMS consent: ${Math.round((smsConsent / total) * 100)}%`,
                data: {
                  metric: 'consent_rates',
                  emailConsent: {
                    count: emailConsent,
                    percentage: Math.round((emailConsent / total) * 100)
                  },
                  smsConsent: {
                    count: smsConsent,
                    percentage: Math.round((smsConsent / total) * 100)
                  },
                  totalUsers: total
                }
              };
            }

            case 'user_types': {
              const [loyaltyCount, newsletterCount] = await Promise.all([
                AllUsersV2.countDocuments({}),
                NewsletterUsers.countDocuments({})
              ]);

              const total = loyaltyCount + newsletterCount;

              return {
                success: true,
                message: `Loyalty users: ${loyaltyCount.toLocaleString()}, Newsletter users: ${newsletterCount.toLocaleString()}`,
                data: {
                  metric: 'user_types',
                  loyalty: {
                    count: loyaltyCount,
                    percentage: Math.round((loyaltyCount / total) * 100)
                  },
                  newsletter: {
                    count: newsletterCount,
                    percentage: Math.round((newsletterCount / total) * 100)
                  },
                  total
                }
              };
            }

            case 'activity_status': {
              const now = new Date();
              const thirtyDaysAgo = new Date(now.setDate(now.getDate() - 30));
              const ninetyDaysAgo = new Date(now.setDate(now.getDate() - 60)); // 90 days from original

              const [active, inactive, total] = await Promise.all([
                AllUsersV2.countDocuments({ lastOrderDaysAgo: { $lte: 30 } }),
                AllUsersV2.countDocuments({ lastOrderDaysAgo: { $gt: 90 } }),
                AllUsersV2.countDocuments({})
              ]);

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
          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          const AllUsersV2 = mongoose.models.AllUsersV2 || mongoose.model('AllUsersV2', new mongoose.Schema({}, { strict: false }), 'all_users_v2');

          const [seg1, seg2] = await Promise.all([
            Segment.findById(params.segmentIds[0]).lean(),
            Segment.findById(params.segmentIds[1]).lean()
          ]);

          if (!seg1 || !seg2) {
            return { success: false, message: 'One or both segments not found' };
          }

          // For now, return basic count comparison
          const comparison = {
            segment1: {
              name: (seg1 as any).name,
              userCount: (seg1 as any).userCount || 0
            },
            segment2: {
              name: (seg2 as any).name,
              userCount: (seg2 as any).userCount || 0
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
