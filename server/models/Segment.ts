import mongoose, { Schema, Document } from 'mongoose';
import type { Segment as SegmentType } from '@shared/schema';

export interface ISegment extends Omit<SegmentType, '_id'>, Document {}

const SegmentSchema: Schema = new Schema({
  name: { type: String, required: true },
  description: { type: String },
  rules: [{
    field: { type: String, required: true },
    operator: { 
      type: String, 
      enum: ['=', '!=', '>', '>=', '<', '<=', 'in', 'not_in', 'contains', 'not_contains'],
      required: true 
    },
    value: { type: Schema.Types.Mixed, required: true },
    logicalOperator: { type: String, enum: ['AND', 'OR'] },
  }],
  userIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
  userCount: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true },
  lastCalculated: { type: Date },
}, {
  timestamps: true,
});

SegmentSchema.index({ name: 1 });
SegmentSchema.index({ isActive: 1 });

export const Segment = mongoose.model<ISegment>('Segment', SegmentSchema);
