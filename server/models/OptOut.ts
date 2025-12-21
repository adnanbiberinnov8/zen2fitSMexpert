import mongoose, { Schema, Document } from 'mongoose';

export interface IOptOut extends Document {
  email: string;
  country: string;
  source: string;
  optedOutAt: Date;
}

const OptOutSchema: Schema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  country: { type: String, default: '' },
  source: { type: String, required: true },
  optedOutAt: { type: Date, required: true, default: Date.now },
}, {
  timestamps: true,
});

// Explicit index for email lookups (Performance Advisor recommendation)
OptOutSchema.index({ email: 1 });
OptOutSchema.index({ country: 1 });
OptOutSchema.index({ source: 1 });
OptOutSchema.index({ optedOutAt: -1 });

export const OptOut = mongoose.model<IOptOut>('OptOut', OptOutSchema);
