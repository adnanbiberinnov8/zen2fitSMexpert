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

const UtmParameterSchema = new mongoose.Schema({
  key: { type: String, required: true },
  value: { type: String, default: "" },
  source: { type: String, enum: ["manual", "dynamic"], default: "manual" },
  dynamicField: { type: String }
}, { _id: false });

const LinkUtmConfigSchema = new mongoose.Schema({
  linkId: { type: String, required: true },
  linkUrl: { type: String, required: true },
  linkLabel: { type: String, default: "" },
  utmParams: { type: [UtmParameterSchema], default: [] }
}, { _id: false });

const UtmConfigSchema = new mongoose.Schema({
  enabled: { type: Boolean, default: false },
  globalUtm: {
    utm_source: { type: String, default: "" },
    utm_medium: { type: String, default: "" },
    utm_campaign: { type: String, default: "" },
    utm_content: { type: String, default: "" },
    utm_term: { type: String, default: "" }
  },
  linkUtms: { type: [LinkUtmConfigSchema], default: [] }
}, { _id: false });

// Per-language version with its own modules (for detached languages)
const LanguageVersionSchema = new mongoose.Schema({
  modules: { type: [EmailTemplateModuleSchema], default: [] },
  subject: { type: String },
  preheader: { type: String },
  isDetached: { type: Boolean, default: false }
}, { _id: false });

const EmailTemplateSchema = new mongoose.Schema<EmailTemplate>({
  _id: { type: String, required: true },
  name: { type: String, required: true },
  description: { type: String, default: "" },
  subject: { type: String, default: "" },
  preheader: { type: String, default: "" },
  modules: { type: [EmailTemplateModuleSchema], default: [] },
  languageVersions: { 
    type: Map, 
    of: LanguageVersionSchema,
    default: () => new Map()
  },
  globalConfig: { type: GlobalConfigSchema, default: () => ({}) },
  utmConfig: { type: UtmConfigSchema },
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
