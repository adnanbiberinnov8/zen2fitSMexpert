import mongoose from 'mongoose';
import { NewsletterUserModel, IOrderData } from '../models/NewsletterUser';
import { Order } from '../models/Order';

// Currency conversion rates to EUR (same as pixel.ts)
const CURRENCY_RATES_TO_EUR: Record<string, number> = {
  EUR: 1,
  RON: 0.20,    // 1 RON = 0.20 EUR (5 RON per EUR)
  RSD: 0.0085,  // 1 RSD = 0.0085 EUR (117 RSD per EUR)
  HRK: 0.13,    // 1 HRK = 0.13 EUR (legacy Croatian Kuna)
  HUF: 0.0025,  // 1 HUF = 0.0025 EUR (400 HUF per EUR)
  BGN: 0.51,    // 1 BGN = 0.51 EUR
};

function convertToEur(amount: number, currency: string): number {
  const rate = CURRENCY_RATES_TO_EUR[currency?.toUpperCase()] || 1;
  return amount * rate;
}

interface OrderAggregation {
  email: string;
  totalSpent: number;
  totalSpentEur: number;
  orderCount: number;
  returnCount: number;
  lastOrderDate: Date | null;
  firstOrderDate: Date | null;
  averageOrderValue: number;
  lifetimeValue: number;
  currencies: string[];
  countries: string[];
  totalItems: number;
  categories: string[];
  couponsUsed: number;
}

interface EnrichmentStats {
  processed: number;
  updated: number;
  skipped: number;
  errors: number;
  executionTimeMs: number;
}

class NewsletterOrderEnrichmentService {
  /**
   * Enrich a single newsletter user by email with their order data
   */
  async enrichUserByEmail(email: string): Promise<boolean> {
    const emailLower = email.toLowerCase().trim();

    try {
      // Check if user exists in newsletter collection
      const newsletterUser = await NewsletterUserModel.findOne({
        email: { $regex: new RegExp(`^${emailLower}$`, 'i') }
      });

      if (!newsletterUser) {
        return false;
      }

      // Aggregate orders for this email
      const orderData = await this.aggregateOrdersByEmail(emailLower);

      if (!orderData || orderData.orderCount === 0) {
        return false;
      }

      // Update the newsletter user with order data
      await NewsletterUserModel.findByIdAndUpdate(newsletterUser._id, {
        orderData: {
          totalSpent: orderData.totalSpent,
          totalSpentEur: orderData.totalSpentEur,
          orderCount: orderData.orderCount,
          lastOrderDate: orderData.lastOrderDate,
          firstOrderDate: orderData.firstOrderDate,
          averageOrderValue: orderData.averageOrderValue,
          lifetimeValue: orderData.lifetimeValue,
          currency: orderData.currencies[0] || 'EUR',
          countries: orderData.countries,
          totalItems: orderData.totalItems,
          topCategories: orderData.categories.slice(0, 5),
          couponsUsed: orderData.couponsUsed,
          enrichedAt: new Date()
        }
      });

      return true;
    } catch (error: any) {
      console.error(`[Newsletter Enrichment] Error enriching user ${emailLower}:`, error.message);
      return false;
    }
  }

  /**
   * Batch enrich all newsletter users with order data
   */
  async enrichAllNewsletterUsers(batchSize: number = 500): Promise<EnrichmentStats> {
    const startTime = Date.now();
    const stats: EnrichmentStats = {
      processed: 0,
      updated: 0,
      skipped: 0,
      errors: 0,
      executionTimeMs: 0
    };

    try {
      // Get all unique emails from orders that are newsletter users
      const newsletterEmails = await this.getNewsletterEmailsWithOrders();
      console.log(`[Newsletter Enrichment] Found ${newsletterEmails.length} newsletter users with orders`);

      // Process in batches
      for (let i = 0; i < newsletterEmails.length; i += batchSize) {
        const batch = newsletterEmails.slice(i, i + batchSize);

        for (const email of batch) {
          try {
            const enriched = await this.enrichUserByEmail(email);
            stats.processed++;

            if (enriched) {
              stats.updated++;
            } else {
              stats.skipped++;
            }
          } catch (error: any) {
            stats.errors++;
            stats.processed++;
          }
        }

        // Log progress every batch
        console.log(`[Newsletter Enrichment] Progress: ${stats.processed}/${newsletterEmails.length} (${stats.updated} updated, ${stats.errors} errors)`);
      }

    } catch (error: any) {
      console.error('[Newsletter Enrichment] Batch enrichment error:', error.message);
    }

    stats.executionTimeMs = Date.now() - startTime;
    return stats;
  }

  /**
   * Incremental enrichment: only users with new orders since last enrichment
   */
  async enrichUsersWithNewOrders(): Promise<EnrichmentStats> {
    const startTime = Date.now();
    const stats: EnrichmentStats = {
      processed: 0,
      updated: 0,
      skipped: 0,
      errors: 0,
      executionTimeMs: 0
    };

    try {
      // Find newsletter users that either:
      // 1. Have never been enriched (no orderData.enrichedAt)
      // 2. Have orders newer than their last enrichment

      // First, get all newsletter emails
      const newsletterUsers = await NewsletterUserModel.find(
        {},
        { email: 1, 'orderData.enrichedAt': 1 }
      ).lean();

      const emailToEnrichedAt = new Map<string, Date | null>();
      for (const user of newsletterUsers) {
        emailToEnrichedAt.set(
          user.email.toLowerCase(),
          user.orderData?.enrichedAt || null
        );
      }

      // Get emails that have new orders since enrichment
      const emailsToEnrich = await this.getEmailsWithNewOrders(emailToEnrichedAt);
      console.log(`[Newsletter Enrichment] Found ${emailsToEnrich.length} users needing enrichment`);

      for (const email of emailsToEnrich) {
        try {
          const enriched = await this.enrichUserByEmail(email);
          stats.processed++;

          if (enriched) {
            stats.updated++;
          } else {
            stats.skipped++;
          }
        } catch (error: any) {
          stats.errors++;
          stats.processed++;
        }
      }

    } catch (error: any) {
      console.error('[Newsletter Enrichment] Incremental enrichment error:', error.message);
    }

    stats.executionTimeMs = Date.now() - startTime;
    return stats;
  }

  /**
   * Aggregate orders for a specific email
   */
  private async aggregateOrdersByEmail(emailLower: string): Promise<OrderAggregation | null> {
    try {
      const pipeline = [
        // Match orders for this email
        { $match: { emailLower, orderType: { $in: ['order', 'return'] } } },

        // Group and aggregate
        {
          $group: {
            _id: '$emailLower',
            // Orders only (positive amounts)
            orders: {
              $push: {
                $cond: [
                  { $eq: ['$orderType', 'order'] },
                  {
                    totalPrice: '$totalPrice',
                    currency: '$currency',
                    dateTime: '$dateTime',
                    country: '$country',
                    quantity: '$quantity',
                    items: '$items',
                    coupons: '$coupons'
                  },
                  null
                ]
              }
            },
            // Returns (negative amounts for lifetime value)
            returns: {
              $push: {
                $cond: [
                  { $eq: ['$orderType', 'return'] },
                  { totalPrice: '$totalPrice', currency: '$currency' },
                  null
                ]
              }
            }
          }
        }
      ];

      const results = await Order.aggregate(pipeline);

      if (!results || results.length === 0) {
        return null;
      }

      const result = results[0];
      const orders = result.orders.filter((o: any) => o !== null);
      const returns = result.returns.filter((r: any) => r !== null);

      if (orders.length === 0) {
        return null;
      }

      // Calculate aggregated values
      let totalSpent = 0;
      let totalSpentEur = 0;
      let totalItems = 0;
      let couponsUsed = 0;
      const currencies: Record<string, number> = {};
      const countries = new Set<string>();
      const categories: Record<string, number> = {};
      let lastOrderDate: Date | null = null;
      let firstOrderDate: Date | null = null;

      for (const order of orders) {
        totalSpent += order.totalPrice;
        totalSpentEur += convertToEur(order.totalPrice, order.currency);
        totalItems += order.quantity || 0;

        // Track currency frequency
        const curr = order.currency?.toUpperCase() || 'EUR';
        currencies[curr] = (currencies[curr] || 0) + 1;

        // Track countries
        if (order.country) {
          countries.add(order.country.toUpperCase());
        }

        // Track categories from items
        if (order.items && Array.isArray(order.items)) {
          for (const item of order.items) {
            if (item.category) {
              categories[item.category] = (categories[item.category] || 0) + 1;
            }
          }
        }

        // Track coupons
        if (order.coupons && Array.isArray(order.coupons)) {
          couponsUsed += order.coupons.length;
        }

        // Track dates
        const orderDate = new Date(order.dateTime);
        if (!lastOrderDate || orderDate > lastOrderDate) {
          lastOrderDate = orderDate;
        }
        if (!firstOrderDate || orderDate < firstOrderDate) {
          firstOrderDate = orderDate;
        }
      }

      // Calculate returns for lifetime value
      let totalReturnsEur = 0;
      for (const ret of returns) {
        // Returns have negative totalPrice
        totalReturnsEur += convertToEur(Math.abs(ret.totalPrice), ret.currency);
      }

      // Get most common currency
      const sortedCurrencies = Object.entries(currencies)
        .sort((a, b) => b[1] - a[1])
        .map(([curr]) => curr);

      // Get top categories
      const sortedCategories = Object.entries(categories)
        .sort((a, b) => b[1] - a[1])
        .map(([cat]) => cat);

      const orderCount = orders.length;
      const averageOrderValue = orderCount > 0 ? totalSpentEur / orderCount : 0;
      const lifetimeValue = totalSpentEur - totalReturnsEur;

      return {
        email: emailLower,
        totalSpent: Math.round(totalSpent * 100) / 100,
        totalSpentEur: Math.round(totalSpentEur * 100) / 100,
        orderCount,
        returnCount: returns.length,
        lastOrderDate,
        firstOrderDate,
        averageOrderValue: Math.round(averageOrderValue * 100) / 100,
        lifetimeValue: Math.round(lifetimeValue * 100) / 100,
        currencies: sortedCurrencies,
        countries: Array.from(countries),
        totalItems,
        categories: sortedCategories,
        couponsUsed
      };

    } catch (error: any) {
      console.error(`[Newsletter Enrichment] Aggregation error for ${emailLower}:`, error.message);
      return null;
    }
  }

  /**
   * Get list of newsletter user emails that have orders
   */
  private async getNewsletterEmailsWithOrders(): Promise<string[]> {
    // Get all newsletter user emails
    const newsletterUsers = await NewsletterUserModel.find({}, { email: 1 }).lean();
    const newsletterEmails = new Set(
      newsletterUsers.map(u => u.email.toLowerCase())
    );

    // Get unique emails from orders
    const orderEmails = await Order.distinct('emailLower', { orderType: 'order' });

    // Return intersection
    return orderEmails.filter(email => newsletterEmails.has(email));
  }

  /**
   * Get emails that have orders newer than their last enrichment
   */
  private async getEmailsWithNewOrders(
    emailToEnrichedAt: Map<string, Date | null>
  ): Promise<string[]> {
    const emailsToEnrich: string[] = [];

    // For users never enriched, check if they have any orders
    const neverEnriched = Array.from(emailToEnrichedAt.entries())
      .filter(([_, enrichedAt]) => !enrichedAt)
      .map(([email]) => email);

    if (neverEnriched.length > 0) {
      const ordersForNeverEnriched = await Order.distinct('emailLower', {
        emailLower: { $in: neverEnriched },
        orderType: 'order'
      });
      emailsToEnrich.push(...ordersForNeverEnriched);
    }

    // For users previously enriched, check for newer orders
    const previouslyEnriched = Array.from(emailToEnrichedAt.entries())
      .filter(([_, enrichedAt]) => enrichedAt !== null);

    for (const [email, enrichedAt] of previouslyEnriched) {
      const hasNewOrders = await Order.exists({
        emailLower: email,
        orderType: 'order',
        dateTime: { $gt: enrichedAt }
      });

      if (hasNewOrders) {
        emailsToEnrich.push(email);
      }
    }

    return emailsToEnrich;
  }
}

export const newsletterOrderEnrichmentService = new NewsletterOrderEnrichmentService();
