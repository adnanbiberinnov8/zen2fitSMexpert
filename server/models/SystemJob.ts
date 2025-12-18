import mongoose, { Schema, Document } from 'mongoose';

export interface ISystemJobLog {
  timestamp: Date;
  level: 'info' | 'success' | 'warning' | 'error';
  message: string;
  metadata?: Record<string, any>;
}

export interface ISystemJobResult {
  totalUsers?: number;
  sfUsers?: number;
  newsletterUsers?: number;
  executionTimeMs?: number;
  [key: string]: any;
}

export interface ISystemJob extends Document {
  jobType: 'all_users_v2_generation' | 'segment_recalculation' | 'data_cleanup' | 'analytics_report' | 'unified_collection_generation' | 'generate_users' | 'generate_loyalty_users' | 'generate_newsletter_users' | 'rebuild_profile_cache' | 'generate_sitefinity_newsletter' | 'optout_csv_import';
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'paused' | 'cancelled';
  scheduledFor?: Date;
  triggeredBy: 'scheduled' | 'manual';
  startedAt?: Date;
  completedAt?: Date;
  pausedAt?: Date;
  cancelledAt?: Date;
  progress: number;
  logs: ISystemJobLog[];
  result?: ISystemJobResult;
  error?: string;
  checkpoint?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

const SystemJobLogSchema: Schema = new Schema({
  timestamp: { type: Date, required: true, default: Date.now },
  level: { type: String, enum: ['info', 'success', 'warning', 'error'], required: true },
  message: { type: String, required: true },
  metadata: { type: Schema.Types.Mixed },
}, { _id: false });

const SystemJobResultSchema: Schema = new Schema({
  totalUsers: { type: Number },
  sfUsers: { type: Number },
  newsletterUsers: { type: Number },
  executionTimeMs: { type: Number },
}, { _id: false, strict: false });

const SystemJobSchema: Schema = new Schema({
  jobType: {
    type: String,
    enum: ['all_users_v2_generation', 'segment_recalculation', 'data_cleanup', 'analytics_report', 'unified_collection_generation', 'generate_users', 'generate_loyalty_users', 'generate_newsletter_users', 'rebuild_profile_cache', 'generate_sitefinity_newsletter', 'optout_csv_import'],
    required: true,
  },
  status: {
    type: String,
    enum: ['pending', 'processing', 'completed', 'failed', 'paused', 'cancelled'],
    required: true,
    default: 'pending',
  },
  scheduledFor: { type: Date },
  triggeredBy: {
    type: String,
    enum: ['scheduled', 'manual'],
    required: true,
    default: 'manual',
  },
  startedAt: { type: Date },
  completedAt: { type: Date },
  pausedAt: { type: Date },
  cancelledAt: { type: Date },
  progress: { type: Number, default: 0, min: 0, max: 100 },
  logs: { type: [SystemJobLogSchema], default: [] },
  result: { type: SystemJobResultSchema },
  error: { type: String },
  checkpoint: { type: Schema.Types.Mixed },
}, {
  timestamps: true,
});

SystemJobSchema.index({ jobType: 1 });
SystemJobSchema.index({ status: 1 });
SystemJobSchema.index({ createdAt: -1 });
SystemJobSchema.index({ scheduledFor: 1 });

export const SystemJob = mongoose.model<ISystemJob>('SystemJob', SystemJobSchema);
