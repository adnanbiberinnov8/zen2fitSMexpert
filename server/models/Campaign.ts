import mongoose from "mongoose";
import { Campaign } from "../../shared/campaign-schema.js";

const CampaignStatsSchema = new mongoose.Schema({
  processed: { type: Number, default: 0 },
  delivered: { type: Number, default: 0 },
  opens: { type: Number, default: 0 },
  unique_opens: { type: Number, default: 0 },
  clicks: { type: Number, default: 0 },
  unique_clicks: { type: Number, default: 0 },
  bounces: { type: Number, default: 0 },
  spam: { type: Number, default: 0 },
  blocks: { type: Number, default: 0 },
  deferred: { type: Number, default: 0 },
  dropped: { type: Number, default: 0 },
}, { _id: false });

const VariableMappingSchema = new mongoose.Schema({
  variable: { type: String, required: true },
  fieldPath: { type: String, required: true },
  fallback: { type: String, default: null },
}, { _id: false });

const TemplateConfigSchema = new mongoose.Schema({
  variableMappings: { type: [VariableMappingSchema], default: [] },
  defaultData: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { _id: false });

const CampaignSchema = new mongoose.Schema<Campaign>({
  _id: { type: String, required: true },
  name: { type: String, required: true },
  slug: { type: String, required: true, unique: true },
  folder: { type: String, default: '' },
  segment_id: { type: String, required: true },
  sendgrid_template_id: { type: String, required: true },
  from_email: { type: String, required: true },
  from_name: { type: String, required: true },
  subject_override: { type: String, default: null },
  category: { type: String, default: null },
  asm_group_id: { type: Number, default: null },
  ip_pool: { type: String, default: null },
  send_at: { type: Number, default: null },
  status: { 
    type: String, 
    enum: ["draft", "scheduled", "queued", "sending", "paused", "completed", "failed"],
    default: "draft"
  },
  parent_campaign_id: { type: String, default: null },
  template_config: { type: TemplateConfigSchema, default: null },
  stats: { type: CampaignStatsSchema, default: () => ({}) },
  // Job tracking fields
  total_emails: { type: Number, default: 0 },
  opt_out_count: { type: Number, default: 0 },
  sent_count: { type: Number, default: 0 },
  failed_count: { type: Number, default: 0 },
  last_processed_offset: { type: Number, default: 0 },
  last_processed_email: { type: String, default: null },
  started_at: { type: Date, default: null },
  completed_at: { type: Date, default: null },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now }
}, { _id: false }); // Disable automatic ObjectId generation

// Update the updated_at field on save
CampaignSchema.pre('save', function(next) {
  this.updated_at = new Date();
  next();
});

// Create indexes (note: slug already has unique: true which creates an index)
CampaignSchema.index({ segment_id: 1 });
CampaignSchema.index({ status: 1 });
CampaignSchema.index({ created_at: -1 });
CampaignSchema.index({ send_at: 1 });
CampaignSchema.index({ folder: 1 });
// Indexes for webhook category lookup optimization
CampaignSchema.index({ category: 1 });
CampaignSchema.index({ status: 1, updated_at: -1 });

export const CampaignModel = mongoose.model<Campaign>("Campaign", CampaignSchema);