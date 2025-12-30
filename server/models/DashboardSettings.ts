import mongoose from 'mongoose';

const DashboardSettingsSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  analyticsSelectedSegments: [{ type: String }],
  updatedAt: { type: Date, default: Date.now },
});

DashboardSettingsSchema.index({ key: 1 });

export const DashboardSettings = mongoose.model('DashboardSettings', DashboardSettingsSchema, 'dashboard_settings');
