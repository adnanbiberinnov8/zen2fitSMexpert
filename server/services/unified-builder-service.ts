import { db } from '../db';
import { usersTable, ordersTable, userEmailInteractionsTable } from '@shared/pg-schema';
import { eq, sql, count, desc } from 'drizzle-orm';

/**
 * Unified Builder Service - provides aggregated user data views.
 * Users are stored in the users table (imported via Excel or created manually).
 */
class UnifiedBuilderService {

  async getAggregatedUsers(
    skip: number,
    limit: number,
    search: string,
    filters: Record<string, any> = {},
    sortBy = 'email',
    sortOrder: 'asc' | 'desc' = 'asc'
  ): Promise<{ users: any[]; total: number }> {
    const { userRepository } = await import('./user-repository.js');
    return userRepository.findUsers({
      offset: skip,
      limit,
      search: search || undefined,
      sortBy,
      sortOrder,
      ...filters,
    });
  }

  async getAggregatedUserByEmail(email: string): Promise<any | null> {
    const [user] = await db.select().from(usersTable)
      .where(eq(usersTable.emailLower, email.toLowerCase().trim()))
      .limit(1);
    if (!user) return null;

    const [orderData, interactionData] = await Promise.all([
      db.select().from(ordersTable)
        .where(eq(ordersTable.emailLower, user.emailLower))
        .orderBy(desc(ordersTable.dateTime))
        .limit(10),
      db.select().from(userEmailInteractionsTable)
        .where(eq(userEmailInteractionsTable.emailLower, user.emailLower))
        .limit(1),
    ]);

    return { ...user, orders: orderData, emailInteraction: interactionData[0] || null };
  }

  async getUserStats(): Promise<{
    total: number;
    loyalty: number;
    newsletter: number;
    cold: number;
    withPhone: number;
    withName: number;
    countries: Array<{ country: string; count: number }>;
  }> {
    const [totalResult] = await db.select({ c: count() }).from(usersTable);
    const [loyaltyResult] = await db.select({ c: count() }).from(usersTable).where(eq(usersTable.userType, 'loyalty'));
    const [newsletterResult] = await db.select({ c: count() }).from(usersTable).where(eq(usersTable.userType, 'newsletter'));
    const [coldResult] = await db.select({ c: count() }).from(usersTable).where(eq(usersTable.userType, 'cold'));
    const [phoneResult] = await db.select({ c: count() }).from(usersTable).where(sql`phone IS NOT NULL AND phone != ''`);
    const [nameResult] = await db.select({ c: count() }).from(usersTable).where(sql`first_name IS NOT NULL AND first_name != ''`);

    const countries = await db.select({
      country: usersTable.country,
      count: count(),
    }).from(usersTable)
      .where(sql`country IS NOT NULL AND country != ''`)
      .groupBy(usersTable.country)
      .orderBy(desc(count()))
      .limit(20);

    return {
      total: totalResult?.c || 0,
      loyalty: loyaltyResult?.c || 0,
      newsletter: newsletterResult?.c || 0,
      cold: coldResult?.c || 0,
      withPhone: phoneResult?.c || 0,
      withName: nameResult?.c || 0,
      countries: countries.map(c => ({ country: c.country || 'Unknown', count: c.count })),
    };
  }
}

export const unifiedBuilderService = new UnifiedBuilderService();
