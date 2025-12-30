import mongoose, { Schema, Document } from 'mongoose';

export interface ISegmentHistory extends Document {
  segmentId: string;
  segmentName: string;
  snapshotDate: Date;
  counts: {
    total: number;
    byType: {
      loyalty: number;
      newsletter: number;
      unknown: number;
    };
  };
  totalEntered24h: number;
  totalExited24h: number;
  calculatedAt: Date;
}

const SegmentHistorySchema: Schema = new Schema({
  segmentId: { type: String, required: true },
  segmentName: { type: String, required: true },
  snapshotDate: { type: Date, required: true },
  counts: {
    total: { type: Number, default: 0 },
    byType: {
      loyalty: { type: Number, default: 0 },
      newsletter: { type: Number, default: 0 },
      unknown: { type: Number, default: 0 },
    },
  },
  totalEntered24h: { type: Number, default: 0 },
  totalExited24h: { type: Number, default: 0 },
  calculatedAt: { type: Date, default: Date.now },
}, {
  timestamps: true,
});

SegmentHistorySchema.index({ segmentId: 1, snapshotDate: -1 });
SegmentHistorySchema.index({ segmentId: 1, snapshotDate: 1 }, { unique: true });
SegmentHistorySchema.index({ snapshotDate: -1 });
SegmentHistorySchema.index({ segmentName: 1 });

export const SegmentHistory = mongoose.model<ISegmentHistory>('SegmentHistory', SegmentHistorySchema);
