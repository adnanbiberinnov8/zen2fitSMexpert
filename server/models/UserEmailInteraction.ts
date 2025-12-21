import mongoose from "mongoose";

export interface EmailInteractionEvent {
  campaignId: string;
  campaignName?: string;
  subject?: string;
  eventType: string;
  timestamp: Date;
  url?: string;
  userAgent?: string;
  ip?: string;
  sgEventId: string;
}

export interface UserEmailInteraction {
  _id: string;
  email: string;
  emailLower: string;
  
  stats: {
    totalSent: number;
    totalDelivered: number;
    totalOpens: number;
    uniqueOpens: number;
    totalClicks: number;
    uniqueClicks: number;
    bounces: number;
    spamReports: number;
    unsubscribes: number;
    blocked: number;
    dropped: number;
    deferred: number;
  };
  
  engagement: {
    openRate: number;
    clickRate: number;
    lastOpenedAt?: Date;
    lastClickedAt?: Date;
    lastDeliveredAt?: Date;
    firstInteractionAt?: Date;
    lastInteractionAt?: Date;
  };
  
  campaigns: {
    opened: string[];
    clicked: string[];
    bounced: string[];
    spamReported: string[];
  };
  
  recentEvents: EmailInteractionEvent[];
  
  metadata: {
    createdAt: Date;
    updatedAt: Date;
  };
}

const EmailInteractionEventSchema = new mongoose.Schema({
  campaignId: { type: String, required: true },
  campaignName: { type: String },
  subject: { type: String },
  eventType: { type: String, required: true },
  timestamp: { type: Date, required: true },
  url: { type: String },
  userAgent: { type: String },
  ip: { type: String },
  sgEventId: { type: String, required: true }
}, { _id: false });

const UserEmailInteractionSchema = new mongoose.Schema<UserEmailInteraction>({
  _id: { type: String, required: true },
  email: { type: String, required: true },
  emailLower: { type: String, required: true, unique: true },
  
  stats: {
    totalSent: { type: Number, default: 0 },
    totalDelivered: { type: Number, default: 0 },
    totalOpens: { type: Number, default: 0 },
    uniqueOpens: { type: Number, default: 0 },
    totalClicks: { type: Number, default: 0 },
    uniqueClicks: { type: Number, default: 0 },
    bounces: { type: Number, default: 0 },
    spamReports: { type: Number, default: 0 },
    unsubscribes: { type: Number, default: 0 },
    blocked: { type: Number, default: 0 },
    dropped: { type: Number, default: 0 },
    deferred: { type: Number, default: 0 }
  },
  
  engagement: {
    openRate: { type: Number, default: 0 },
    clickRate: { type: Number, default: 0 },
    lastOpenedAt: { type: Date },
    lastClickedAt: { type: Date },
    lastDeliveredAt: { type: Date },
    firstInteractionAt: { type: Date },
    lastInteractionAt: { type: Date }
  },
  
  campaigns: {
    opened: [{ type: String }],
    clicked: [{ type: String }],
    bounced: [{ type: String }],
    spamReported: [{ type: String }]
  },
  
  recentEvents: {
    type: [EmailInteractionEventSchema],
    default: []
  },
  
  metadata: {
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
  }
}, { _id: false });

// Explicit index for emailLower lookups (Performance Advisor recommendation)
UserEmailInteractionSchema.index({ emailLower: 1 });
UserEmailInteractionSchema.index({ 'stats.totalOpens': -1 });
UserEmailInteractionSchema.index({ 'stats.totalClicks': -1 });
UserEmailInteractionSchema.index({ 'engagement.lastOpenedAt': -1 });
UserEmailInteractionSchema.index({ 'engagement.openRate': -1 });
UserEmailInteractionSchema.index({ 'metadata.updatedAt': -1 });
UserEmailInteractionSchema.index({ 'recentEvents.sgEventId': 1 });
// Compound index for duplicate detection in webhook processing
UserEmailInteractionSchema.index({ emailLower: 1, 'recentEvents.sgEventId': 1 });

export const UserEmailInteractionModel = mongoose.model<UserEmailInteraction>(
  "UserEmailInteraction", 
  UserEmailInteractionSchema,
  "user_email_interactions"
);
