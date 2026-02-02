import { PixelQueue, IPixelQueue, PixelQueueType } from '../models/PixelQueue';
import { Order } from '../models/Order';
import { Cart } from '../models/Cart';
import { OptOut } from '../models/OptOut';
import { UnknownUser } from '../models/UnknownUser';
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
    type: PixelQueueType, 
    payload: Record<string, any>,
    metadata?: { userAgent?: string; ip?: string }
  ): Promise<string> {
    const item = new PixelQueue({
      type,
      payload,
      status: 'pending',
      attempts: 0,
      metadata,
      createdAt: new Date()
    });
    await item.save();
    return (item._id as string).toString();
  }

  async processBatch(): Promise<ProcessResult> {
    const result: ProcessResult = {
      processed: 0,
      succeeded: 0,
      failed: 0,
      errors: []
    };

    const items = await PixelQueue.find({ 
      status: 'pending',
      attempts: { $lt: MAX_ATTEMPTS }
    })
      .sort({ createdAt: 1 })
      .limit(MAX_BATCH_SIZE)
      .lean();

    if (items.length === 0) {
      return result;
    }

    const itemIds = items.map(i => i._id);
    await PixelQueue.updateMany(
      { _id: { $in: itemIds } },
      { $set: { status: 'processing' }, $inc: { attempts: 1 } }
    );

    for (const item of items) {
      try {
        await this.processItem(item);
        await PixelQueue.findByIdAndUpdate(item._id, { 
          status: 'completed',
          processedAt: new Date()
        });
        result.succeeded++;
      } catch (error: any) {
        const errorMsg = error.message || 'Unknown error';
        const currentAttempts = (item.attempts || 0) + 1;
        
        if (currentAttempts >= MAX_ATTEMPTS) {
          await PixelQueue.findByIdAndUpdate(item._id, { 
            status: 'failed',
            error: errorMsg,
            processedAt: new Date()
          });
          result.failed++;
          result.errors.push(`${item.type}:${item._id}: ${errorMsg}`);
        } else {
          await PixelQueue.findByIdAndUpdate(item._id, { 
            status: 'pending',
            error: errorMsg
          });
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
    let status: 'active' | 'abandoned' = 'active';

    if (emailLower) {
      try {
        const loyaltyUser = await userRepository.getUserByEmail(emailLower);
        if (loyaltyUser && loyaltyUser.userType === 'loyalty') {
          loyaltyUserId = loyaltyUser._id;
          loyaltyUserEmail = loyaltyUser.email || loyaltyUser.emailLower;
        }
      } catch (err) {
      }
    }

    if (payload.orderNumber) {
      const existingCart = await Cart.findOne({ orderNumber: payload.orderNumber });
      if (existingCart) {
        await Cart.findByIdAndUpdate(existingCart._id, {
          email: payload.email,
          emailLower,
          loyaltyUserId,
          loyaltyUserEmail,
          items: payload.items,
          cartTotal: payload.cartTotal,
          currency: payload.currency?.toUpperCase() || 'EUR',
          country: countryNormalized,
          updatedAt: new Date()
        });
        return;
      }
    }

    const cart = new Cart({
      orderNumber: payload.orderNumber,
      email: payload.email,
      emailLower,
      loyaltyUserId,
      loyaltyUserEmail,
      items: payload.items,
      cartTotal: payload.cartTotal,
      currency: payload.currency?.toUpperCase() || 'EUR',
      country: countryNormalized,
      status,
      source: 'pixel',
      metadata: {
        userAgent: metadata?.userAgent,
        ip: metadata?.ip
      }
    });
    
    await cart.save();

    if (!loyaltyUserId && emailLower) {
      await this.upsertUnknownUser(emailLower, payload.email, 'cart', countryNormalized, payload.currency?.toUpperCase() || 'EUR', cart._id, payload.cartTotal);
    }
  }

  private async upsertUnknownUser(
    emailLower: string, 
    email: string, 
    source: 'cart' | 'order', 
    country?: string, 
    currency?: string,
    recordId?: string,
    amount?: number
  ): Promise<void> {
    try {
      const existingUser = await userRepository.getUserByEmail(emailLower);
      if (existingUser) {
        return;
      }

      const now = new Date();
      const updateData: any = {
        email,
        emailLower,
        source,
        lastSeenAt: now
      };
      
      if (country) updateData.country = country;
      if (currency) updateData.currency = currency;
      
      if (source === 'cart') {
        updateData.lastCartTotal = amount;
        if (recordId) {
          updateData.$addToSet = { cartIds: recordId };
        }
      } else {
        updateData.lastOrderTotal = amount;
        if (recordId) {
          updateData.$addToSet = { orderIds: recordId };
        }
      }

      await UnknownUser.findOneAndUpdate(
        { emailLower },
        {
          $set: {
            email,
            source,
            lastSeenAt: now,
            ...(country && { country }),
            ...(currency && { currency }),
            ...(source === 'cart' && amount !== undefined && { lastCartTotal: amount }),
            ...(source === 'order' && amount !== undefined && { lastOrderTotal: amount })
          },
          $setOnInsert: { firstSeenAt: now },
          ...(source === 'cart' && recordId && { $addToSet: { cartIds: recordId } }),
          ...(source === 'order' && recordId && { $addToSet: { orderIds: recordId } })
        },
        { upsert: true, new: true }
      );
    } catch (err) {
    }
  }

  private async processOrder(payload: any, metadata?: any): Promise<void> {
    const emailLower = payload.email.toLowerCase().trim();
    const countryNormalized = payload.country.toUpperCase().trim();

    const existingOrder = await Order.findOne({
      orderId: payload.orderId,
      source: 'pixel'
    });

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
        // Match to both loyalty AND newsletter users
        loyaltyUserId = user._id;
        loyaltyUserEmail = user.email || user.emailLower;
        status = 'matched';
        isNewsletterUser = user.userType === 'newsletter';
      }
    } catch (err) {
    }

    const order = new Order({
      orderId: payload.orderId,
      orderNumber: payload.orderNumber,
      email: payload.email,
      emailLower,
      loyaltyUserId,
      loyaltyUserEmail,
      shippingFee: payload.shippingFee,
      totalPrice: payload.totalPrice,
      discount: payload.discount || 0,
      quantity: payload.quantity,
      currency: payload.currency?.toUpperCase() || 'EUR',
      country: countryNormalized,
      items: payload.items || [],
      dateTime: payload.dateTime ? new Date(payload.dateTime) : new Date(),
      coupons: payload.coupons || [],
      source: 'pixel',
      orderType: 'order',
      status,
      metadata: {
        userAgent: metadata?.userAgent,
        ip: metadata?.ip,
        rawPayload: payload
      }
    });
    
    await order.save();

    if (payload.orderNumber) {
      await Cart.findOneAndUpdate(
        { orderNumber: payload.orderNumber, status: 'active' },
        {
          status: 'converted',
          convertedOrderId: order._id,
          convertedAt: new Date()
        }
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
      await this.upsertUnknownUser(emailLower, payload.email, 'order', countryNormalized, payload.currency?.toUpperCase() || 'EUR', order._id, payload.totalPrice);
    }
  }

  private async processReturn(payload: any, metadata?: any): Promise<void> {
    const emailLower = payload.email.toLowerCase().trim();
    const countryNormalized = payload.country.toUpperCase().trim();

    const existingReturn = await Order.findOne({
      orderId: payload.orderId,
      orderType: 'return',
      source: 'pixel'
    });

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
        // Match to both loyalty AND newsletter users
        loyaltyUserId = user._id;
        loyaltyUserEmail = user.email || user.emailLower;
        status = 'matched';
        isNewsletterUser = user.userType === 'newsletter';
      }
    } catch (err) {
    }

    const returnOrder = new Order({
      orderId: payload.orderId,
      originalOrderId: payload.originalOrderId,
      email: payload.email,
      emailLower,
      loyaltyUserId,
      loyaltyUserEmail,
      shippingFee: payload.shippingFee ? -Math.abs(payload.shippingFee) : undefined,
      totalPrice: -Math.abs(payload.totalPrice),
      discount: 0,
      quantity: payload.quantity,
      currency: payload.currency?.toUpperCase() || 'EUR',
      country: countryNormalized,
      items: (payload.items || []).map((item: any) => ({
        ...item,
        price: -Math.abs(item.price)
      })),
      dateTime: payload.dateTime ? new Date(payload.dateTime) : new Date(),
      coupons: [],
      source: 'pixel',
      orderType: 'return',
      status,
      metadata: {
        userAgent: metadata?.userAgent,
        ip: metadata?.ip,
        rawPayload: payload,
        returnReason: payload.reason
      }
    });
    
    await returnOrder.save();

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
      await this.upsertUnknownUser(emailLower, payload.email, 'order', countryNormalized, payload.currency?.toUpperCase() || 'EUR', returnOrder._id, Math.abs(payload.totalPrice));
    }
  }

  private async processOptOut(payload: any): Promise<void> {
    const emailLower = payload.email.toLowerCase().trim();
    const countryNormalized = payload.country ? payload.country.toUpperCase().trim() : '';

    const existingOptOut = await OptOut.findOne({ email: emailLower });
    if (existingOptOut) {
      return;
    }

    const optOut = new OptOut({
      email: emailLower,
      country: countryNormalized,
      source: payload.source || 'pixel',
      optedOutAt: new Date()
    });
    
    await optOut.save();
  }

  async getStats(): Promise<QueueStats> {
    const [pending, processing, completed, failed] = await Promise.all([
      PixelQueue.countDocuments({ status: 'pending' }),
      PixelQueue.countDocuments({ status: 'processing' }),
      PixelQueue.countDocuments({ status: 'completed' }),
      PixelQueue.countDocuments({ status: 'failed' })
    ]);

    return {
      pending,
      processing,
      completed,
      failed,
      total: pending + processing + completed + failed
    };
  }

  async getFailedItems(limit: number = 50): Promise<IPixelQueue[]> {
    return PixelQueue.find({ status: 'failed' })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  }

  async retryFailed(): Promise<number> {
    const result = await PixelQueue.updateMany(
      { status: 'failed' },
      { $set: { status: 'pending', attempts: 0, error: null } }
    );
    return result.modifiedCount;
  }

  async cleanupOld(daysOld: number = 7): Promise<number> {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - daysOld);
    
    const result = await PixelQueue.deleteMany({
      status: 'completed',
      processedAt: { $lt: cutoff }
    });
    return result.deletedCount;
  }
}

export const pixelQueueService = new PixelQueueService();
