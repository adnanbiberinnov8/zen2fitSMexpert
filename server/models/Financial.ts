import mongoose, { Schema, Document } from 'mongoose';
import type { Financial as FinancialType } from '@shared/schema';

export interface IFinancial extends Omit<FinancialType, '_id'>, Document {}

const FinancialSchema: Schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  totalSpent: { type: Number, default: 0 },
  averageOrderValue: { type: Number, default: 0 },
  orderCount: { type: Number, default: 0 },
  lastPurchaseDate: { type: Date },
  firstPurchaseDate: { type: Date },
  lifetimeValue: { type: Number, default: 0 },
  currency: { type: String, default: 'USD' },
}, {
  timestamps: { createdAt: false, updatedAt: true },
});

// Note: userId already has unique: true which creates an index
FinancialSchema.index({ totalSpent: -1 });
FinancialSchema.index({ lifetimeValue: -1 });

export const Financial = mongoose.model<IFinancial>('Financial', FinancialSchema);
