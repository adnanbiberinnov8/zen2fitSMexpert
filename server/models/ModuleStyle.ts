import mongoose from 'mongoose';

const moduleStyleSchema = new mongoose.Schema({
  moduleType: {
    type: String,
    required: true,
    enum: ['hero', 'text', 'two-column', 'product-grid', 'footer', 'spacer', 'button', 'image']
  },
  name: {
    type: String,
    required: true
  },
  label: {
    type: String,
    required: true
  },
  description: {
    type: String,
    default: ''
  },
  htmlTemplate: {
    type: String,
    required: true
  },
  previewHtml: {
    type: String,
    default: ''
  },
  isDefault: {
    type: Boolean,
    default: false
  },
  isActive: {
    type: Boolean,
    default: true
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

moduleStyleSchema.index({ moduleType: 1, name: 1 }, { unique: true });
moduleStyleSchema.index({ moduleType: 1, isActive: 1 });

moduleStyleSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

export const ModuleStyle = mongoose.model('ModuleStyle', moduleStyleSchema);
