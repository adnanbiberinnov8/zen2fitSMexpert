import mongoose from "mongoose";
import type { ActivityLog } from "@shared/schema";

const ActivityLogSchema = new mongoose.Schema<ActivityLog>({
  _id: { type: String, required: true },
  timestamp: { type: Date, required: true, default: Date.now },
  userId: { type: String }, // Platform user ID
  username: { type: String, required: true },
  action: { type: String, required: true },
  entityType: { type: String },
  entityId: { type: String },
  entityName: { type: String },
  details: { type: String },
  metadata: { type: Object }
}, { _id: false });

ActivityLogSchema.index({ timestamp: -1 });
ActivityLogSchema.index({ userId: 1 });
ActivityLogSchema.index({ action: 1 });
ActivityLogSchema.index({ entityType: 1 });

export const ActivityLogModel = mongoose.model<ActivityLog>("ActivityLog", ActivityLogSchema);
