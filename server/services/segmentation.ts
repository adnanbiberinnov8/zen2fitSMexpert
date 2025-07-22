import { User } from '../models/User';
import { Purchase } from '../models/Purchase';
import { Event } from '../models/Event';
import { Financial } from '../models/Financial';
import { Segment } from '../models/Segment';
import type { SegmentRule, User as UserType } from '@shared/schema';

export interface SegmentCalculationResult {
  userIds: string[];
  userCount: number;
}

export class SegmentationService {
  async calculateSegment(rules: SegmentRule[]): Promise<SegmentCalculationResult> {
    if (rules.length === 0) {
      return { userIds: [], userCount: 0 };
    }

    try {
      // Use Airbyte adapter to calculate segments on real SF users data
      const { airbyteContactService } = await import('./airbyte-adapter');
      const userIds = await airbyteContactService.calculateSegmentUsers(rules);
      
      return {
        userIds,
        userCount: userIds.length,
      };
    } catch (error) {
      console.error('Error calculating segment:', error);
      throw error;
    }
  }

  private async buildAggregationPipeline(rules: SegmentRule[]): Promise<any[]> {
    const pipeline: any[] = [];
    
    // Add lookups for related collections
    pipeline.push(
      {
        $lookup: {
          from: 'financials',
          localField: '_id',
          foreignField: 'userId',
          as: 'financial'
        }
      },
      {
        $lookup: {
          from: 'purchases',
          localField: '_id',
          foreignField: 'userId',
          as: 'purchases'
        }
      },
      {
        $lookup: {
          from: 'events',
          localField: '_id',
          foreignField: 'userId',
          as: 'events'
        }
      }
    );

    // Add fields for calculations
    pipeline.push({
      $addFields: {
        financial: { $arrayElemAt: ['$financial', 0] },
        purchaseCount: { $size: '$purchases' },
        eventCount: { $size: '$events' },
        lastPurchaseDate: { $max: '$purchases.purchaseDate' },
        totalSpent: { $sum: '$purchases.totalAmount' },
      }
    });

    // Build match conditions
    const matchConditions = this.buildMatchConditions(rules);
    
    if (Object.keys(matchConditions).length > 0) {
      pipeline.push({ $match: matchConditions });
    }

    // Project only _id for the final result
    pipeline.push({ $project: { _id: 1 } });

    return pipeline;
  }

  private buildMatchConditions(rules: SegmentRule[]): any {
    const conditions: any[] = [];

    for (const rule of rules) {
      const condition = this.buildRuleCondition(rule);
      if (condition) {
        conditions.push(condition);
      }
    }

    if (conditions.length === 0) {
      return {};
    }

    if (conditions.length === 1) {
      return conditions[0];
    }

    // Group conditions by logical operator
    const andConditions: any[] = [];
    const orConditions: any[] = [];

    for (let i = 0; i < conditions.length; i++) {
      const condition = conditions[i];
      const rule = rules[i];
      
      if (rule.logicalOperator === 'OR') {
        orConditions.push(condition);
      } else {
        andConditions.push(condition);
      }
    }

    if (orConditions.length > 0 && andConditions.length > 0) {
      return {
        $and: [
          ...andConditions,
          { $or: orConditions }
        ]
      };
    } else if (orConditions.length > 0) {
      return { $or: orConditions };
    } else {
      return { $and: andConditions };
    }
  }

  private buildRuleCondition(rule: SegmentRule): any {
    const { field, operator, value } = rule;

    // Map field names to database paths
    const fieldPath = this.getFieldPath(field);

    switch (operator) {
      case '=':
        return { [fieldPath]: value };
      case '!=':
        return { [fieldPath]: { $ne: value } };
      case '>':
        return { [fieldPath]: { $gt: Number(value) } };
      case '>=':
        return { [fieldPath]: { $gte: Number(value) } };
      case '<':
        return { [fieldPath]: { $lt: Number(value) } };
      case '<=':
        return { [fieldPath]: { $lte: Number(value) } };
      case 'in':
        return { [fieldPath]: { $in: Array.isArray(value) ? value : [value] } };
      case 'not_in':
        return { [fieldPath]: { $nin: Array.isArray(value) ? value : [value] } };
      case 'contains':
        return { [fieldPath]: { $regex: value, $options: 'i' } };
      case 'not_contains':
        return { [fieldPath]: { $not: { $regex: value, $options: 'i' } } };
      default:
        throw new Error(`Unsupported operator: ${operator}`);
    }
  }

  private getFieldPath(field: string): string {
    // Map common field names to their database paths
    const fieldMappings: Record<string, string> = {
      'totalSpent': 'totalSpent',
      'purchaseCount': 'purchaseCount',
      'eventCount': 'eventCount',
      'lastPurchaseDate': 'lastPurchaseDate',
      'lifetimeValue': 'financial.lifetimeValue',
      'averageOrderValue': 'financial.averageOrderValue',
      'firstName': 'firstName',
      'lastName': 'lastName',
      'email': 'email',
      'city': 'address.city',
      'state': 'address.state',
      'country': 'address.country',
      'newsletter': 'preferences.newsletter',
      'marketing': 'preferences.marketing',
    };

    return fieldMappings[field] || field;
  }

  async previewSegment(rules: SegmentRule[]): Promise<{ users: UserType[]; count: number }> {
    const result = await this.calculateSegment(rules);
    
    // Fetch first 100 users for preview using Airbyte adapter
    const { airbyteContactService } = await import('./airbyte-adapter');
    const users: UserType[] = [];
    
    // Get first 100 user IDs for preview
    const previewUserIds = result.userIds.slice(0, 100);
    for (const userId of previewUserIds) {
      const user = await airbyteContactService.getUser(userId);
      if (user) {
        users.push(user);
      }
    }

    return {
      users,
      count: result.userCount,
    };
  }

  async updateSegmentUsers(segmentId: string): Promise<void> {
    try {
      const segment = await Segment.findById(segmentId);
      if (!segment) {
        throw new Error('Segment not found');
      }

      const result = await this.calculateSegment(segment.rules);
      
      await Segment.findByIdAndUpdate(segmentId, {
        userIds: result.userIds,
        userCount: result.userCount,
        lastCalculated: new Date(),
      });
    } catch (error) {
      console.error('Error updating segment users:', error);
      throw error;
    }
  }

  async recalculateAllSegments(): Promise<void> {
    try {
      const segments = await Segment.find({ isActive: true });
      
      for (const segment of segments) {
        await this.updateSegmentUsers(segment._id.toString());
      }
      
      console.log(`Recalculated ${segments.length} segments`);
    } catch (error) {
      console.error('Error recalculating segments:', error);
      throw error;
    }
  }
}

export const segmentationService = new SegmentationService();
