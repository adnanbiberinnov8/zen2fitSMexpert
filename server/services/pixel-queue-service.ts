import { db } from "../db";
import {
  pixelQueueTable,
  ordersTable,
  cartsTable,
  optOutsTable,
  unknownUsersTable,
} from "@shared/pg-schema";
import { eq, and, lt, asc, sql } from "drizzle-orm";
import { nanoid } from "nanoid";
import { userRepository } from './user-repository';

const MAX_BATCH_SIZE = 100;
const MAX_ATTEMPTS = 3;

interface QueueStats {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  total: number;
}

interface ProcessResult {
  processed: number;
  succeeded: number;
  failed: number;
  errors: string[];
}

class PixelQueueService {
  async enqueue(
    type: string,
    payload: Record<string, any>,
    metadata?: { userAgent?: string; ip?: string }
  ): Promise<string> {
    const id = nanoid();
    const [item] = await db
      .insert(pixelQueueTable)
      .values({
        id,
        type,
        payload: { ...payload, metadata },
        status: 'pending',
        attempts: 0,
      })
      .returning();
    return item.id;
  }

  async processBatch(): Promise<ProcessResult> {
    const result: ProcessResult = {
      processed: 0,
      succeeded: 0,
      failed: 0,
      errors: []
    };

    const items = await db
      .select()
      .from(pixelQueueTable)
      .where(
        and(
          eq(pixelQueueTable.status, 'pending'),
          lt(pixelQueueTable.attempts, MAX_ATTEMPTS)
        )
      )
      .orderBy(asc(pixelQueueTable.createdAt))
      .limit(MAX_BATCH_SIZE);

    if (items.length === 0) {
      return result;
    }

    const itemIds = items.map(i => i.id);

    // Mark as processing and increment attempts
    for (const id of itemIds) {
      await db
        .update(pixelQueueTable)
        .set({
          status: 'processing',
          attempts: sql`${pixelQueueTable.attempts} + 1`,
        })
        .where(eq(pixelQueueTable.id, id));
    }

    for (const item of items) {
      try {
        const payload = item.payload as any;
        await this.processItem({ ...item, payload, metadata: payload?.metadata });
        await db
          .update(pixelQueueTable)
          .set({ status: 'completed' })
          .where(eq(pixelQueueTable.id, item.id));
        result.succeeded++;
      } catch (error: any) {
        const errorMsg = error.message || 'Unknown error';
        const currentAttempts = (item.attempts || 0) + 1;

        if (currentAttempts >= MAX_ATTEMPTS) {
          await db
            .update(pixelQueueTable)
            .set({ status: 'failed' })
            .where(eq(pixelQueueTable.id, item.id));
          result.failed++;
          result.errors.push(`${item.type}:${item.id}: ${errorMsg}`);
        } else {
          await db
            .update(pixelQueueTable)
            .set({ status: 'pending' })
            .where(eq(pixelQueueTable.id, item.id));
        }
      }
      result.processed++;
    }

    return result;
  }

  private async processItem(item: any): Promise<void> {
    switch (item.type) {
      case 'cart':
        await this.processCart(item.payload, item.metadata);
        break;
      case 'order':
        await this.processOrder(item.payload, item.metadata);
        break;
      case 'return':
        await this.processReturn(item.payload, item.metadata);
        break;
      case 'optout':
        await this.processOptOut(item.payload);
        break;
      default:
        throw new Error(`Unknown queue item type: ${item.type}`);
    }
  }

  private async processCart(payload: any, metadata?: any): Promise<void> {
    const emailLower = payload.email?.toLowerCase().trim();
    const countryNormalized = payload.country?.toUpperCase().trim() || '';

    let loyaltyUserId: string | undefined;
    let loyaltyUserEmail: string | undefined;

    if (emailLower) {
      try {
        const loyaltyUser = await userRepository.getUserByEmail(emailLower);
        if (loyaltyUser && loyaltyUser.userType === 'loyalty') {
          loyaltyUserId = loyaltyUser.id;
          loyaltyUserEmail = loyaltyUser.email || loyaltyUser.emailLower;
        }
      } catch (err) {
      }
    }

    if (payload.orderNumber) {
      const [existingCart] = await db
        .select()
        .from(cartsTable)
        .where(eq(cartsTable.orderNumber, payload.orderNumber))
        .limit(1);

      if (existingCart) {
        await db
          .update(cartsTable)
          .set({
            email: payload.email,
            emailLower,
            items: payload.items,
            cartTotal: payload.cartTotal,
            currency: payload.currency?.toUpperCase() || 'EUR',
            country: countryNormalized,
            updatedAt: new Date(),
          })
          .where(eq(cartsTable.id, existingCart.id));
        return;
      }
    }

    const cartId = nanoid();
    await db.insert(cartsTable).values({
      id: cartId,
      orderNumber: payload.orderNumber,
      email: payload.email,
      emailLower,
      items: payload.items,
      cartTotal: payload.cartTotal,
      currency: payload.currency?.toUpperCase() || 'EUR',
      country: countryNormalized,
      status: 'active',
    });

    if (!loyaltyUserId && emailLower) {
      await this.upsertUnknownUser(emailLower, payload.email, 'cart', countryNormalized, payload.currency?.toUpperCase() || 'EUR', cartId, payload.cartTotal);
    }
  }

  private async upsertUnknownUser(
    emailLower: string,
    email: string,
    source: 'cart' | 'order',
    country?: string,
    currency?: string,
    _recordId?: string,
    _amount?: number
  ): Promise<void> {
    try {
      const existingUser = await userRepository.getUserByEmail(emailLower);
      if (existingUser) {
        return;
      }

      // Check if unknown user already exists
      const [existing] = await db
        .select()
        .from(unknownUsersTable)
        .where(eq(unknownUsersTable.emailLower, emailLower))
        .limit(1);

      if (existing) {
        const updateData: Record<string, any> = {
          email,
          source,
        };
        if (country) updateData.country = country;
        if (currency) updateData.currency = currency;

        await db
          .update(unknownUsersTable)
          .set(updateData)
          .where(eq(unknownUsersTable.id, existing.id));
      } else {
        await db.insert(unknownUsersTable).values({
          id: nanoid(),
          email,
          emailLower,
          source,
          country: country || '',
          currency: currency || 'EUR',
        });
      }
    } catch (err) {
    }
  }

  private async processOrder(payload: any, metadata?: any): Promise<void> {
    const emailLower = payload.email.toLowerCase().trim();
    const countryNormalized = payload.country.toUpperCase().trim();

    const [existingOrder] = await db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.orderId, payload.orderId))
      .limit(1);

    if (existingOrder) {
      return;
    }

    let loyaltyUserId: string | undefined;
    let loyaltyUserEmail: string | undefined;
    let status: 'matched' | 'unmatched' = 'unmatched';
    let isNewsletterUser = false;

    try {
      const user = await userRepository.getUserByEmail(emailLower);
      if (user) {
        loyaltyUserId = user.id;
        loyaltyUserEmail = user.email || user.emailLower;
        status = 'matched';
        isNewsletterUser = user.userType === 'newsletter';
      }
    } catch (err) {
    }

    const orderId = nanoid();
    await db.insert(ordersTable).values({
      id: orderId,
      orderId: payload.orderId,
      email: payload.email,
      emailLower,
      totalPrice: payload.totalPrice,
      currency: payload.currency?.toUpperCase() || 'EUR',
      country: countryNormalized,
      items: payload.items || [],
      dateTime: payload.dateTime ? new Date(payload.dateTime) : new Date(),
      orderType: 'order',
      status,
    });

    if (payload.orderNumber) {
      await db
        .update(cartsTable)
        .set({
          status: 'converted',
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(cartsTable.orderNumber, payload.orderNumber),
            eq(cartsTable.status, 'active')
          )
        );
    }

    // Trigger real-time enrichment for newsletter users
    if (isNewsletterUser && status === 'matched') {
      try {
        const { newsletterOrderEnrichmentService } = await import('./newsletter-order-enrichment-service.js');
        await newsletterOrderEnrichmentService.enrichUserByEmail(emailLower);
      } catch (err) {
        // Silently ignore enrichment errors - will be picked up by scheduled job
      }
    }

    if (status === 'unmatched' && emailLower) {
      await this.upsertUnknownUser(emailLower, payload.email, 'order', countryNormalized, payload.currency?.toUpperCase() || 'EUR', orderId, payload.totalPrice);
    }
  }

  private async processReturn(payload: any, metadata?: any): Promise<void> {
    const emailLower = payload.email.toLowerCase().trim();
    const countryNormalized = payload.country.toUpperCase().trim();

    const [existingReturn] = await db
      .select()
      .from(ordersTable)
      .where(
        and(
          eq(ordersTable.orderId, payload.orderId),
          eq(ordersTable.orderType, 'return')
        )
      )
      .limit(1);

    if (existingReturn) {
      return;
    }

    let loyaltyUserId: string | undefined;
    let loyaltyUserEmail: string | undefined;
    let status: 'matched' | 'unmatched' = 'unmatched';
    let isNewsletterUser = false;

    try {
      const user = await userRepository.getUserByEmail(emailLower);
      if (user) {
        loyaltyUserId = user.id;
        loyaltyUserEmail = user.email || user.emailLower;
        status = 'matched';
        isNewsletterUser = user.userType === 'newsletter';
      }
    } catch (err) {
    }

    const returnId = nanoid();
    await db.insert(ordersTable).values({
      id: returnId,
      orderId: payload.orderId,
      email: payload.email,
      emailLower,
      totalPrice: -Math.abs(payload.totalPrice),
      currency: payload.currency?.toUpperCase() || 'EUR',
      country: countryNormalized,
      items: (payload.items || []).map((item: any) => ({
        ...item,
        price: -Math.abs(item.price)
      })),
      dateTime: payload.dateTime ? new Date(payload.dateTime) : new Date(),
      orderType: 'return',
      status,
    });

    // Trigger real-time enrichment for newsletter users (returns affect lifetime value)
    if (isNewsletterUser && status === 'matched') {
      try {
        const { newsletterOrderEnrichmentService } = await import('./newsletter-order-enrichment-service.js');
        await newsletterOrderEnrichmentService.enrichUserByEmail(emailLower);
      } catch (err) {
        // Silently ignore enrichment errors - will be picked up by scheduled job
      }
    }

    if (status === 'unmatched' && emailLower) {
      await this.upsertUnknownUser(emailLower, payload.email, 'order', countryNormalized, payload.currency?.toUpperCase() || 'EUR', returnId, Math.abs(payload.totalPrice));
    }
  }

  private async processOptOut(payload: any): Promise<void> {
    const emailLower = payload.email.toLowerCase().trim();
    const countryNormalized = payload.country ? payload.country.toUpperCase().trim() : '';

    const [existingOptOut] = await db
      .select()
      .from(optOutsTable)
      .where(eq(optOutsTable.emailLower, emailLower))
      .limit(1);

    if (existingOptOut) {
      return;
    }

    await db.insert(optOutsTable).values({
      id: nanoid(),
      email: payload.email,
      emailLower,
      country: countryNormalized,
      source: payload.source || 'pixel',
      optedOutAt: new Date(),
    });
  }

  async getStats(): Promise<QueueStats> {
    const statusCounts = await db
      .select({
        status: pixelQueueTable.status,
        count: sql<number>`count(*)::int`,
      })
      .from(pixelQueueTable)
      .groupBy(pixelQueueTable.status);

    const stats: QueueStats = {
      pending: 0,
      processing: 0,
      completed: 0,
      failed: 0,
      total: 0,
    };

    for (const row of statusCounts) {
      const s = row.status as keyof Omit<QueueStats, 'total'>;
      if (s in stats) {
        stats[s] = row.count;
      }
      stats.total += row.count;
    }

    return stats;
  }

  async getFailedItems(limit: number = 50) {
    return db
      .select()
      .from(pixelQueueTable)
      .where(eq(pixelQueueTable.status, 'failed'))
      .orderBy(sql`${pixelQueueTable.createdAt} DESC`)
      .limit(limit);
  }

  async retryFailed(): Promise<number> {
    const result = await db
      .update(pixelQueueTable)
      .set({ status: 'pending', attempts: 0 })
      .where(eq(pixelQueueTable.status, 'failed'))
      .returning();
    return result.length;
  }

  async cleanupOld(daysOld: number = 7): Promise<number> {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - daysOld);

    const result = await db
      .delete(pixelQueueTable)
      .where(
        and(
          eq(pixelQueueTable.status, 'completed'),
          lt(pixelQueueTable.createdAt, cutoff)
        )
      )
      .returning();
    return result.length;
  }
}

export const pixelQueueService = new PixelQueueService();
