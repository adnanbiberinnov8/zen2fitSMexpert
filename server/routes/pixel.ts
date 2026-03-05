import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { db } from '../db';
import { ordersTable, cartsTable, optOutsTable, unknownUsersTable, systemSettingsTable } from '@shared/pg-schema';
import { eq, and, desc, sql, gte, lte } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { userRepository } from '../services/user-repository';
import { pixelQueueService } from '../services/pixel-queue-service';
import { isAuthenticated } from '../replit_integrations/auth';

const router = Router();

// Check if pixel is enabled (cached for 60s)
let pixelEnabledCache: { value: boolean; ts: number } | null = null;
async function isPixelEnabled(): Promise<boolean> {
  if (pixelEnabledCache && Date.now() - pixelEnabledCache.ts < 60000) {
    return pixelEnabledCache.value;
  }
  try {
    const [row] = await db
      .select()
      .from(systemSettingsTable)
      .where(eq(systemSettingsTable.key, 'pixel_enabled'))
      .limit(1);
    const enabled = row?.value !== false;
    pixelEnabledCache = { value: enabled, ts: Date.now() };
    return enabled;
  } catch {
    return true; // default enabled if table doesn't exist yet
  }
}

const requirePixelEnabled = async (req: Request, res: Response, next: NextFunction) => {
  if (!(await isPixelEnabled())) {
    return res.status(503).json({ error: 'Pixel tracking is disabled' });
  }
  next();
};

// Currency conversion rates to EUR (update periodically)
const CURRENCY_RATES_TO_EUR: Record<string, number> = {
  EUR: 1,
  RON: 0.20,    // 1 RON ~ 0.20 EUR (5 RON per EUR)
  RSD: 0.0085,  // 1 RSD ~ 0.0085 EUR (117 RSD per EUR)
  HRK: 0.13,    // 1 HRK ~ 0.13 EUR (legacy Croatian Kuna)
  HUF: 0.0025,  // 1 HUF ~ 0.0025 EUR (400 HUF per EUR)
  BGN: 0.51,    // 1 BGN ~ 0.51 EUR
};

function convertToEur(amount: number, currency: string): number {
  const rate = CURRENCY_RATES_TO_EUR[currency.toUpperCase()] || 1;
  return amount * rate;
}

// CORS middleware for pixel routes - allows cross-origin requests from any domain
const pixelCors = (req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;

  if (origin) {
    res.header('Access-Control-Allow-Origin', origin);
  } else {
    res.header('Access-Control-Allow-Origin', '*');
  }

  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, X-API-Key, Accept');
  res.header('Access-Control-Allow-Credentials', 'true');
  res.header('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  next();
};

// Apply CORS to all pixel routes
router.use(pixelCors);

// Validation schema for order items
const orderItemSchema = z.object({
  sku: z.string().default(''),
  name: z.string().default(''),
  price: z.number().min(0).default(0),
  discountPrice: z.number().min(0).optional(),
  quantity: z.number().int().min(1).default(1),
  category: z.string().optional()
});

// Validation schema for address
const addressSchema = z.object({
  address: z.string().min(1),
  city: z.string().min(1),
  zipcode: z.string().min(1),
  country: z.string().min(1)
});

// Validation schema for incoming pixel order data
const pixelOrderSchema = z.object({
  email: z.string().email(),
  orderId: z.string().min(1),
  orderNumber: z.string().optional(),
  bbisUserId: z.string().optional(),
  bbisOrderId: z.string().optional(),
  bbisStoreId: z.string().optional(),
  shippingFee: z.number().min(0).nullable().optional(),
  totalPrice: z.number().min(0),
  discount: z.number().min(0).default(0),
  quantity: z.number().int().min(1),
  currency: z.string().length(3).default('EUR'),
  country: z.string().min(2).max(3),
  items: z.array(orderItemSchema).max(100).default([]),
  billingAddress: addressSchema.optional(),
  shippingAddress: addressSchema.optional(),
  dateTime: z.string().datetime().optional(),
  coupons: z.array(z.string()).max(20).default([])
});

// Validation schema for incoming pixel cart data (add to cart)
const pixelCartSchema = z.object({
  orderNumber: z.string().optional(),
  email: z.string().email().optional(),
  items: z.array(orderItemSchema).max(100).default([]),
  cartTotal: z.number().min(0),
  currency: z.string().length(3).default('EUR'),
  country: z.string().min(2).max(3).optional()
});

// Validation schema for incoming pixel opt-out data
const pixelOptOutSchema = z.object({
  email: z.string().email(),
  country: z.string().min(2).max(3).default(''),
  source: z.string().min(1).default('pixel')
});

// Validation schema for incoming pixel return data
const pixelReturnSchema = z.object({
  email: z.string().email(),
  orderId: z.string().min(1),
  shippingFee: z.number().min(0).nullable().optional(),
  originalOrderId: z.string().min(1),
  bbisUserId: z.string().optional(),
  bbisOrderId: z.string().optional(),
  bbisStoreId: z.string().optional(),
  totalPrice: z.number().min(0),
  quantity: z.number().int().min(1),
  currency: z.string().length(3).default('EUR'),
  country: z.string().min(2).max(3),
  items: z.array(orderItemSchema).max(100).default([]),
  billingAddress: addressSchema.optional(),
  shippingAddress: addressSchema.optional(),
  dateTime: z.string().datetime().optional(),
  reason: z.string().optional()
});

// API key validation middleware for POST (order submission from external pixels)
const validateApiKey = (req: Request, res: Response, next: Function) => {
  const apiKey = req.headers['x-api-key'] || req.query.apiKey;
  const validApiKey = process.env.PIXEL_API_KEY;

  if (!validApiKey) {
    console.error('PIXEL_API_KEY not configured - rejecting request. Set PIXEL_API_KEY secret.');
    return res.status(500).json({
      error: 'Pixel API key not configured',
      message: 'Server configuration error. Please set PIXEL_API_KEY secret.'
    });
  }

  if (!apiKey) {
    return res.status(401).json({ error: 'API key required' });
  }

  if (apiKey !== validApiKey) {
    return res.status(401).json({ error: 'Invalid API key' });
  }

  next();
};


// POST /api/pixel/orders - Receive order from tracking pixel
router.post('/orders', requirePixelEnabled, validateApiKey, async (req: Request, res: Response) => {
  try {
    console.log('Pixel order received:', JSON.stringify(req.body, null, 2));

    const parseResult = pixelOrderSchema.safeParse(req.body);
    if (!parseResult.success) {
      console.error('Pixel order validation failed:', JSON.stringify(parseResult.error.flatten(), null, 2));
      return res.status(400).json({
        error: 'Validation failed',
        details: parseResult.error.flatten()
      });
    }

    const data = parseResult.data;
    const emailLower = data.email.toLowerCase().trim();
    const countryNormalized = data.country.toUpperCase().trim();

    if (countryNormalized.length < 2) {
      return res.status(400).json({
        error: 'Validation failed',
        details: { country: 'Country code must be at least 2 characters' }
      });
    }

    // Check for duplicate order
    const [existingOrder] = await db
      .select({ id: ordersTable.id })
      .from(ordersTable)
      .where(eq(ordersTable.orderId, data.orderId))
      .limit(1);

    if (existingOrder) {
      return res.status(200).json({
        success: true,
        message: 'Order already exists',
        orderId: existingOrder.id,
        duplicate: true
      });
    }

    // Try to match with loyalty or newsletter user
    let loyaltyUserId: string | undefined;
    let loyaltyUserEmail: string | undefined;
    let status: 'matched' | 'unmatched' = 'unmatched';
    let isNewsletterUser = false;

    try {
      const user = await userRepository.getUserByEmail(emailLower);
      if (user) {
        loyaltyUserId = user._id || user.id;
        loyaltyUserEmail = user.email || user.emailLower;
        status = 'matched';
        isNewsletterUser = user.userType === 'newsletter';
        console.log(`Order ${data.orderId} matched to ${user.userType} user ${loyaltyUserId}`);
      }
    } catch (err) {
      console.log(`No user found for email: ${emailLower}`);
    }

    // Create order record - store extra fields in addresses JSONB
    const orderId = nanoid();
    const [order] = await db
      .insert(ordersTable)
      .values({
        id: orderId,
        orderId: data.orderId,
        email: data.email,
        emailLower,
        totalPrice: data.totalPrice,
        currency: data.currency.toUpperCase(),
        country: countryNormalized,
        items: data.items,
        addresses: {
          billing: data.billingAddress,
          shipping: data.shippingAddress,
          loyaltyUserId,
          loyaltyUserEmail,
          orderNumber: data.orderNumber,
          bbisUserId: data.bbisUserId,
          bbisOrderId: data.bbisOrderId,
          bbisStoreId: data.bbisStoreId,
          shippingFee: data.shippingFee,
          discount: data.discount,
          quantity: data.quantity,
          coupons: data.coupons,
          source: 'pixel',
          metadata: {
            userAgent: req.headers['user-agent'],
            ip: req.ip,
          }
        },
        dateTime: data.dateTime ? new Date(data.dateTime) : new Date(),
        orderType: 'order',
        status,
      })
      .returning();

    // Mark matching cart as converted
    if (data.orderNumber) {
      const [cartUpdate] = await db
        .update(cartsTable)
        .set({
          status: 'converted',
          updatedAt: new Date(),
        })
        .where(and(
          eq(cartsTable.orderNumber, data.orderNumber),
          eq(cartsTable.status, 'active')
        ))
        .returning({ id: cartsTable.id });

      if (cartUpdate) {
        console.log(`Cart ${data.orderNumber} marked as converted`);
      }
    }

    console.log(`Order ${data.orderId} saved (${status}, ${data.totalPrice} ${data.currency})`);

    // Trigger real-time enrichment for newsletter users
    if (isNewsletterUser && status === 'matched') {
      try {
        const { newsletterOrderEnrichmentService } = await import('../services/newsletter-order-enrichment-service.js');
        await newsletterOrderEnrichmentService.enrichUserByEmail(emailLower);
        console.log(`Enriched newsletter user ${emailLower} with order data`);
      } catch (err) {
        // Silently ignore enrichment errors
      }
    }

    // Upsert unknown user if unmatched
    if (status === 'unmatched') {
      try {
        await db
          .insert(unknownUsersTable)
          .values({
            id: nanoid(),
            email: data.email,
            emailLower,
            source: 'order',
            country: countryNormalized,
            currency: data.currency.toUpperCase(),
          })
          .onConflictDoUpdate({
            target: unknownUsersTable.emailLower,
            set: {
              source: 'order',
              country: countryNormalized,
              currency: data.currency.toUpperCase(),
            },
          });
      } catch (err) {
        // Silently ignore unknown user upsert errors
      }
    }

    return res.status(201).json({
      success: true,
      orderId: order.id,
      matched: status === 'matched',
      loyaltyUserId
    });

  } catch (error: any) {
    // Handle duplicate key error
    if (error.code === '23505') {
      return res.status(200).json({
        success: true,
        message: 'Order already exists',
        duplicate: true
      });
    }

    console.error('Pixel order error:', error);
    return res.status(500).json({ error: 'Failed to process order' });
  }
});

// GET /api/pixel/orders - List all orders (internal admin use)
router.get('/orders', isAuthenticated, async (req: Request, res: Response) => {
  try {
    const {
      page = '1',
      limit = '50',
      status,
      country,
      startDate,
      endDate,
      email,
      loyaltyOnly
    } = req.query;

    const pageNum = parseInt(page as string);
    const limitNum = Math.min(parseInt(limit as string), 100);
    const skip = (pageNum - 1) * limitNum;

    const conditions: any[] = [];

    if (status) {
      conditions.push(eq(ordersTable.status, status as string));
    }

    if (country) {
      conditions.push(eq(ordersTable.country, (country as string).toUpperCase()));
    }

    if (email) {
      conditions.push(eq(ordersTable.emailLower, (email as string).toLowerCase().trim()));
    }

    if (startDate) {
      conditions.push(gte(ordersTable.dateTime, new Date(startDate as string)));
    }
    if (endDate) {
      conditions.push(lte(ordersTable.dateTime, new Date(endDate as string)));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [orders, [totalResult]] = await Promise.all([
      db
        .select()
        .from(ordersTable)
        .where(whereClause)
        .orderBy(desc(ordersTable.dateTime))
        .offset(skip)
        .limit(limitNum),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(ordersTable)
        .where(whereClause),
    ]);

    const total = totalResult.count;

    // Calculate aggregate stats with EUR conversion in JS
    let totalRevenue = 0;
    let totalDiscount = 0;
    let totalOrders = orders.length;
    let matchedOrders = 0;

    // For full stats we need to query all matching records
    const allOrders = await db
      .select({
        totalPrice: ordersTable.totalPrice,
        currency: ordersTable.currency,
        status: ordersTable.status,
      })
      .from(ordersTable)
      .where(whereClause);

    for (const o of allOrders) {
      const eurAmount = convertToEur(o.totalPrice || 0, o.currency || 'EUR');
      totalRevenue += eurAmount;
      if (o.status === 'matched') matchedOrders++;
    }
    totalOrders = allOrders.length;
    const avgOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;

    return res.json({
      orders,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      },
      stats: {
        totalRevenue,
        totalDiscount: 0,
        totalOrders,
        matchedOrders,
        avgOrderValue
      }
    });

  } catch (error) {
    console.error('Error fetching orders:', error);
    return res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// GET /api/pixel/orders/by-user/:userId - Get orders for a specific loyalty user (internal admin use)
router.get('/orders/by-user/:userId', isAuthenticated, async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;

    // Get user's email from the user repository
    let userEmail: string | undefined;
    try {
      const user = await userRepository.getUserById(userId);
      if (user) {
        userEmail = user.emailLower || user.email?.toLowerCase();
      }
    } catch (err) {
      // fallback below
    }

    let orders: any[] = [];

    if (userEmail) {
      orders = await db
        .select()
        .from(ordersTable)
        .where(eq(ordersTable.emailLower, userEmail))
        .orderBy(desc(ordersTable.dateTime))
        .limit(50);
    }

    // Calculate stats with currency conversion to EUR
    let totalSpentEur = 0;
    let totalOrderCount = 0;

    for (const order of orders) {
      const eurAmount = convertToEur(order.totalPrice || 0, order.currency || 'EUR');
      totalSpentEur += eurAmount;
      totalOrderCount++;
    }

    const ordersWithEur = orders.map(order => ({
      ...order,
      totalPriceEur: convertToEur(order.totalPrice || 0, order.currency || 'EUR')
    }));

    const avgOrderValue = totalOrderCount > 0 ? totalSpentEur / totalOrderCount : 0;

    return res.json({
      orders: ordersWithEur,
      stats: {
        totalSpent: Math.round(totalSpentEur * 100) / 100,
        totalOrders: totalOrderCount,
        avgOrderValue: Math.round(avgOrderValue * 100) / 100
      }
    });

  } catch (error) {
    console.error('Error fetching user orders:', error);
    return res.status(500).json({ error: 'Failed to fetch user orders' });
  }
});

// GET /api/pixel/orders/by-email/:email - Get orders by email (internal admin use)
router.get('/orders/by-email/:email', isAuthenticated, async (req: Request, res: Response) => {
  try {
    const emailLower = req.params.email.toLowerCase().trim();

    const orders = await db
      .select()
      .from(ordersTable)
      .where(eq(ordersTable.emailLower, emailLower))
      .orderBy(desc(ordersTable.dateTime))
      .limit(50);

    return res.json({ orders });

  } catch (error) {
    console.error('Error fetching orders by email:', error);
    return res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// POST /api/pixel/optout - Register an opt-out from pixel
router.post('/optout', requirePixelEnabled, validateApiKey, async (req: Request, res: Response) => {
  try {
    const parseResult = pixelOptOutSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: parseResult.error.flatten()
      });
    }

    const data = parseResult.data;
    const emailLower = data.email.toLowerCase().trim();
    const countryNormalized = data.country ? data.country.toUpperCase().trim() : '';

    const [existingOptOut] = await db
      .select({ id: optOutsTable.id })
      .from(optOutsTable)
      .where(eq(optOutsTable.emailLower, emailLower))
      .limit(1);

    if (existingOptOut) {
      return res.status(200).json({
        success: true,
        message: 'Email already opted out',
        optOutId: existingOptOut.id,
        duplicate: true
      });
    }

    const [optOut] = await db
      .insert(optOutsTable)
      .values({
        id: nanoid(),
        email: emailLower,
        emailLower,
        country: countryNormalized,
        source: data.source,
        optedOutAt: new Date(),
      })
      .returning();

    console.log(`Opt-out registered: ${emailLower} (${countryNormalized}, source: ${data.source})`);

    return res.status(201).json({
      success: true,
      optOutId: optOut.id,
      email: emailLower,
      country: countryNormalized,
      source: data.source
    });

  } catch (error: any) {
    if (error.code === '23505') {
      return res.status(200).json({
        success: true,
        message: 'Email already opted out',
        duplicate: true
      });
    }

    console.error('Pixel opt-out error:', error);
    return res.status(500).json({ error: 'Failed to process opt-out' });
  }
});

// POST /api/pixel/returns - Receive return from backend server
router.post('/returns', requirePixelEnabled, validateApiKey, async (req: Request, res: Response) => {
  try {
    const parseResult = pixelReturnSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: parseResult.error.flatten()
      });
    }

    const data = parseResult.data;
    const emailLower = data.email.toLowerCase().trim();
    const countryNormalized = data.country.toUpperCase().trim();

    if (countryNormalized.length < 2) {
      return res.status(400).json({
        error: 'Validation failed',
        details: { country: 'Country code must be at least 2 characters' }
      });
    }

    // Check for duplicate return
    const [existingReturn] = await db
      .select({ id: ordersTable.id })
      .from(ordersTable)
      .where(and(
        eq(ordersTable.orderId, data.orderId),
        eq(ordersTable.orderType, 'return')
      ))
      .limit(1);

    if (existingReturn) {
      return res.status(200).json({
        success: true,
        message: 'Return already exists',
        returnId: existingReturn.id,
        duplicate: true
      });
    }

    // Try to match with loyalty or newsletter user
    let loyaltyUserId: string | undefined;
    let loyaltyUserEmail: string | undefined;
    let matchStatus: 'matched' | 'unmatched' = 'unmatched';
    let isNewsletterUser = false;

    try {
      const user = await userRepository.getUserByEmail(emailLower);
      if (user) {
        loyaltyUserId = user._id || user.id;
        loyaltyUserEmail = user.email || user.emailLower;
        matchStatus = 'matched';
        isNewsletterUser = user.userType === 'newsletter';
        console.log(`Return ${data.orderId} matched to ${user.userType} user ${loyaltyUserId}`);
      }
    } catch (err) {
      console.log(`No user found for email: ${emailLower}`);
    }

    // Create return record with NEGATIVE price
    const returnId = nanoid();
    const [returnOrder] = await db
      .insert(ordersTable)
      .values({
        id: returnId,
        orderId: data.orderId,
        email: data.email,
        emailLower,
        totalPrice: -Math.abs(data.totalPrice),
        currency: data.currency.toUpperCase(),
        country: countryNormalized,
        items: data.items.map(item => ({
          ...item,
          price: -Math.abs(item.price),
          discountPrice: item.discountPrice ? -Math.abs(item.discountPrice) : undefined
        })),
        addresses: {
          billing: data.billingAddress,
          shipping: data.shippingAddress,
          loyaltyUserId,
          loyaltyUserEmail,
          originalOrderId: data.originalOrderId,
          bbisUserId: data.bbisUserId,
          bbisOrderId: data.bbisOrderId,
          bbisStoreId: data.bbisStoreId,
          shippingFee: data.shippingFee ? -Math.abs(data.shippingFee) : undefined,
          quantity: data.quantity,
          source: 'pixel',
          metadata: {
            userAgent: req.headers['user-agent'],
            ip: req.ip,
            returnReason: data.reason
          }
        },
        dateTime: data.dateTime ? new Date(data.dateTime) : new Date(),
        orderType: 'return',
        status: matchStatus,
      })
      .returning();

    console.log(`Return ${data.orderId} saved (${matchStatus}, -${data.totalPrice} ${data.currency}, original: ${data.originalOrderId})`);

    // Trigger real-time enrichment for newsletter users
    if (isNewsletterUser && matchStatus === 'matched') {
      try {
        const { newsletterOrderEnrichmentService } = await import('../services/newsletter-order-enrichment-service.js');
        await newsletterOrderEnrichmentService.enrichUserByEmail(emailLower);
        console.log(`Enriched newsletter user ${emailLower} with return data`);
      } catch (err) {
        // Silently ignore enrichment errors
      }
    }

    // Upsert unknown user if unmatched
    if (matchStatus === 'unmatched') {
      try {
        await db
          .insert(unknownUsersTable)
          .values({
            id: nanoid(),
            email: data.email,
            emailLower,
            source: 'order',
            country: countryNormalized,
            currency: data.currency.toUpperCase(),
          })
          .onConflictDoUpdate({
            target: unknownUsersTable.emailLower,
            set: {
              source: 'order',
              country: countryNormalized,
              currency: data.currency.toUpperCase(),
            },
          });
      } catch (err) {
        // Silently ignore unknown user upsert errors
      }
    }

    return res.status(201).json({
      success: true,
      returnId: returnOrder.id,
      orderId: data.orderId,
      originalOrderId: data.originalOrderId,
      matched: matchStatus === 'matched',
      loyaltyUserId,
      totalPrice: returnOrder.totalPrice
    });

  } catch (error: any) {
    if (error.code === '23505') {
      return res.status(200).json({
        success: true,
        message: 'Return already exists',
        duplicate: true
      });
    }

    console.error('Pixel return error:', error);
    return res.status(500).json({ error: 'Failed to process return' });
  }
});

// POST /api/pixel/cart - Track add to cart events (queued for batch processing)
router.post('/cart', requirePixelEnabled, validateApiKey, async (req: Request, res: Response) => {
  try {
    const parseResult = pixelCartSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: parseResult.error.flatten()
      });
    }

    const data = parseResult.data;

    // Enqueue for batch processing - fast response to client
    const queueId = await pixelQueueService.enqueue('cart', data, {
      userAgent: req.headers['user-agent'] as string,
      ip: req.ip
    });

    return res.status(202).json({
      success: true,
      queued: true,
      queueId,
      orderNumber: data.orderNumber,
      itemCount: data.items.length,
      cartTotal: data.cartTotal
    });

  } catch (error: any) {
    console.error('Pixel cart queue error:', error);
    return res.status(500).json({ error: 'Failed to queue cart' });
  }
});

// GET /api/pixel/carts - List all carts (internal admin use)
router.get('/carts', isAuthenticated, async (req: Request, res: Response) => {
  try {
    const {
      page = '1',
      limit = '50',
      status,
      email
    } = req.query;

    const pageNum = parseInt(page as string);
    const limitNum = Math.min(parseInt(limit as string), 100);
    const skip = (pageNum - 1) * limitNum;

    const conditions: any[] = [];

    if (status) {
      conditions.push(eq(cartsTable.status, status as string));
    }

    if (email) {
      conditions.push(eq(cartsTable.emailLower, (email as string).toLowerCase().trim()));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [carts, [totalResult]] = await Promise.all([
      db
        .select()
        .from(cartsTable)
        .where(whereClause)
        .orderBy(desc(cartsTable.updatedAt))
        .offset(skip)
        .limit(limitNum),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(cartsTable)
        .where(whereClause),
    ]);

    const total = totalResult.count;

    // Get aggregate stats by status
    const statsRows = await db
      .select({
        status: cartsTable.status,
        count: sql<number>`count(*)::int`,
        totalValue: sql<number>`coalesce(sum(${cartsTable.cartTotal}), 0)`,
      })
      .from(cartsTable)
      .where(whereClause)
      .groupBy(cartsTable.status);

    const statsByStatus = statsRows.reduce((acc: any, s) => {
      acc[s.status || 'unknown'] = { count: s.count, totalValue: s.totalValue };
      return acc;
    }, {});

    return res.json({
      carts,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      },
      stats: statsByStatus
    });

  } catch (error) {
    console.error('Error fetching carts:', error);
    return res.status(500).json({ error: 'Failed to fetch carts' });
  }
});

// GET /api/pixel/carts/:orderNumber - Get a specific cart by orderNumber (internal admin use)
router.get('/carts/:orderNumber', isAuthenticated, async (req: Request, res: Response) => {
  try {
    const { orderNumber } = req.params;

    const [cart] = await db
      .select()
      .from(cartsTable)
      .where(eq(cartsTable.orderNumber, orderNumber))
      .limit(1);

    if (!cart) {
      return res.status(404).json({ error: 'Cart not found' });
    }

    return res.json({ cart });

  } catch (error) {
    console.error('Error fetching cart:', error);
    return res.status(500).json({ error: 'Failed to fetch cart' });
  }
});

// PATCH /api/pixel/carts/:cartId/status - Update cart status (admin only)
router.patch('/carts/:cartId/status', isAuthenticated, async (req: Request, res: Response) => {
  try {
    const { cartId } = req.params;
    const { status } = req.body;

    if (!status || !['active', 'converted', 'abandoned'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status. Must be: active, converted, or abandoned' });
    }

    const [cart] = await db
      .update(cartsTable)
      .set({
        status,
        updatedAt: new Date(),
      })
      .where(eq(cartsTable.id, cartId))
      .returning();

    if (!cart) {
      return res.status(404).json({ error: 'Cart not found' });
    }

    console.log(`Cart ${cartId} status updated to ${status}`);
    return res.json({
      success: true,
      message: `Cart status updated to ${status}`,
      cart
    });

  } catch (error) {
    console.error('Error updating cart status:', error);
    return res.status(500).json({ error: 'Failed to update cart status' });
  }
});

// DELETE /api/pixel/carts/:cartId - Delete a cart by ID (admin only)
router.delete('/carts/:cartId', isAuthenticated, async (req: Request, res: Response) => {
  try {
    const { cartId } = req.params;

    const result = await db
      .delete(cartsTable)
      .where(eq(cartsTable.id, cartId))
      .returning({ id: cartsTable.id });

    if (result.length === 0) {
      return res.status(404).json({ error: 'Cart not found' });
    }

    console.log(`Cart ${cartId} deleted`);
    return res.json({
      success: true,
      message: `Cart deleted`,
      deletedCount: result.length
    });

  } catch (error) {
    console.error('Error deleting cart:', error);
    return res.status(500).json({ error: 'Failed to delete cart' });
  }
});

// DELETE /api/pixel/orders/:orderId - Delete an order by orderId (admin only)
router.delete('/orders/:orderId', validateApiKey, async (req: Request, res: Response) => {
  try {
    const { orderId } = req.params;

    const result = await db
      .delete(ordersTable)
      .where(eq(ordersTable.orderId, orderId))
      .returning({ id: ordersTable.id });

    if (result.length === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }

    console.log(`Order ${orderId} deleted`);
    return res.json({
      success: true,
      message: `Order ${orderId} deleted`,
      deletedCount: result.length
    });

  } catch (error) {
    console.error('Error deleting order:', error);
    return res.status(500).json({ error: 'Failed to delete order' });
  }
});

// GET /api/pixel/queue/stats - Get queue statistics (internal admin use)
router.get('/queue/stats', isAuthenticated, async (req: Request, res: Response) => {
  try {
    const stats = await pixelQueueService.getStats();
    return res.json({ success: true, stats });
  } catch (error) {
    console.error('Error fetching queue stats:', error);
    return res.status(500).json({ error: 'Failed to fetch queue stats' });
  }
});

// GET /api/pixel/queue/failed - Get failed queue items (internal admin use)
router.get('/queue/failed', isAuthenticated, async (req: Request, res: Response) => {
  try {
    const limit = parseInt(req.query.limit as string) || 50;
    const items = await pixelQueueService.getFailedItems(limit);
    return res.json({ success: true, items, count: items.length });
  } catch (error) {
    console.error('Error fetching failed queue items:', error);
    return res.status(500).json({ error: 'Failed to fetch failed items' });
  }
});

// POST /api/pixel/queue/retry - Retry all failed queue items (internal admin use)
router.post('/queue/retry', isAuthenticated, async (req: Request, res: Response) => {
  try {
    const count = await pixelQueueService.retryFailed();
    console.log(`Retrying ${count} failed queue items`);
    return res.json({ success: true, retriedCount: count });
  } catch (error) {
    console.error('Error retrying failed queue items:', error);
    return res.status(500).json({ error: 'Failed to retry items' });
  }
});

// POST /api/pixel/queue/cleanup - Clean up old completed items (internal admin use)
router.post('/queue/cleanup', isAuthenticated, async (req: Request, res: Response) => {
  try {
    const daysOld = parseInt(req.query.days as string) || 7;
    const count = await pixelQueueService.cleanupOld(daysOld);
    console.log(`Cleaned up ${count} old queue items (>${daysOld} days)`);
    return res.json({ success: true, cleanedCount: count, daysOld });
  } catch (error) {
    console.error('Error cleaning up queue:', error);
    return res.status(500).json({ error: 'Failed to clean up queue' });
  }
});

// POST /api/pixel/queue/process - Manually trigger queue processing (internal admin use)
router.post('/queue/process', isAuthenticated, async (req: Request, res: Response) => {
  try {
    const result = await pixelQueueService.processBatch();
    console.log(`Queue batch processed: ${result.succeeded} succeeded, ${result.failed} failed`);
    return res.json({ success: true, result });
  } catch (error) {
    console.error('Error processing queue:', error);
    return res.status(500).json({ error: 'Failed to process queue' });
  }
});

export default router;
