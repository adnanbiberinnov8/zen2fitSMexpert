import mongoose from "mongoose";
import { EmailTemplate } from "../../shared/email-builder-schema.js";

const EmailTemplateModuleSchema = new mongoose.Schema({
  moduleId: { type: String, required: true },
  instanceId: { type: String, required: true },
  config: { type: mongoose.Schema.Types.Mixed, default: {} },
  order: { type: Number, required: true }
}, { _id: false });

const GlobalConfigSchema = new mongoose.Schema({
  backgroundColor: { type: String, default: "#ffffff" },
  contentWidth: { type: String, default: "600px" },
  fontFamily: { type: String, default: "Arial, sans-serif" }
}, { _id: false });

const EmailTemplateSchema = new mongoose.Schema<EmailTemplate>({
  _id: { type: String, required: true },
  name: { type: String, required: true },
  description: { type: String, default: "" },
  subject: { type: String, default: "" },
  preheader: { type: String, default: "" },
  modules: { type: [EmailTemplateModuleSchema], default: [] },
  globalConfig: { type: GlobalConfigSchema, default: () => ({}) },
  status: { 
    type: String, 
    enum: ["draft", "published"],
    default: "draft"
  },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now }
}, { _id: false });

EmailTemplateSchema.pre('save', function(next) {
  this.updated_at = new Date();
  next();
});

EmailTemplateSchema.index({ name: 1 });
EmailTemplateSchema.index({ status: 1 });
EmailTemplateSchema.index({ created_at: -1 });

export const EmailTemplateModel = mongoose.model<EmailTemplate>("EmailTemplate", EmailTemplateSchema);
