import mongoose, { Schema, Document } from 'mongoose';
import { nanoid } from 'nanoid';

export interface CartItem {
  sku: string;
  name: string;
  price: number;
  quantity: number;
  category?: string;
}

export interface ICart extends Document {
  _id: string;
  orderNumber: string;
  email?: string;
  emailLower?: string;
  loyaltyUserId?: string;
  items: CartItem[];
  cartTotal: number;
  currency: string;
  country?: string;
  status: 'active' | 'converted' | 'abandoned';
  convertedOrderId?: string;
  source: string;
  metadata?: {
    userAgent?: string;
    ip?: string;
    rawPayload?: any;
  };
  createdAt: Date;
  updatedAt: Date;
  convertedAt?: Date;
}

const CartItemSchema = new Schema({
  sku: { type: String, required: true },
  name: { type: String, required: true },
  price: { type: Number, required: true },
  quantity: { type: Number, required: true },
  category: { type: String }
}, { _id: false });

const CartSchema = new Schema<ICart>({
  _id: { type: String, default: () => nanoid() },
  orderNumber: { type: String, required: true, unique: true, index: true },
  email: { type: String },
  emailLower: { type: String, index: true },
  loyaltyUserId: { type: String, index: true },
  items: { type: [CartItemSchema], default: [] },
  cartTotal: { type: Number, required: true, default: 0 },
  currency: { type: String, required: true, default: 'EUR' },
  country: { type: String },
  status: {
    type: String,
    enum: ['active', 'converted', 'abandoned'],
    default: 'active',
    index: true
  },
  convertedOrderId: { type: String },
  source: { type: String, required: true, default: 'pixel' },
  metadata: {
    userAgent: String,
    ip: String,
    rawPayload: Schema.Types.Mixed
  },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
  convertedAt: { type: Date }
}, {
  collection: 'carts',
  timestamps: false
});

// Index for finding abandoned carts
CartSchema.index({ status: 1, createdAt: -1 });

// Index for email lookups
CartSchema.index({ emailLower: 1, status: 1 });

export const Cart = mongoose.model<ICart>('Cart', CartSchema);
