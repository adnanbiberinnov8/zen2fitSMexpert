import mongoose, { Schema, Document } from 'mongoose';
import type { Purchase as PurchaseType } from '@shared/schema';

export interface IPurchase extends Omit<PurchaseType, '_id'>, Document {}

const PurchaseSchema: Schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  orderId: { type: String, required: true },
  products: [{
    productId: { type: String, required: true },
    name: { type: String, required: true },
    category: { type: String, required: true },
    price: { type: Number, required: true },
    quantity: { type: Number, required: true },
  }],
  totalAmount: { type: Number, required: true },
  currency: { type: String, default: 'USD' },
  status: { 
    type: String, 
    enum: ['pending', 'completed', 'cancelled', 'refunded'],
    default: 'pending'
  },
  paymentMethod: { type: String },
  shippingAddress: {
    street: { type: String },
    city: { type: String },
    state: { type: String },
    zipCode: { type: String },
    country: { type: String },
  },
  purchaseDate: { type: Date, required: true },
});

PurchaseSchema.index({ userId: 1, purchaseDate: -1 });
PurchaseSchema.index({ orderId: 1 });
PurchaseSchema.index({ status: 1 });

export const Purchase = mongoose.model<IPurchase>('Purchase', PurchaseSchema);
