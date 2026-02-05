import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Order } from '../models/Order';
import { Cart } from '../models/Cart';
import { OptOut } from '../models/OptOut';
import { UnknownUser } from '../models/UnknownUser';
import { userRepository } from '../services/user-repository';
import { pixelQueueService } from '../services/pixel-queue-service';

const router = Router();

// Currency conversion rates to EUR (update periodically)
const CURRENCY_RATES_TO_EUR: Record<string, number> = {
  EUR: 1,
  RON: 0.20,    // 1 RON ≈ 0.20 EUR (5 RON per EUR)
  RSD: 0.0085,  // 1 RSD ≈ 0.0085 EUR (117 RSD per EUR)
  HRK: 0.13,    // 1 HRK ≈ 0.13 EUR (legacy Croatian Kuna)
  HUF: 0.0025,  // 1 HUF ≈ 0.0025 EUR (400 HUF per EUR)
  BGN: 0.51,    // 1 BGN ≈ 0.51 EUR
};

function convertToEur(amount: number, currency: string): number {
  const rate = CURRENCY_RATES_TO_EUR[currency.toUpperCase()] || 1;
  return amount * rate;
}

// CORS middleware for pixel routes - allows cross-origin requests from any domain
const pixelCors = (req: Request, res: Response, next: NextFunction) => {
  // Get the origin from the request
  const origin = req.headers.origin;
  
  // Allow any origin for the pixel endpoint
  if (origin) {
    res.header('Access-Control-Allow-Origin', origin);
  } else {
    res.header('Access-Control-Allow-Origin', '*');
  }
  
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, X-API-Key, Accept');
  res.header('Access-Control-Allow-Credentials', 'true');
  res.header('Access-Control-Max-Age', '86400');
  
  // Handle preflight requests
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
  country: z.string().min(2).max(3)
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
  
  // Require API key to be configured for security
  if (!validApiKey) {
    console.error('❌ PIXEL_API_KEY not configured - rejecting request. Set PIXEL_API_KEY secret in Replit.');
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

// Internal admin auth middleware - allows same-origin requests or requires admin API key
const validateInternalAccess = (req: Request, res: Response, next: Function) => {
  // Check for admin API key in header or query
  const adminKey = req.headers['x-admin-key'] || req.query.adminKey;
  const validAdminKey = process.env.ADMIN_API_KEY;
  
  // If admin key is configured and provided, validate it
  if (validAdminKey && adminKey) {
    if (adminKey === validAdminKey) {
      return next();
    }
    return res.status(401).json({ error: 'Invalid admin key' });
  }
  
  // Allow same-origin requests (internal admin UI)
  const origin = req.headers.origin;
  const referer = req.headers.referer;
  const host = req.headers.host;
  
  // Check if request is from same origin (internal)
  const isSameOrigin = !origin || // No origin = same-origin request
    (origin && host && origin.includes(host)) ||
    (referer && host && referer.includes(host));
  
  if (isSameOrigin) {
    return next();
  }
  
  // External request without valid admin key
  if (validAdminKey) {
    return res.status(401).json({ error: 'Admin key required for external access' });
  }
  
  // No admin key configured - allow access (for backwards compatibility)
  console.warn('⚠️ ADMIN_API_KEY not configured - allowing unauthenticated access to admin endpoints');
  next();
};

// POST /api/pixel/orders - Receive order from tracking pixel
router.post('/orders', validateApiKey, async (req: Request, res: Response) => {
  try {
    console.log('📦 Pixel order received:', JSON.stringify(req.body, null, 2));
    
    // Validate incoming data
    const parseResult = pixelOrderSchema.safeParse(req.body);
    if (!parseResult.success) {
      console.error('❌ Pixel order validation failed:', JSON.stringify(parseResult.error.flatten(), null, 2));
      return res.status(400).json({ 
        error: 'Validation failed', 
        details: parseResult.error.flatten() 
      });
    }
    
    const data = parseResult.data;
    const emailLower = data.email.toLowerCase().trim();
    const countryNormalized = data.country.toUpperCase().trim();
    
    // Additional validation for country
    if (countryNormalized.length < 2) {
      return res.status(400).json({ 
        error: 'Validation failed', 
        details: { country: 'Country code must be at least 2 characters' }
      });
    }
    
    // Check for duplicate order
    const existingOrder = await Order.findOne({ 
      orderId: data.orderId, 
      source: 'pixel' 
    });
    
    if (existingOrder) {
      return res.status(200).json({ 
        success: true, 
        message: 'Order already exists',
        orderId: existingOrder._id,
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
        // Match to both loyalty AND newsletter users
        loyaltyUserId = user._id;
        loyaltyUserEmail = user.email || user.emailLower;
        status = 'matched';
        isNewsletterUser = user.userType === 'newsletter';
        console.log(`✅ Order ${data.orderId} matched to ${user.userType} user ${loyaltyUserId}`);
      }
    } catch (err) {
      console.log(`ℹ️ No user found for email: ${emailLower}`);
    }
    
    // Create order record
    const order = new Order({
      orderId: data.orderId,
      orderNumber: data.orderNumber,
      email: data.email,
      emailLower,
      loyaltyUserId,
      loyaltyUserEmail,
      bbisUserId: data.bbisUserId,
      bbisOrderId: data.bbisOrderId,
      bbisStoreId: data.bbisStoreId,
      shippingFee: data.shippingFee,
      totalPrice: data.totalPrice,
      discount: data.discount,
      quantity: data.quantity,
      currency: data.currency.toUpperCase(),
      country: countryNormalized,
      items: data.items,
      billingAddress: data.billingAddress,
      shippingAddress: data.shippingAddress,
      dateTime: data.dateTime ? new Date(data.dateTime) : new Date(),
      coupons: data.coupons,
      source: 'pixel',
      orderType: 'order',
      status,
      metadata: {
        userAgent: req.headers['user-agent'],
        ip: req.ip,
        rawPayload: req.body
      }
    });
    
    await order.save();
    
    // Mark matching cart as converted - cart orderNumber should match order orderNumber
    if (data.orderNumber) {
      const cartUpdate = await Cart.findOneAndUpdate(
        { orderNumber: data.orderNumber, status: 'active' },
        { 
          status: 'converted', 
          convertedOrderId: order._id,
          convertedAt: new Date()
        }
      );
      
      if (cartUpdate) {
        console.log(`🛒 Cart ${data.orderNumber} marked as converted`);
      }
    }
    
    console.log(`📦 Order ${data.orderId} saved (${status}, ${data.totalPrice} ${data.currency})`);

    // Trigger real-time enrichment for newsletter users
    if (isNewsletterUser && status === 'matched') {
      try {
        const { newsletterOrderEnrichmentService } = await import('../services/newsletter-order-enrichment-service.js');
        await newsletterOrderEnrichmentService.enrichUserByEmail(emailLower);
        console.log(`📊 Enriched newsletter user ${emailLower} with order data`);
      } catch (err) {
        // Silently ignore enrichment errors - will be picked up by scheduled job
      }
    }

    // Upsert unknown user if unmatched
    if (status === 'unmatched') {
      try {
        const now = new Date();
        await UnknownUser.findOneAndUpdate(
          { emailLower },
          {
            $set: {
              email: data.email,
              source: 'order',
              lastSeenAt: now,
              country: countryNormalized,
              currency: data.currency.toUpperCase(),
              lastOrderTotal: data.totalPrice
            },
            $setOnInsert: { firstSeenAt: now },
            $addToSet: { orderIds: order._id }
          },
          { upsert: true }
        );
      } catch (err) {
        // Silently ignore unknown user upsert errors
      }
    }
    
    // Note: Workflows are now segment-based only.
    // The scheduled job processes segment entries every 5 minutes and triggers workflows.
    // No need to trigger workflows directly from pixel orders anymore.
    
    return res.status(201).json({
      success: true,
      orderId: order._id,
      matched: status === 'matched',
      loyaltyUserId
    });
    
  } catch (error: any) {
    // Handle duplicate key error
    if (error.code === 11000) {
      return res.status(200).json({ 
        success: true, 
        message: 'Order already exists',
        duplicate: true
      });
    }
    
    console.error('❌ Pixel order error:', error);
    return res.status(500).json({ error: 'Failed to process order' });
  }
});

// GET /api/pixel/orders - List all orders (internal admin use)
router.get('/orders', validateInternalAccess, async (req: Request, res: Response) => {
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
    
    // Build query
    const query: any = {};
    
    if (status) {
      query.status = status;
    }
    
    if (country) {
      query.country = (country as string).toUpperCase();
    }
    
    if (email) {
      // Use exact match on emailLower (indexed) instead of $regex (causes collection scan)
      query.emailLower = (email as string).toLowerCase().trim();
    }
    
    if (loyaltyOnly === 'true') {
      query.loyaltyUserId = { $exists: true, $ne: null };
    }
    
    if (startDate || endDate) {
      query.dateTime = {};
      if (startDate) {
        query.dateTime.$gte = new Date(startDate as string);
      }
      if (endDate) {
        query.dateTime.$lte = new Date(endDate as string);
      }
    }
    
    const [orders, total] = await Promise.all([
      Order.find(query)
        .sort({ dateTime: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Order.countDocuments(query)
    ]);
    
    // Get aggregate stats with EUR conversion
    const stats = await Order.aggregate([
      { $match: query },
      {
        $addFields: {
          totalPriceEur: {
            $multiply: [
              '$totalPrice',
              {
                $switch: {
                  branches: [
                    { case: { $eq: ['$currency', 'EUR'] }, then: 1 },
                    { case: { $eq: ['$currency', 'RON'] }, then: 0.20 },
                    { case: { $eq: ['$currency', 'RSD'] }, then: 0.0085 },
                    { case: { $eq: ['$currency', 'HRK'] }, then: 0.13 },
                    { case: { $eq: ['$currency', 'HUF'] }, then: 0.0025 },
                    { case: { $eq: ['$currency', 'BGN'] }, then: 0.51 }
                  ],
                  default: 1
                }
              }
            ]
          }
        }
      },
      { 
        $group: {
          _id: null,
          totalRevenue: { $sum: '$totalPriceEur' },
          totalDiscount: { $sum: '$discount' },
          totalOrders: { $sum: 1 },
          matchedOrders: { 
            $sum: { $cond: [{ $eq: ['$status', 'matched'] }, 1, 0] }
          },
          avgOrderValue: { $avg: '$totalPriceEur' }
        }
      }
    ]);
    
    return res.json({
      orders,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum)
      },
      stats: stats[0] || {
        totalRevenue: 0,
        totalDiscount: 0,
        totalOrders: 0,
        matchedOrders: 0,
        avgOrderValue: 0
      }
    });
    
  } catch (error) {
    console.error('❌ Error fetching orders:', error);
    return res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// GET /api/pixel/orders/by-user/:userId - Get orders for a specific loyalty user (internal admin use)
router.get('/orders/by-user/:userId', validateInternalAccess, async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    
    // Get user's email from MongoDB to query all orders by email
    const { MongoClient } = await import('mongodb');
    const client = new MongoClient(process.env.MONGODB_URI!);
    await client.connect();
    const usersDB = client.db('users');
    
    // Try both all_users_v2 and all_users_newsletter (using string _id)
    let user = await usersDB.collection('all_users_v2').findOne({ _id: userId as any });
    if (!user) {
      user = await usersDB.collection('all_users_newsletter').findOne({ _id: userId as any });
    }
    
    await client.close();
    
    // Query orders by BOTH loyaltyUserId AND email to catch all orders
    // This handles cases where orders may be linked to different user IDs
    let orders: any[] = [];
    
    if (user?.emailLower) {
      // Query by email (catches all orders regardless of loyaltyUserId)
      orders = await Order.find({ emailLower: user.emailLower })
        .sort({ dateTime: -1 })
        .limit(50)
        .lean();
    } else {
      // Fallback: query by loyaltyUserId only
      orders = await Order.find({ loyaltyUserId: userId })
        .sort({ dateTime: -1 })
        .limit(50)
        .lean();
    }
    
    // Calculate stats with currency conversion to EUR
    let totalSpentEur = 0;
    let totalOrders = 0;
    
    for (const order of orders) {
      const eurAmount = convertToEur(order.totalPrice, order.currency);
      totalSpentEur += eurAmount;
      totalOrders++;
    }
    
    // Add EUR-converted amount to each order for display
    const ordersWithEur = orders.map(order => ({
      ...order,
      totalPriceEur: convertToEur(order.totalPrice, order.currency)
    }));
    
    const avgOrderValue = totalOrders > 0 ? totalSpentEur / totalOrders : 0;
    
    return res.json({
      orders: ordersWithEur,
      stats: { 
        totalSpent: Math.round(totalSpentEur * 100) / 100, 
        totalOrders, 
        avgOrderValue: Math.round(avgOrderValue * 100) / 100 
      }
    });
    
  } catch (error) {
    console.error('❌ Error fetching user orders:', error);
    return res.status(500).json({ error: 'Failed to fetch user orders' });
  }
});

// GET /api/pixel/orders/by-email/:email - Get orders by email (internal admin use)
router.get('/orders/by-email/:email', validateInternalAccess, async (req: Request, res: Response) => {
  try {
    const emailLower = req.params.email.toLowerCase().trim();
    
    const orders = await Order.find({ emailLower })
      .sort({ dateTime: -1 })
      .limit(50)
      .lean();
    
    return res.json({ orders });
    
  } catch (error) {
    console.error('❌ Error fetching orders by email:', error);
    return res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// POST /api/pixel/optout - Register an opt-out from pixel
router.post('/optout', validateApiKey, async (req: Request, res: Response) => {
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
    
    const existingOptOut = await OptOut.findOne({ email: emailLower });
    
    if (existingOptOut) {
      return res.status(200).json({ 
        success: true, 
        message: 'Email already opted out',
        optOutId: existingOptOut._id,
        duplicate: true
      });
    }
    
    const optOut = new OptOut({
      email: emailLower,
      country: countryNormalized,
      source: data.source,
      optedOutAt: new Date()
    });
    
    await optOut.save();
    
    console.log(`🚫 Opt-out registered: ${emailLower} (${countryNormalized}, source: ${data.source})`);
    
    return res.status(201).json({
      success: true,
      optOutId: optOut._id,
      email: emailLower,
      country: countryNormalized,
      source: data.source
    });
    
  } catch (error: any) {
    if (error.code === 11000) {
      return res.status(200).json({ 
        success: true, 
        message: 'Email already opted out',
        duplicate: true
      });
    }
    
    console.error('❌ Pixel opt-out error:', error);
    return res.status(500).json({ error: 'Failed to process opt-out' });
  }
});

// POST /api/pixel/returns - Receive return from backend server
router.post('/returns', validateApiKey, async (req: Request, res: Response) => {
  try {
    // Validate incoming data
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
    
    // Additional validation for country
    if (countryNormalized.length < 2) {
      return res.status(400).json({ 
        error: 'Validation failed', 
        details: { country: 'Country code must be at least 2 characters' }
      });
    }
    
    // Check for duplicate return
    const existingReturn = await Order.findOne({ 
      orderId: data.orderId, 
      orderType: 'return',
      source: 'pixel' 
    });
    
    if (existingReturn) {
      return res.status(200).json({ 
        success: true, 
        message: 'Return already exists',
        returnId: existingReturn._id,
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
        // Match to both loyalty AND newsletter users
        loyaltyUserId = user._id;
        loyaltyUserEmail = user.email || user.emailLower;
        status = 'matched';
        isNewsletterUser = user.userType === 'newsletter';
        console.log(`✅ Return ${data.orderId} matched to ${user.userType} user ${loyaltyUserId}`);
      }
    } catch (err) {
      console.log(`ℹ️ No user found for email: ${emailLower}`);
    }
    
    // Create return record with NEGATIVE price
    const returnOrder = new Order({
      orderId: data.orderId,
      originalOrderId: data.originalOrderId,
      email: data.email,
      emailLower,
      loyaltyUserId,
      loyaltyUserEmail,
      bbisUserId: data.bbisUserId,
      bbisOrderId: data.bbisOrderId,
      bbisStoreId: data.bbisStoreId,
      shippingFee: data.shippingFee ? -Math.abs(data.shippingFee) : undefined,
      totalPrice: -Math.abs(data.totalPrice), // Ensure negative price for returns
      discount: 0,
      quantity: data.quantity,
      currency: data.currency.toUpperCase(),
      country: countryNormalized,
      items: data.items.map(item => ({
        ...item,
        price: -Math.abs(item.price), // Negative item prices too
        discountPrice: item.discountPrice ? -Math.abs(item.discountPrice) : undefined
      })),
      billingAddress: data.billingAddress,
      shippingAddress: data.shippingAddress,
      dateTime: data.dateTime ? new Date(data.dateTime) : new Date(),
      coupons: [],
      source: 'pixel',
      orderType: 'return',
      status,
      metadata: {
        userAgent: req.headers['user-agent'],
        ip: req.ip,
        rawPayload: req.body,
        returnReason: data.reason
      }
    });
    
    await returnOrder.save();
    
    console.log(`🔄 Return ${data.orderId} saved (${status}, -${data.totalPrice} ${data.currency}, original: ${data.originalOrderId})`);

    // Trigger real-time enrichment for newsletter users (returns affect lifetime value)
    if (isNewsletterUser && status === 'matched') {
      try {
        const { newsletterOrderEnrichmentService } = await import('../services/newsletter-order-enrichment-service.js');
        await newsletterOrderEnrichmentService.enrichUserByEmail(emailLower);
        console.log(`📊 Enriched newsletter user ${emailLower} with return data`);
      } catch (err) {
        // Silently ignore enrichment errors - will be picked up by scheduled job
      }
    }

    // Upsert unknown user if unmatched
    if (status === 'unmatched') {
      try {
        const now = new Date();
        await UnknownUser.findOneAndUpdate(
          { emailLower },
          {
            $set: {
              email: data.email,
              source: 'order',
              lastSeenAt: now,
              country: countryNormalized,
              currency: data.currency.toUpperCase(),
              lastOrderTotal: Math.abs(data.totalPrice)
            },
            $setOnInsert: { firstSeenAt: now },
            $addToSet: { orderIds: returnOrder._id }
          },
          { upsert: true }
        );
      } catch (err) {
        // Silently ignore unknown user upsert errors
      }
    }
    
    return res.status(201).json({
      success: true,
      returnId: returnOrder._id,
      orderId: data.orderId,
      originalOrderId: data.originalOrderId,
      matched: status === 'matched',
      loyaltyUserId,
      totalPrice: returnOrder.totalPrice
    });
    
  } catch (error: any) {
    // Handle duplicate key error
    if (error.code === 11000) {
      return res.status(200).json({ 
        success: true, 
        message: 'Return already exists',
        duplicate: true
      });
    }
    
    console.error('❌ Pixel return error:', error);
    return res.status(500).json({ error: 'Failed to process return' });
  }
});

// POST /api/pixel/cart - Track add to cart events (queued for batch processing)
router.post('/cart', validateApiKey, async (req: Request, res: Response) => {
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
    console.error('❌ Pixel cart queue error:', error);
    return res.status(500).json({ error: 'Failed to queue cart' });
  }
});

// GET /api/pixel/carts - List all carts (internal admin use)
router.get('/carts', validateInternalAccess, async (req: Request, res: Response) => {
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
    
    const query: any = {};
    
    if (status) {
      query.status = status;
    }
    
    if (email) {
      // Use exact match on emailLower (indexed) instead of $regex (causes collection scan)
      query.emailLower = (email as string).toLowerCase().trim();
    }
    
    const [carts, total] = await Promise.all([
      Cart.find(query)
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Cart.countDocuments(query)
    ]);
    
    // Get aggregate stats
    const stats = await Cart.aggregate([
      { $match: query },
      { 
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalValue: { $sum: '$cartTotal' }
        }
      }
    ]);
    
    const statsByStatus = stats.reduce((acc: any, s) => {
      acc[s._id] = { count: s.count, totalValue: s.totalValue };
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
    console.error('❌ Error fetching carts:', error);
    return res.status(500).json({ error: 'Failed to fetch carts' });
  }
});

// GET /api/pixel/carts/:orderNumber - Get a specific cart by orderNumber (internal admin use)
router.get('/carts/:orderNumber', validateInternalAccess, async (req: Request, res: Response) => {
  try {
    const { orderNumber } = req.params;
    
    const cart = await Cart.findOne({ orderNumber }).lean();
    
    if (!cart) {
      return res.status(404).json({ error: 'Cart not found' });
    }
    
    return res.json({ cart });
    
  } catch (error) {
    console.error('❌ Error fetching cart:', error);
    return res.status(500).json({ error: 'Failed to fetch cart' });
  }
});

// PATCH /api/pixel/carts/:cartId/status - Update cart status (admin only)
router.patch('/carts/:cartId/status', validateInternalAccess, async (req: Request, res: Response) => {
  try {
    const { cartId } = req.params;
    const { status } = req.body;
    
    if (!status || !['active', 'converted', 'abandoned'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status. Must be: active, converted, or abandoned' });
    }
    
    const updateData: any = { 
      status, 
      updatedAt: new Date() 
    };
    
    if (status === 'converted') {
      updateData.convertedAt = new Date();
    }
    
    const cart = await Cart.findByIdAndUpdate(cartId, updateData, { new: true });
    
    if (!cart) {
      return res.status(404).json({ error: 'Cart not found' });
    }
    
    console.log(`🔄 Cart ${cartId} status updated to ${status}`);
    return res.json({ 
      success: true, 
      message: `Cart status updated to ${status}`,
      cart
    });
    
  } catch (error) {
    console.error('❌ Error updating cart status:', error);
    return res.status(500).json({ error: 'Failed to update cart status' });
  }
});

// DELETE /api/pixel/carts/:cartId - Delete a cart by ID (admin only)
router.delete('/carts/:cartId', validateInternalAccess, async (req: Request, res: Response) => {
  try {
    const { cartId } = req.params;
    
    const result = await Cart.deleteOne({ _id: cartId });
    
    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Cart not found' });
    }
    
    console.log(`🗑️ Cart ${cartId} deleted`);
    return res.json({ 
      success: true, 
      message: `Cart deleted`,
      deletedCount: result.deletedCount 
    });
    
  } catch (error) {
    console.error('❌ Error deleting cart:', error);
    return res.status(500).json({ error: 'Failed to delete cart' });
  }
});

// DELETE /api/pixel/orders/:orderId - Delete an order by orderId (admin only)
router.delete('/orders/:orderId', validateApiKey, async (req: Request, res: Response) => {
  try {
    const { orderId } = req.params;
    
    const result = await Order.deleteOne({ orderId });
    
    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    
    console.log(`🗑️ Order ${orderId} deleted`);
    return res.json({ 
      success: true, 
      message: `Order ${orderId} deleted`,
      deletedCount: result.deletedCount 
    });
    
  } catch (error) {
    console.error('❌ Error deleting order:', error);
    return res.status(500).json({ error: 'Failed to delete order' });
  }
});

// GET /api/pixel/queue/stats - Get queue statistics (internal admin use)
router.get('/queue/stats', validateInternalAccess, async (req: Request, res: Response) => {
  try {
    const stats = await pixelQueueService.getStats();
    return res.json({ success: true, stats });
  } catch (error) {
    console.error('❌ Error fetching queue stats:', error);
    return res.status(500).json({ error: 'Failed to fetch queue stats' });
  }
});

// GET /api/pixel/queue/failed - Get failed queue items (internal admin use)
router.get('/queue/failed', validateInternalAccess, async (req: Request, res: Response) => {
  try {
    const limit = parseInt(req.query.limit as string) || 50;
    const items = await pixelQueueService.getFailedItems(limit);
    return res.json({ success: true, items, count: items.length });
  } catch (error) {
    console.error('❌ Error fetching failed queue items:', error);
    return res.status(500).json({ error: 'Failed to fetch failed items' });
  }
});

// POST /api/pixel/queue/retry - Retry all failed queue items (internal admin use)
router.post('/queue/retry', validateInternalAccess, async (req: Request, res: Response) => {
  try {
    const count = await pixelQueueService.retryFailed();
    console.log(`🔄 Retrying ${count} failed queue items`);
    return res.json({ success: true, retriedCount: count });
  } catch (error) {
    console.error('❌ Error retrying failed queue items:', error);
    return res.status(500).json({ error: 'Failed to retry items' });
  }
});

// POST /api/pixel/queue/cleanup - Clean up old completed items (internal admin use)
router.post('/queue/cleanup', validateInternalAccess, async (req: Request, res: Response) => {
  try {
    const daysOld = parseInt(req.query.days as string) || 7;
    const count = await pixelQueueService.cleanupOld(daysOld);
    console.log(`🧹 Cleaned up ${count} old queue items (>${daysOld} days)`);
    return res.json({ success: true, cleanedCount: count, daysOld });
  } catch (error) {
    console.error('❌ Error cleaning up queue:', error);
    return res.status(500).json({ error: 'Failed to clean up queue' });
  }
});

// POST /api/pixel/queue/process - Manually trigger queue processing (internal admin use)
router.post('/queue/process', validateInternalAccess, async (req: Request, res: Response) => {
  try {
    const result = await pixelQueueService.processBatch();
    console.log(`⚙️ Queue batch processed: ${result.succeeded} succeeded, ${result.failed} failed`);
    return res.json({ success: true, result });
  } catch (error) {
    console.error('❌ Error processing queue:', error);
    return res.status(500).json({ error: 'Failed to process queue' });
  }
});

export default router;
