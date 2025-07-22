import mongoose, { Schema, Document } from 'mongoose';
import type { User as UserType } from '@shared/schema';

export interface IUser extends Omit<UserType, '_id'>, Document {}

const UserSchema: Schema = new Schema({
  username: { type: String, required: true },
  email: { type: String, required: true },
  firstName: { type: String },
  lastName: { type: String },
  phone: { type: String },
  dateOfBirth: { type: Date },
  address: {
    street: { type: String },
    city: { type: String },
    state: { type: String },
    zipCode: { type: String },
    country: { type: String },
  },
  preferences: {
    categories: [{ type: String }],
    newsletter: { type: Boolean, default: true },
    marketing: { type: Boolean, default: false },
  },
  metadata: {
    originalSFId: { type: String },
    syncedAt: { type: Date },
    source: { type: String }
  }
}, {
  timestamps: true,
});

UserSchema.index({ email: 1 });
UserSchema.index({ username: 1 });

export const User = mongoose.model<IUser>('User', UserSchema);
