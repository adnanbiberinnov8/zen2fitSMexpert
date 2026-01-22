import mongoose from "mongoose";
import { EmailModule, moduleTypes } from "../../shared/email-builder-schema.js";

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
  isDefault: { type: Boolean, default: false },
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
