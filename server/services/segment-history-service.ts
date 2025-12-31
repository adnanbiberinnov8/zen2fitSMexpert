import { SegmentHistory, ISegmentHistory } from '../models/SegmentHistory';
import { Segment, ISegment } from '../models/Segment';
import mongoose from 'mongoose';
import type { PipelineStage } from 'mongoose';

export type Granularity = 'daily' | 'weekly' | 'monthly' | 'yearly';

interface SegmentSnapshot {
  segmentId: string;
  segmentName: string;
  snapshotDate: Date;
  counts: {
    total: number;
    byType: {
      loyalty: number;
      newsletter: number;
      unknown: number;
    };
  };
  totalEntered24h: number;
  totalExited24h: number;
}

interface AggregatedData {
  date: string;
  total: number;
  loyalty: number;
  newsletter: number;
  unknown: number;
  entered: number;
  exited: number;
}

interface HistoryQueryResult {
  segmentId: string;
  segmentName: string;
  data: AggregatedData[];
  summary: {
    totalGrowth: number;
    averageCount: number;
    maxCount: number;
    minCount: number;
  };
}

class SegmentHistoryService {
  async recordDailySnapshot(snapshot: SegmentSnapshot): Promise<ISegmentHistory> {
    const startOfDay = new Date(snapshot.snapshotDate);
    startOfDay.setUTCHours(0, 0, 0, 0);

    const existing = await SegmentHistory.findOne({
      segmentId: snapshot.segmentId,
      snapshotDate: startOfDay,
    });

    if (existing) {
      existing.segmentName = snapshot.segmentName;
      existing.counts = snapshot.counts;
      existing.totalEntered24h = snapshot.totalEntered24h;
      existing.totalExited24h = snapshot.totalExited24h;
      existing.calculatedAt = new Date();
      return existing.save();
    }

    return SegmentHistory.create({
      segmentId: snapshot.segmentId,
      segmentName: snapshot.segmentName,
      snapshotDate: startOfDay,
      counts: snapshot.counts,
      totalEntered24h: snapshot.totalEntered24h,
      totalExited24h: snapshot.totalExited24h,
      calculatedAt: new Date(),
    });
  }

  async recordAllSegmentsSnapshot(): Promise<{ recorded: number; errors: string[] }> {
    const segments = await Segment.find({ isActive: true });
    const errors: string[] = [];
    let recorded = 0;
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    for (const segment of segments) {
      try {
        const segmentId = String(segment._id);
        const previousSnapshot = await SegmentHistory.findOne({
          segmentId,
          snapshotDate: yesterday,
        });
        
        let entered = 0;
        let exited = 0;
        
        if (previousSnapshot) {
          const prevTotal = previousSnapshot.counts.total;
          const currTotal = segment.userCount || 0;
          const netChange = currTotal - prevTotal;
          entered = Math.max(0, netChange);
          exited = Math.max(0, -netChange);
        }

        const loyaltyCount = await this.countUsersByType(segment.userIds || [], 'loyalty');
        const newsletterCount = await this.countUsersByType(segment.userIds || [], 'newsletter');
        const unknownCount = await this.countUsersByType(segment.userIds || [], 'unknown');

        await this.recordDailySnapshot({
          segmentId,
          segmentName: segment.name,
          snapshotDate: today,
          counts: {
            total: segment.userCount || 0,
            byType: {
              loyalty: loyaltyCount,
              newsletter: newsletterCount,
              unknown: unknownCount,
            },
          },
          totalEntered24h: entered,
          totalExited24h: exited,
        });

        recorded++;
      } catch (error: any) {
        errors.push(`Segment ${segment.name}: ${error.message}`);
      }
    }

    return { recorded, errors };
  }

  /**
   * Record a snapshot immediately after segment recalculation
   * This captures the current state for analytics/history tracking
   */
  async recordSnapshotAfterRecalculation(data: {
    segmentId: string;
    segmentName: string;
    userCount: number;
    userIds: string[];
  }): Promise<void> {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    // Get previous snapshot for entered/exited calculation
    const previousSnapshot = await SegmentHistory.findOne({
      segmentId: data.segmentId,
      snapshotDate: { $lt: new Date() }
    }).sort({ snapshotDate: -1 });

    let entered = 0;
    let exited = 0;

    if (previousSnapshot) {
      const prevTotal = previousSnapshot.counts.total;
      const currTotal = data.userCount;
      const netChange = currTotal - prevTotal;
      entered = Math.max(0, netChange);
      exited = Math.max(0, -netChange);
    }

    // Count users by type
    const loyaltyCount = await this.countUsersByType(data.userIds, 'loyalty');
    const newsletterCount = await this.countUsersByType(data.userIds, 'newsletter');
    const unknownCount = await this.countUsersByType(data.userIds, 'unknown');

    await this.recordDailySnapshot({
      segmentId: data.segmentId,
      segmentName: data.segmentName,
      snapshotDate: today,
      counts: {
        total: data.userCount,
        byType: {
          loyalty: loyaltyCount,
          newsletter: newsletterCount,
          unknown: unknownCount,
        },
      },
      totalEntered24h: entered,
      totalExited24h: exited,
    });

    console.log(`📸 Snapshot recorded for ${data.segmentName}: ${data.userCount} users (${loyaltyCount} loyalty, ${newsletterCount} newsletter, ${unknownCount} unknown)`);
  }

  private async countUsersByType(userIds: string[], userType: 'loyalty' | 'newsletter' | 'unknown'): Promise<number> {
    if (userIds.length === 0) return 0;

    try {
      let collection: string;
      if (userType === 'loyalty') {
        collection = 'all_users_v2';
      } else if (userType === 'newsletter') {
        collection = 'all_users_newsletter';
      } else {
        collection = 'unknown_users';
      }

      const db = mongoose.connection.db;
      if (!db) return 0;

      const count = await db.collection(collection).countDocuments({
        id: { $in: userIds }
      });

      return count;
    } catch (error) {
      return 0;
    }
  }

  async getHistory(
    segmentId: string,
    startDate: Date,
    endDate: Date,
    granularity: Granularity = 'daily'
  ): Promise<HistoryQueryResult | null> {
    const segment = await Segment.findById(segmentId);
    if (!segment) return null;

    const snapshots = await SegmentHistory.find({
      segmentId,
      snapshotDate: { $gte: startDate, $lte: endDate },
    }).sort({ snapshotDate: 1 });

    if (snapshots.length === 0) {
      return {
        segmentId,
        segmentName: segment.name,
        data: [],
        summary: {
          totalGrowth: 0,
          averageCount: 0,
          maxCount: 0,
          minCount: 0,
        },
      };
    }

    const aggregatedData = this.aggregateByGranularity(snapshots, granularity);

    const totals = snapshots.map(s => s.counts.total);
    const summary = {
      totalGrowth: totals.length >= 2 ? totals[totals.length - 1] - totals[0] : 0,
      averageCount: Math.round(totals.reduce((a, b) => a + b, 0) / totals.length),
      maxCount: Math.max(...totals),
      minCount: Math.min(...totals),
    };

    return {
      segmentId,
      segmentName: segment.name,
      data: aggregatedData,
      summary,
    };
  }

  async getAllSegmentsHistory(
    startDate: Date,
    endDate: Date,
    granularity: Granularity = 'daily'
  ): Promise<HistoryQueryResult[]> {
    const segments = await Segment.find({ isActive: true });
    const results: HistoryQueryResult[] = [];

    for (const segment of segments) {
      const segmentId = String(segment._id);
      const history = await this.getHistory(
        segmentId,
        startDate,
        endDate,
        granularity
      );
      if (history) {
        results.push(history);
      }
    }

    return results;
  }

  async getTotalUsersHistory(
    startDate: Date,
    endDate: Date,
    granularity: Granularity = 'daily'
  ): Promise<AggregatedData[]> {
    const pipeline: PipelineStage[] = [
      {
        $match: {
          snapshotDate: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: '$snapshotDate',
          total: { $sum: '$counts.total' },
          loyalty: { $sum: '$counts.byType.loyalty' },
          newsletter: { $sum: '$counts.byType.newsletter' },
          unknown: { $sum: '$counts.byType.unknown' },
          entered: { $sum: '$totalEntered24h' },
          exited: { $sum: '$totalExited24h' },
        },
      },
      {
        $sort: { _id: 1 as const },
      },
    ];

    const results = await SegmentHistory.aggregate(pipeline);

    const snapshots = results.map(r => ({
      snapshotDate: r._id,
      counts: {
        total: r.total,
        byType: {
          loyalty: r.loyalty,
          newsletter: r.newsletter,
          unknown: r.unknown,
        },
      },
      totalEntered24h: r.entered,
      totalExited24h: r.exited,
    })) as any[];

    return this.aggregateByGranularity(snapshots, granularity);
  }

  private aggregateByGranularity(
    snapshots: Array<{
      snapshotDate: Date;
      counts: {
        total: number;
        byType: {
          loyalty: number;
          newsletter: number;
          unknown: number;
        };
      };
      totalEntered24h: number;
      totalExited24h: number;
    }>,
    granularity: Granularity
  ): AggregatedData[] {
    if (granularity === 'daily') {
      return snapshots.map(s => ({
        date: s.snapshotDate.toISOString().split('T')[0],
        total: s.counts.total,
        loyalty: s.counts.byType.loyalty,
        newsletter: s.counts.byType.newsletter,
        unknown: s.counts.byType.unknown,
        entered: s.totalEntered24h,
        exited: s.totalExited24h,
      }));
    }

    const grouped = new Map<string, typeof snapshots>();

    for (const snapshot of snapshots) {
      const key = this.getGroupKey(snapshot.snapshotDate, granularity);
      if (!grouped.has(key)) {
        grouped.set(key, []);
      }
      grouped.get(key)!.push(snapshot);
    }

    const result: AggregatedData[] = [];
    for (const [key, group] of grouped) {
      const lastSnapshot = group[group.length - 1];
      result.push({
        date: key,
        total: lastSnapshot.counts.total,
        loyalty: lastSnapshot.counts.byType.loyalty,
        newsletter: lastSnapshot.counts.byType.newsletter,
        unknown: lastSnapshot.counts.byType.unknown,
        entered: group.reduce((sum, s) => sum + s.totalEntered24h, 0),
        exited: group.reduce((sum, s) => sum + s.totalExited24h, 0),
      });
    }

    return result.sort((a, b) => a.date.localeCompare(b.date));
  }

  private getGroupKey(date: Date, granularity: Granularity): string {
    const d = new Date(date);
    
    switch (granularity) {
      case 'weekly': {
        const firstDayOfYear = new Date(d.getFullYear(), 0, 1);
        const days = Math.floor((d.getTime() - firstDayOfYear.getTime()) / (24 * 60 * 60 * 1000));
        const weekNumber = Math.ceil((days + firstDayOfYear.getDay() + 1) / 7);
        return `${d.getFullYear()}-W${weekNumber.toString().padStart(2, '0')}`;
      }
      case 'monthly':
        return `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}`;
      case 'yearly':
        return `${d.getFullYear()}`;
      default:
        return d.toISOString().split('T')[0];
    }
  }

  async getLatestSnapshot(segmentId: string): Promise<ISegmentHistory | null> {
    return SegmentHistory.findOne({ segmentId }).sort({ snapshotDate: -1 });
  }

  async getSnapshotCount(): Promise<number> {
    return SegmentHistory.countDocuments();
  }
}

export const segmentHistoryService = new SegmentHistoryService();
