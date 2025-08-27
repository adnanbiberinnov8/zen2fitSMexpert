import mongoose from "mongoose";
import { CampaignEvent } from "../../shared/campaign-schema.js";

const CampaignEventSchema = new mongoose.Schema<CampaignEvent>({
  _id: { type: String, required: true },
  campaign_id: { type: String, required: true, index: true },
  recipient_id: { type: String, default: null, index: true },
  type: { 
    type: String, 
    enum: ["processed", "delivered", "open", "click", "bounce", "spamreport", "blocked", "deferred", "dropped"],
    required: true,
    index: true
  },
  email: { type: String, required: true, index: true },
  ts: { type: Date, required: true, index: true },
  payload: { type: mongoose.Schema.Types.Mixed, default: {} },
  sg_event_id: { type: String, required: true, unique: true }
}, { _id: false }); // Disable automatic ObjectId generation

// Compound indexes for analytics
CampaignEventSchema.index({ campaign_id: 1, type: 1 });
CampaignEventSchema.index({ campaign_id: 1, email: 1, type: 1 });
CampaignEventSchema.index({ ts: -1 });

export const CampaignEventModel = mongoose.model<CampaignEvent>("CampaignEvent", CampaignEventSchema);