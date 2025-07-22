import mongoose, { Schema, Document } from 'mongoose';
import type { ProfileHistory as ProfileHistoryType } from '@shared/schema';

export interface IProfileHistory extends Omit<ProfileHistoryType, '_id'>, Document {}

const ProfileHistorySchema: Schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  field: { type: String, required: true },
  oldValue: { type: Schema.Types.Mixed },
  newValue: { type: Schema.Types.Mixed },
  changeType: { 
    type: String, 
    enum: ['create', 'update', 'delete'],
    required: true 
  },
  timestamp: { type: Date, required: true, default: Date.now },
  source: { type: String },
});

ProfileHistorySchema.index({ userId: 1, timestamp: -1 });
ProfileHistorySchema.index({ timestamp: -1 });

// TTL index for 3-year retention
ProfileHistorySchema.index({ timestamp: 1 }, { expireAfterSeconds: 94608000 }); // 3 years

export const ProfileHistory = mongoose.model<IProfileHistory>('ProfileHistory', ProfileHistorySchema);
