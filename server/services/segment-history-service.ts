import { db } from "../db";
import {
  segmentHistoryTable,
  segmentsTable,
  usersTable,
} from "@shared/pg-schema";
import { eq, and, gte, lte, lt, asc, desc, sql, count, inArray } from "drizzle-orm";
import { nanoid } from "nanoid";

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
  async recordDailySnapshot(snapshot: SegmentSnapshot) {
    const startOfDay = new Date(snapshot.snapshotDate);
    startOfDay.setUTCHours(0, 0, 0, 0);

    const [existing] = await db
      .select()
      .from(segmentHistoryTable)
      .where(
        and(
          eq(segmentHistoryTable.segmentId, snapshot.segmentId),
          eq(segmentHistoryTable.snapshotDate, startOfDay)
        )
      )
      .limit(1);

    if (existing) {
      const [updated] = await db
        .update(segmentHistoryTable)
        .set({
          counts: snapshot.counts,
          entered24h: snapshot.totalEntered24h,
          exited24h: snapshot.totalExited24h,
        })
        .where(eq(segmentHistoryTable.id, existing.id))
        .returning();
      return updated;
    }

    const [created] = await db
      .insert(segmentHistoryTable)
      .values({
        id: nanoid(),
        segmentId: snapshot.segmentId,
        snapshotDate: startOfDay,
        counts: snapshot.counts,
        entered24h: snapshot.totalEntered24h,
        exited24h: snapshot.totalExited24h,
      })
      .returning();

    return created;
  }

  async recordAllSegmentsSnapshot(): Promise<{ recorded: number; errors: string[] }> {
    const segments = await db
      .select()
      .from(segmentsTable)
      .where(eq(segmentsTable.isActive, true));

    const errors: string[] = [];
    let recorded = 0;
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    for (const segment of segments) {
      try {
        const segmentId = segment.id;
        const [previousSnapshot] = await db
          .select()
          .from(segmentHistoryTable)
          .where(
            and(
              eq(segmentHistoryTable.segmentId, segmentId),
              eq(segmentHistoryTable.snapshotDate, yesterday)
            )
          )
          .limit(1);

        let entered = 0;
        let exited = 0;

        if (previousSnapshot) {
          const prevCounts = previousSnapshot.counts as any;
          const prevTotal = prevCounts?.total || 0;
          const currTotal = segment.userCount || 0;
          const netChange = currTotal - prevTotal;
          entered = Math.max(0, netChange);
          exited = Math.max(0, -netChange);
        }

        // Count users by type from users table (segment doesn't store userIds in PG)
        const loyaltyCount = 0;
        const newsletterCount = 0;
        const unknownCount = 0;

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
   */
  async recordSnapshotAfterRecalculation(data: {
    segmentId: string;
    segmentName: string;
    userCount: number;
    userIds: string[];
  }): Promise<void> {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    // Get previous snapshot for entered/exited calculation
    const [previousSnapshot] = await db
      .select()
      .from(segmentHistoryTable)
      .where(
        and(
          eq(segmentHistoryTable.segmentId, data.segmentId),
          lt(segmentHistoryTable.snapshotDate, new Date())
        )
      )
      .orderBy(desc(segmentHistoryTable.snapshotDate))
      .limit(1);

    let entered = 0;
    let exited = 0;

    if (previousSnapshot) {
      const prevCounts = previousSnapshot.counts as any;
      const prevTotal = prevCounts?.total || 0;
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

    console.log(`Snapshot recorded for ${data.segmentName}: ${data.userCount} users (${loyaltyCount} loyalty, ${newsletterCount} newsletter, ${unknownCount} unknown)`);
  }

  private async countUsersByType(userIds: string[], userType: string): Promise<number> {
    if (userIds.length === 0) return 0;

    try {
      // Process in batches to avoid exceeding SQL parameter limits
      const BATCH_SIZE = 5000;
      let total = 0;
      for (let i = 0; i < userIds.length; i += BATCH_SIZE) {
        const batch = userIds.slice(i, i + BATCH_SIZE);
        const [result] = await db
          .select({ count: count() })
          .from(usersTable)
          .where(
            and(
              inArray(usersTable.id, batch),
              eq(usersTable.userType, userType)
            )
          );
        total += result?.count || 0;
      }
      return total;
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
    const [segment] = await db
      .select()
      .from(segmentsTable)
      .where(eq(segmentsTable.id, segmentId))
      .limit(1);

    if (!segment) return null;

    const snapshots = await db
      .select()
      .from(segmentHistoryTable)
      .where(
        and(
          eq(segmentHistoryTable.segmentId, segmentId),
          gte(segmentHistoryTable.snapshotDate, startDate),
          lte(segmentHistoryTable.snapshotDate, endDate)
        )
      )
      .orderBy(asc(segmentHistoryTable.snapshotDate));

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

    const mapped = snapshots.map(s => {
      const c = s.counts as any;
      return {
        snapshotDate: s.snapshotDate,
        counts: {
          total: c?.total || 0,
          byType: {
            loyalty: c?.byType?.loyalty || 0,
            newsletter: c?.byType?.newsletter || 0,
            unknown: c?.byType?.unknown || 0,
          },
        },
        totalEntered24h: s.entered24h || 0,
        totalExited24h: s.exited24h || 0,
      };
    });

    const aggregatedData = this.aggregateByGranularity(mapped, granularity);

    const totals = mapped.map(s => s.counts.total);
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
    const segments = await db
      .select()
      .from(segmentsTable)
      .where(eq(segmentsTable.isActive, true));

    const results: HistoryQueryResult[] = [];

    for (const segment of segments) {
      const history = await this.getHistory(
        segment.id,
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
    // Use raw SQL for aggregation across all segments per snapshot date
    const results = await db
      .select({
        snapshotDate: segmentHistoryTable.snapshotDate,
        counts: segmentHistoryTable.counts,
        entered24h: segmentHistoryTable.entered24h,
        exited24h: segmentHistoryTable.exited24h,
      })
      .from(segmentHistoryTable)
      .where(
        and(
          gte(segmentHistoryTable.snapshotDate, startDate),
          lte(segmentHistoryTable.snapshotDate, endDate)
        )
      )
      .orderBy(asc(segmentHistoryTable.snapshotDate));

    // Group by date and sum values
    const dateMap = new Map<string, {
      snapshotDate: Date;
      total: number;
      loyalty: number;
      newsletter: number;
      unknown: number;
      entered: number;
      exited: number;
    }>();

    for (const r of results) {
      const c = r.counts as any;
      const dateKey = r.snapshotDate.toISOString().split('T')[0];
      const existing = dateMap.get(dateKey);
      if (existing) {
        existing.total += c?.total || 0;
        existing.loyalty += c?.byType?.loyalty || 0;
        existing.newsletter += c?.byType?.newsletter || 0;
        existing.unknown += c?.byType?.unknown || 0;
        existing.entered += r.entered24h || 0;
        existing.exited += r.exited24h || 0;
      } else {
        dateMap.set(dateKey, {
          snapshotDate: r.snapshotDate,
          total: c?.total || 0,
          loyalty: c?.byType?.loyalty || 0,
          newsletter: c?.byType?.newsletter || 0,
          unknown: c?.byType?.unknown || 0,
          entered: r.entered24h || 0,
          exited: r.exited24h || 0,
        });
      }
    }

    const snapshots = Array.from(dateMap.values()).map(v => ({
      snapshotDate: v.snapshotDate,
      counts: {
        total: v.total,
        byType: {
          loyalty: v.loyalty,
          newsletter: v.newsletter,
          unknown: v.unknown,
        },
      },
      totalEntered24h: v.entered,
      totalExited24h: v.exited,
    }));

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

  async getLatestSnapshot(segmentId: string) {
    const [result] = await db
      .select()
      .from(segmentHistoryTable)
      .where(eq(segmentHistoryTable.segmentId, segmentId))
      .orderBy(desc(segmentHistoryTable.snapshotDate))
      .limit(1);
    return result || null;
  }

  async getSnapshotCount(): Promise<number> {
    const [result] = await db
      .select({ count: count() })
      .from(segmentHistoryTable);
    return result?.count || 0;
  }
}

export const segmentHistoryService = new SegmentHistoryService();
