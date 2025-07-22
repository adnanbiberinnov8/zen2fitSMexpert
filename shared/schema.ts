import { z } from "zod";

// User schema and types
export const userSchema = z.object({
  _id: z.string().optional(),
  username: z.string().min(1),
  email: z.string().email(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  phone: z.string().optional(),
  dateOfBirth: z.date().optional(),
  address: z.object({
    street: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    zipCode: z.string().optional(),
    country: z.string().optional(),
  }).optional(),
  preferences: z.object({
    categories: z.array(z.string()).optional(),
    newsletter: z.boolean().optional(),
    marketing: z.boolean().optional(),
  }).optional(),
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
  // Raw data from source collections
  rawData: z.object({
    source: z.string().optional(), // 'sf_users', 'manual_contacts'
    sfUserData: z.record(z.any()).optional(), // Raw SF user data
    sfUserProfile: z.record(z.any()).optional(), // Raw SF user profile data
    sfSitefinityProfile: z.record(z.any()).optional(), // Raw Sitefinity profile data (phone, country, etc.)
    manualContactData: z.record(z.any()).optional(), // Raw manual contact data
  }).optional(),
  // Enriched fields from Sitefinity profile
  enrichedProfile: z.object({
    nationality: z.string().optional(),
    company: z.string().optional(),
    jobTitle: z.string().optional(),
    industry: z.string().optional(),
    languagePreference: z.string().optional(),
    timezone: z.string().optional(),
    profileCompleteness: z.number().optional(), // Percentage of completed fields
    lastLoginDate: z.date().optional(),
    registrationSource: z.string().optional(),
    verificationStatus: z.string().optional(),
    marketingConsent: z.boolean().optional(),
    communicationPreferences: z.array(z.string()).optional(),
  }).optional(),
});

export const insertUserSchema = userSchema.omit({ _id: true, createdAt: true, updatedAt: true });

export type User = z.infer<typeof userSchema>;
export type InsertUser = z.infer<typeof insertUserSchema>;

// Event schema and types
export const eventSchema = z.object({
  _id: z.string().optional(),
  userId: z.string(),
  eventType: z.string(),
  eventName: z.string(),
  properties: z.record(z.any()).optional(),
  timestamp: z.date(),
  sessionId: z.string().optional(),
  source: z.string().optional(),
});

export const insertEventSchema = eventSchema.omit({ _id: true });

export type Event = z.infer<typeof eventSchema>;
export type InsertEvent = z.infer<typeof insertEventSchema>;

// Purchase schema and types
export const purchaseSchema = z.object({
  _id: z.string().optional(),
  userId: z.string(),
  orderId: z.string(),
  products: z.array(z.object({
    productId: z.string(),
    name: z.string(),
    category: z.string(),
    price: z.number(),
    quantity: z.number(),
  })),
  totalAmount: z.number(),
  currency: z.string().default("USD"),
  status: z.enum(["pending", "completed", "cancelled", "refunded"]),
  paymentMethod: z.string().optional(),
  shippingAddress: z.object({
    street: z.string(),
    city: z.string(),
    state: z.string(),
    zipCode: z.string(),
    country: z.string(),
  }).optional(),
  purchaseDate: z.date(),
});

export const insertPurchaseSchema = purchaseSchema.omit({ _id: true });

export type Purchase = z.infer<typeof purchaseSchema>;
export type InsertPurchase = z.infer<typeof insertPurchaseSchema>;

// Product schema and types
export const productSchema = z.object({
  _id: z.string().optional(),
  productId: z.string(),
  name: z.string(),
  description: z.string().optional(),
  category: z.string(),
  brand: z.string().optional(),
  price: z.number(),
  currency: z.string().default("USD"),
  inStock: z.boolean().default(true),
  tags: z.array(z.string()).optional(),
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export const insertProductSchema = productSchema.omit({ _id: true, createdAt: true, updatedAt: true });

export type Product = z.infer<typeof productSchema>;
export type InsertProduct = z.infer<typeof insertProductSchema>;

// Financial schema and types
export const financialSchema = z.object({
  _id: z.string().optional(),
  userId: z.string(),
  totalSpent: z.number().default(0),
  averageOrderValue: z.number().default(0),
  orderCount: z.number().default(0),
  lastPurchaseDate: z.date().optional(),
  firstPurchaseDate: z.date().optional(),
  lifetimeValue: z.number().default(0),
  currency: z.string().default("USD"),
  updatedAt: z.date().optional(),
});

export const insertFinancialSchema = financialSchema.omit({ _id: true, updatedAt: true });

export type Financial = z.infer<typeof financialSchema>;
export type InsertFinancial = z.infer<typeof insertFinancialSchema>;

// Segment schema and types
export const segmentRuleSchema = z.object({
  field: z.string(),
  operator: z.enum(["=", "!=", ">", ">=", "<", "<=", "in", "not_in", "contains", "not_contains"]),
  value: z.union([z.string(), z.number(), z.array(z.string())]),
  logicalOperator: z.enum(["AND", "OR"]).optional(),
});

export const segmentSchema = z.object({
  _id: z.string().optional(),
  name: z.string(),
  description: z.string().optional(),
  rules: z.array(segmentRuleSchema),
  userIds: z.array(z.string()).optional(),
  userCount: z.number().default(0),
  isActive: z.boolean().default(true),
  lastCalculated: z.date().optional(),
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export const insertSegmentSchema = segmentSchema.omit({ _id: true, createdAt: true, updatedAt: true, userIds: true, userCount: true, lastCalculated: true });

export type Segment = z.infer<typeof segmentSchema>;
export type InsertSegment = z.infer<typeof insertSegmentSchema>;
export type SegmentRule = z.infer<typeof segmentRuleSchema>;

// Profile History schema and types
export const profileHistorySchema = z.object({
  _id: z.string().optional(),
  userId: z.string(),
  field: z.string(),
  oldValue: z.any(),
  newValue: z.any(),
  changeType: z.enum(["create", "update", "delete"]),
  timestamp: z.date(),
  source: z.string().optional(),
});

export const insertProfileHistorySchema = profileHistorySchema.omit({ _id: true });

export type ProfileHistory = z.infer<typeof profileHistorySchema>;
export type InsertProfileHistory = z.infer<typeof insertProfileHistorySchema>;

// API Response types
export type ApiResponse<T = any> = {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
};

// Dashboard stats type
export type DashboardStats = {
  totalUsers: number;
  totalPurchases: number;
  activeSegments: number;
  totalRevenue: number;
  userGrowth: number;
  purchaseGrowth: number;
  revenueGrowth: number;
};

// User likes/wishlist item
export const userInteractionSchema = z.object({
  _id: z.string().optional(),
  userId: z.string(),
  productId: z.string(),
  interactionType: z.enum(["like", "wishlist", "cart", "view"]),
  timestamp: z.date(),
});

export const insertUserInteractionSchema = userInteractionSchema.omit({ _id: true });

export type UserInteraction = z.infer<typeof userInteractionSchema>;
export type InsertUserInteraction = z.infer<typeof insertUserInteractionSchema>;
