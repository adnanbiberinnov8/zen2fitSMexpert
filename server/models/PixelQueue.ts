import mongoose, { Schema, Document } from 'mongoose';

export type PixelQueueStatus = 'pending' | 'processing' | 'completed' | 'failed';
export type PixelQueueType = 'cart' | 'order' | 'return' | 'optout';

export interface IPixelQueue extends Document {
  type: PixelQueueType;
  payload: Record<string, any>;
  status: PixelQueueStatus;
  error?: string;
  attempts: number;
  metadata?: {
    userAgent?: string;
    ip?: string;
  };
  createdAt: Date;
  processedAt?: Date;
}

const pixelQueueSchema = new Schema<IPixelQueue>({
  type: { 
    type: String, 
    enum: ['cart', 'order', 'return', 'optout'],
    required: true,
    index: true
  },
  payload: { 
    type: Schema.Types.Mixed, 
    required: true 
  },
  status: { 
    type: String, 
    enum: ['pending', 'processing', 'completed', 'failed'],
    default: 'pending',
    index: true
  },
  error: { type: String },
  attempts: { type: Number, default: 0 },
  metadata: {
    userAgent: { type: String },
    ip: { type: String }
  },
  createdAt: { type: Date, default: Date.now, index: true },
  processedAt: { type: Date }
}, { 
  timestamps: false,
  collection: 'pixel_queue'
});

pixelQueueSchema.index({ status: 1, createdAt: 1 });
pixelQueueSchema.index({ status: 1, type: 1 });

export const PixelQueue = mongoose.model<IPixelQueue>('PixelQueue', pixelQueueSchema);
