import mongoose, { Schema, Document } from 'mongoose';
import { nanoid } from 'nanoid';

export interface IUnknownUser extends Document {
  _id: string;
  email: string;
  emailLower: string;
  source: 'cart' | 'order';
  country?: string;
  currency?: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
  cartIds: string[];
  orderIds: string[];
  lastCartTotal?: number;
  lastOrderTotal?: number;
}

const UnknownUserSchema = new Schema<IUnknownUser>({
  _id: { type: String, default: () => nanoid() },
  email: { type: String, required: true },
  emailLower: { type: String, required: true, unique: true },
  source: { 
    type: String, 
    enum: ['cart', 'order'],
    required: true 
  },
  country: { type: String },
  currency: { type: String },
  firstSeenAt: { type: Date, required: true, default: Date.now },
  lastSeenAt: { type: Date, required: true, default: Date.now },
  cartIds: { type: [String], default: [] },
  orderIds: { type: [String], default: [] },
  lastCartTotal: { type: Number },
  lastOrderTotal: { type: Number }
}, {
  collection: 'unknown_users',
  timestamps: false
});

UnknownUserSchema.index({ lastSeenAt: 1 });
UnknownUserSchema.index({ source: 1 });

export const UnknownUser = mongoose.model<IUnknownUser>('UnknownUser', UnknownUserSchema);
