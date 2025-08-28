import mongoose, { Schema, Document } from 'mongoose';

export interface INewsletterUser extends Document {
  _id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  source: string; // 'manual', 'import', 'api', etc.
  status: 'active' | 'unsubscribed' | 'bounced';
  tags: string[];
  customFields: Record<string, any>;
  subscriptionDate: Date;
  unsubscribeDate?: Date;
  doubleOptIn: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const NewsletterUserSchema = new Schema<INewsletterUser>({
  _id: { type: String, required: true },
  email: { type: String, required: true, unique: true, index: true },
  firstName: { type: String, default: null },
  lastName: { type: String, default: null },
  phone: { type: String, default: null },
  source: { type: String, required: true, default: 'manual' },
  status: { 
    type: String, 
    enum: ['active', 'unsubscribed', 'bounced'], 
    default: 'active',
    index: true
  },
  tags: [{ type: String }],
  customFields: { type: Schema.Types.Mixed, default: {} },
  subscriptionDate: { type: Date, required: true, default: Date.now },
  unsubscribeDate: { type: Date, default: null },
  doubleOptIn: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
}, {
  collection: 'manual_raw_contacts'
});

// Indexes for performance
NewsletterUserSchema.index({ email: 1 });
NewsletterUserSchema.index({ status: 1 });
NewsletterUserSchema.index({ source: 1 });
NewsletterUserSchema.index({ subscriptionDate: -1 });
NewsletterUserSchema.index({ tags: 1 });
NewsletterUserSchema.index({ createdAt: -1 });

// Update the updatedAt field on save
NewsletterUserSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

export const NewsletterUserModel = mongoose.model<INewsletterUser>('NewsletterUser', NewsletterUserSchema);