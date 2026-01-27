import mongoose, { Schema, Document } from 'mongoose';

export interface ITestEmailChunk extends Document {
  _id: string;
  emails: string[];
  label?: string;
  lastUsedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const TestEmailChunkSchema = new Schema<ITestEmailChunk>({
  _id: { type: String, required: true },
  emails: { type: [String], required: true },
  label: { type: String },
  lastUsedAt: { type: Date, default: Date.now },
}, {
  timestamps: true,
  _id: false,
});

TestEmailChunkSchema.index({ lastUsedAt: -1 });

export const TestEmailChunk = mongoose.model<ITestEmailChunk>('TestEmailChunk', TestEmailChunkSchema);
