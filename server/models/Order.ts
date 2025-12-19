import mongoose, { Schema, Document } from 'mongoose';
import { nanoid } from 'nanoid';

export interface OrderItem {
  sku: string;
  name: string;
  price: number;
  quantity: number;
  category?: string;
}

export interface IOrder extends Document {
  _id: string;
  orderId: string;
  orderNumber?: string;
  email: string;
  emailLower: string;
  loyaltyUserId?: string;
  loyaltyUserEmail?: string;
  shippingFee?: number;
  totalPrice: number;
  discount: number;
  quantity: number;
  currency: string;
  country: string;
  items: OrderItem[];
  dateTime: Date;
  coupons: string[];
  source: string;
  orderType: 'order' | 'return';
  originalOrderId?: string;
  status: 'received' | 'matched' | 'unmatched';
  metadata?: {
    userAgent?: string;
    ip?: string;
    rawPayload?: any;
  };
  createdAt: Date;
}

const OrderItemSchema = new Schema({
  sku: { type: String, required: true },
  name: { type: String, required: true },
  price: { type: Number, required: true },
  quantity: { type: Number, required: true },
  category: { type: String }
}, { _id: false });

const OrderSchema = new Schema<IOrder>({
  _id: { type: String, default: () => nanoid() },
  orderId: { type: String, required: true, index: true },
  orderNumber: { type: String, index: true },
  email: { type: String, required: true },
  emailLower: { type: String, required: true, index: true },
  loyaltyUserId: { type: String, index: true },
  loyaltyUserEmail: { type: String },
  shippingFee: { type: Number },
  totalPrice: { type: Number, required: true },
  discount: { type: Number, default: 0 },
  quantity: { type: Number, required: true },
  currency: { type: String, required: true, default: 'EUR' },
  country: { type: String, required: true },
  items: { type: [OrderItemSchema], default: [] },
  dateTime: { type: Date, required: true },
  coupons: { type: [String], default: [] },
  source: { type: String, required: true, default: 'pixel' },
  orderType: {
    type: String,
    enum: ['order', 'return'],
    default: 'order'
  },
  originalOrderId: { type: String, index: true },
  status: { 
    type: String, 
    enum: ['received', 'matched', 'unmatched'],
    default: 'received'
  },
  metadata: {
    userAgent: String,
    ip: String,
    rawPayload: Schema.Types.Mixed
  },
  createdAt: { type: Date, default: Date.now }
}, {
  collection: 'orders',
  timestamps: false
});

// Compound unique index to prevent duplicate orders from same source
OrderSchema.index({ orderId: 1, source: 1 }, { unique: true });

// Index for date range queries
OrderSchema.index({ dateTime: -1 });

// Index for loyalty user lookup
OrderSchema.index({ loyaltyUserId: 1, dateTime: -1 });

export const Order = mongoose.model<IOrder>('Order', OrderSchema);
