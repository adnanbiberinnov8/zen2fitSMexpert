import mongoose from "mongoose";

export interface IWebhookConfig {
  _id: string;
  enabled: boolean;
  lastToggled: Date | null;
  processedCount: number;
  skippedCount: number;
  updatedAt: Date;
}

const WebhookConfigSchema = new mongoose.Schema<IWebhookConfig>({
  _id: { type: String, required: true, default: "webhook_config" }, // Single document
  enabled: { type: Boolean, default: true },
  lastToggled: { type: Date, default: null },
  processedCount: { type: Number, default: 0 },
  skippedCount: { type: Number, default: 0 },
  updatedAt: { type: Date, default: Date.now }
}, { _id: false });

export const WebhookConfigModel = mongoose.model<IWebhookConfig>("WebhookConfig", WebhookConfigSchema);
