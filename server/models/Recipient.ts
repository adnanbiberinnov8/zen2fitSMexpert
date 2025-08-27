import mongoose from "mongoose";
import { Recipient } from "../../shared/campaign-schema.js";

const RecipientSchema = new mongoose.Schema<Recipient>({
  _id: { type: String, required: true },
  campaign_id: { type: String, required: true, index: true },
  user_id: { type: String, default: null, index: true },
  email: { type: String, required: true, index: true },
  personalization: { type: mongoose.Schema.Types.Mixed, default: {} },
  status: { 
    type: String, 
    enum: ["queued", "sent", "failed"],
    default: "queued",
    index: true
  },
  error: { type: String, default: null }
}, { _id: false }); // Disable automatic ObjectId generation

// Compound indexes for efficient queries
RecipientSchema.index({ campaign_id: 1, status: 1 });
RecipientSchema.index({ campaign_id: 1, email: 1 }, { unique: true });

export const RecipientModel = mongoose.model<Recipient>("Recipient", RecipientSchema);