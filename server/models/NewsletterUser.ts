import mongoose, { Schema, Document } from 'mongoose';

export interface IOrderData {
  totalSpent: number;           // Sum of all orders (original currency)
  totalSpentEur: number;        // Normalized to EUR
  orderCount: number;           // Total orders
  lastOrderDate: Date;          // Most recent order
  firstOrderDate: Date;         // First order
  averageOrderValue: number;    // totalSpent / orderCount
  lifetimeValue: number;        // With returns factored in
  currency: string;             // Most common currency
  countries: string[];          // Countries where orders placed
  totalItems: number;           // Sum of quantities
  topCategories: string[];      // Most purchased categories (top 5)
  couponsUsed: number;          // Engagement metric
  enrichedAt: Date;             // Last enrichment timestamp
}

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
  orderData?: IOrderData;       // Order/purchase data for segmentation
  createdAt: Date;
  updatedAt: Date;
}

const OrderDataSchema = new Schema({
  totalSpent: { type: Number, default: 0 },
  totalSpentEur: { type: Number, default: 0 },
  orderCount: { type: Number, default: 0 },
  lastOrderDate: { type: Date },
  firstOrderDate: { type: Date },
  averageOrderValue: { type: Number, default: 0 },
  lifetimeValue: { type: Number, default: 0 },
  currency: { type: String },
  countries: [{ type: String }],
  totalItems: { type: Number, default: 0 },
  topCategories: [{ type: String }],
  couponsUsed: { type: Number, default: 0 },
  enrichedAt: { type: Date }
}, { _id: false });

const NewsletterUserSchema = new Schema<INewsletterUser>({
  _id: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  firstName: { type: String, default: null },
  lastName: { type: String, default: null },
  phone: { type: String, default: null },
  source: { type: String, required: true, default: 'manual' },
  status: {
    type: String,
    enum: ['active', 'unsubscribed', 'bounced'],
    default: 'active'
  },
  tags: [{ type: String }],
  customFields: { type: Schema.Types.Mixed, default: {} },
  subscriptionDate: { type: Date, required: true, default: Date.now },
  unsubscribeDate: { type: Date, default: null },
  doubleOptIn: { type: Boolean, default: false },
  orderData: { type: OrderDataSchema, default: null },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
}, {
  collection: 'manual_raw_contacts'
});

// Indexes for performance (note: email already has unique: true which creates an index)
NewsletterUserSchema.index({ status: 1 });
NewsletterUserSchema.index({ source: 1 });
NewsletterUserSchema.index({ subscriptionDate: -1 });
NewsletterUserSchema.index({ tags: 1 });
NewsletterUserSchema.index({ createdAt: -1 });

// Indexes for order data segmentation
NewsletterUserSchema.index({ 'orderData.totalSpentEur': 1 });
NewsletterUserSchema.index({ 'orderData.orderCount': 1 });
NewsletterUserSchema.index({ 'orderData.lastOrderDate': -1 });
NewsletterUserSchema.index({ 'orderData.lifetimeValue': 1 });
NewsletterUserSchema.index({ 'orderData.enrichedAt': 1 });

// Update the updatedAt field on save
NewsletterUserSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

export const NewsletterUserModel = mongoose.model<INewsletterUser>('NewsletterUser', NewsletterUserSchema);