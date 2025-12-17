import mongoose, { Schema, Document } from 'mongoose';

export interface ICsvExportJobLog {
  timestamp: Date;
  level: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

export interface ICsvExportJob extends Document {
  jobType: 'segment_csv' | 'users_csv';
  segmentId?: string;
  segmentName?: string;
  filters?: Record<string, any>;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  totalUsers: number;
  processedUsers: number;
  progress: number;
  filePath?: string;
  fileName?: string;
  fileSize?: number;
  logs: ICsvExportJobLog[];
  error?: string;
  startedAt?: Date;
  completedAt?: Date;
  expiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const CsvExportJobLogSchema: Schema = new Schema({
  timestamp: { type: Date, required: true, default: Date.now },
  level: { type: String, enum: ['info', 'success', 'warning', 'error'], required: true },
  message: { type: String, required: true },
}, { _id: false });

const CsvExportJobSchema: Schema = new Schema({
  jobType: {
    type: String,
    enum: ['segment_csv', 'users_csv'],
    required: true,
  },
  segmentId: { type: String },
  segmentName: { type: String },
  filters: { type: Schema.Types.Mixed },
  status: {
    type: String,
    enum: ['pending', 'processing', 'completed', 'failed', 'cancelled'],
    required: true,
    default: 'pending',
  },
  totalUsers: { type: Number, default: 0 },
  processedUsers: { type: Number, default: 0 },
  progress: { type: Number, default: 0, min: 0, max: 100 },
  filePath: { type: String },
  fileName: { type: String },
  fileSize: { type: Number },
  logs: { type: [CsvExportJobLogSchema], default: [] },
  error: { type: String },
  startedAt: { type: Date },
  completedAt: { type: Date },
  expiresAt: { type: Date },
}, {
  timestamps: true,
});

CsvExportJobSchema.index({ status: 1 });
CsvExportJobSchema.index({ createdAt: -1 });
CsvExportJobSchema.index({ segmentId: 1 });

export const CsvExportJob = mongoose.model<ICsvExportJob>('CsvExportJob', CsvExportJobSchema);
