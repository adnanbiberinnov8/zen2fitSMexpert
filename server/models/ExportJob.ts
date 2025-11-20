import mongoose, { Schema, Document } from 'mongoose';
import type { ExportJob as ExportJobType } from '@shared/schema';

export interface IExportJob extends Omit<ExportJobType, '_id'>, Document {}

const ExportJobLogSchema: Schema = new Schema({
  timestamp: { type: Date, required: true, default: Date.now },
  level: { type: String, enum: ['info', 'success', 'warning', 'error'], required: true },
  message: { type: String, required: true },
  contactEmail: { type: String },
  contactId: { type: String },
  error: { type: String },
}, { _id: false });

const FailedContactSchema: Schema = new Schema({
  userId: { type: String, required: true },
  email: { type: String, required: true },
  error: { type: String, required: true },
}, { _id: false });

const ExportJobSchema: Schema = new Schema({
  segmentId: { type: String, required: true },
  segmentName: { type: String, required: true },
  status: { 
    type: String, 
    enum: ['pending', 'processing', 'completed', 'failed', 'partial', 'paused', 'cancelled'],
    required: true,
    default: 'pending'
  },
  currentPhase: {
    type: String,
    enum: ['sync', 'tag', 'completed'],
    default: 'sync'
  },
  totalContacts: { type: Number, default: 0 },
  processedContacts: { type: Number, default: 0 },
  successfulContacts: { type: Number, default: 0 },
  failedContacts: { type: Number, default: 0 },
  progress: { type: Number, default: 0, min: 0, max: 100 },
  syncedContactIds: { type: [String], default: [] },
  logs: { type: [ExportJobLogSchema], default: [] },
  failedContactDetails: { type: [FailedContactSchema], default: [] },
  startedAt: { type: Date },
  completedAt: { type: Date },
  pausedAt: { type: Date },
  cancelledAt: { type: Date },
  checkpoint: { type: Schema.Types.Mixed },
}, {
  timestamps: true,
});

ExportJobSchema.index({ segmentId: 1 });
ExportJobSchema.index({ status: 1 });
ExportJobSchema.index({ createdAt: -1 });

export const ExportJob = mongoose.model<IExportJob>('ExportJob', ExportJobSchema);
