import mongoose from "mongoose";
import { EmailModule, moduleTypes, supportedLanguages } from "../../shared/email-builder-schema.js";

const LanguageContentSchema = new mongoose.Schema({
  htmlTemplate: { type: String, default: "" },
  linkPrefix: { type: String, default: "" }
}, { _id: false });

const LanguagesSchema = new mongoose.Schema(
  Object.fromEntries(
    supportedLanguages.map(lang => [lang, { type: LanguageContentSchema, default: () => ({ htmlTemplate: "", linkPrefix: "" }) }])
  ),
  { _id: false }
);

const EmailModuleSchema = new mongoose.Schema<EmailModule>({
  _id: { type: String, required: true },
  name: { type: String, required: true },
  type: { 
    type: String, 
    enum: moduleTypes,
    required: true 
  },
  description: { type: String, default: "" },
  config: { type: mongoose.Schema.Types.Mixed, default: {} },
  htmlTemplate: { type: String, default: "" },
  languages: { type: LanguagesSchema, default: () => ({}) },
  isDefault: { type: Boolean, default: false },
  isReusable: { type: Boolean, default: false }, // If true, module is locked and managed in Module Library
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now }
}, { _id: false });

EmailModuleSchema.pre('save', function(next) {
  this.updated_at = new Date();
  next();
});

EmailModuleSchema.index({ type: 1 });
EmailModuleSchema.index({ name: 1 });
EmailModuleSchema.index({ isDefault: 1 });
EmailModuleSchema.index({ created_at: -1 });

export const EmailModuleModel = mongoose.model<EmailModule>("EmailModule", EmailModuleSchema);
