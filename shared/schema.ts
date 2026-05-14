import { z } from "zod";

// Re-export all PostgreSQL table definitions and types
export * from "./pg-schema";

// Re-export auth schema
export * from "./models/auth";

// ============================================================
// CONTENT TONE ENUM (shared by all AI generation skills)
// ============================================================
// Single source of truth. Adding a value? Update it here and every agent skill picks it up.
export const contentTones = [
  'professional',
  'friendly',
  'urgent',
  'luxurious',
  'casual',
  'playful',
  'inspiring',
  'empowering',
  'bold',
  'warm',
  'elegant',
] as const;
export const contentToneSchema = z.enum(contentTones);
export type ContentTone = z.infer<typeof contentToneSchema>;

// ============================================================
// VISUAL IDENTITY (structured brand visual direction for image generation)
// ============================================================
// Phase 2 of the image-quality refactor. Replaces the markdown Visual Direction
// previously parsed by regex from agent_configs.creative-director.instructions.

export const paletteEntrySchema = z.object({
  name: z.string(),                   // "primary", "accent", "background"
  hex: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be #RRGGBB'),
  role: z.string().optional(),        // free-form: "primary action", "background tint"
});
export type PaletteEntry = z.infer<typeof paletteEntrySchema>;

export const compositionRulesSchema = z.object({
  square: z.string().default(''),     // 1:1 — IG / FB feed
  portrait: z.string().default(''),   // 4:5 — IG portrait
  story: z.string().default(''),      // 9:16 — IG/FB stories, TikTok, reels
  landscape: z.string().default(''),  // 16:9 — LinkedIn, FB landscape
});
export type CompositionRules = z.infer<typeof compositionRulesSchema>;

export const visualIdentitySchema = z.object({
  photographyStyle: z.string().default(''),   // "Modern editorial / lifestyle"
  colorMood: z.string().default(''),          // "warm neutrals, muted earth tones"
  lighting: z.string().default(''),           // "soft natural daylight, golden hour preferred"
  subjectGuidance: z.string().default(''),    // who/what to show
  composition: compositionRulesSchema.default({ square: '', portrait: '', story: '', landscape: '' }),
  palette: z.array(paletteEntrySchema).default([]),
  doList: z.array(z.string()).default([]),
  dontList: z.array(z.string()).default([]),
});
export type VisualIdentity = z.infer<typeof visualIdentitySchema>;

export const styleReferenceImageSchema = z.object({
  url: z.string().url(),
  caption: z.string().optional(),
});
export type StyleReferenceImage = z.infer<typeof styleReferenceImageSchema>;

export const productAssetSchema = z.object({
  sku: z.string().optional(),
  name: z.string(),
  imageUrl: z.string().url(),
});
export type ProductAsset = z.infer<typeof productAssetSchema>;

// ============================================================
// ZOD SCHEMAS (validation layer, shared client/server)
// ============================================================

// User schema - unified (loyalty + newsletter + cold)
export const userSchema = z.object({
  id: z.string().optional(),
  email: z.string().email(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  phone: z.string().optional(),
  userType: z.enum(["loyalty", "newsletter", "cold"]).default("cold"),
  status: z.enum(["active", "unsubscribed", "bounced"]).default("active"),
  dateOfBirth: z.date().or(z.string()).optional(),
  country: z.string().optional(),
  city: z.string().optional(),
  language: z.string().optional(),
  source: z.string().default("manual"),

  consentEmail: z.boolean().default(false),
  consentSms: z.boolean().default(false),
  consent: z.boolean().default(false),
  requestDelete: z.boolean().default(false),
  consentsDetailed: z.array(z.object({
    type: z.string(),
    legalBasis: z.string(),
    status: z.boolean(),
    sources: z.array(z.string()).default([]),
    metadata: z.record(z.any()).optional(),
  })).optional(),

  address: z.object({
    street: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    zipCode: z.string().optional(),
    country: z.string().optional(),
  }).optional(),
  preferences: z.record(z.any()).optional(),
  profile: z.object({
    company: z.string().optional(),
    jobTitle: z.string().optional(),
    industry: z.string().optional(),
    language: z.string().optional(),
    bio: z.string().optional(),
  }).optional(),
  metadata: z.record(z.any()).optional(),
  rawSFData: z.record(z.any()).optional(),
  orderData: z.record(z.any()).optional(),
  tags: z.array(z.string()).optional(),
  customFields: z.record(z.any()).optional(),

  subscriptionDate: z.date().or(z.string()).optional(),
  unsubscribeDate: z.date().or(z.string()).optional(),
  createdAt: z.date().or(z.string()).optional(),
  updatedAt: z.date().or(z.string()).optional(),
});

export const insertUserSchema = userSchema.omit({ id: true, createdAt: true, updatedAt: true });
export const createUserSchema = z.object({
  email: z.string().email(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  phone: z.string().optional(),
  userType: z.enum(["loyalty", "newsletter", "cold"]).default("cold"),
  country: z.string().optional(),
  city: z.string().optional(),
  language: z.string().optional(),
  source: z.string().default("manual"),
  consentEmail: z.boolean().default(false),
  consentSms: z.boolean().default(false),
  consent: z.boolean().default(false),
  tags: z.array(z.string()).optional(),
});

export type User = z.infer<typeof userSchema>;
export type InsertUser = z.infer<typeof insertUserSchema>;
export type CreateUser = z.infer<typeof createUserSchema>;

// Excel import config schema
export const excelImportConfigSchema = z.object({
  columnMapping: z.record(z.string()), // Excel column -> user field
  userType: z.enum(["loyalty", "newsletter", "cold"]).default("cold"),
  source: z.string().default("excel_import"),
  defaultConsent: z.boolean().default(false),
  skipDuplicates: z.boolean().default(true),
  updateExisting: z.boolean().default(false),
});
export type ExcelImportConfig = z.infer<typeof excelImportConfigSchema>;

// Segment schemas
export const segmentRuleSchema = z.object({
  field: z.string(),
  operator: z.enum(["=", "!=", ">", ">=", "<", "<=", "in", "not_in", "contains", "not_contains", "starts_with", "between"]),
  value: z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.array(z.string()),
    z.object({ from: z.string(), to: z.string() }),
  ]),
  logicalOperator: z.enum(["AND", "OR"]).optional(),
});

export const segmentSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  description: z.string().optional(),
  folder: z.string().optional(),
  rules: z.array(segmentRuleSchema),
  userCount: z.number().default(0),
  isActive: z.boolean().default(true),
  refreshInterval: z.enum(["5min", "1hour", "daily"]).default("daily"),
  lastCalculated: z.date().or(z.string()).optional(),
  dailyActiveCampaignExport: z.boolean().default(false),
  lastActiveCampaignExport: z.date().or(z.string()).optional(),
  createdAt: z.date().or(z.string()).optional(),
  updatedAt: z.date().or(z.string()).optional(),
});

export const insertSegmentSchema = segmentSchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  userCount: true,
  lastCalculated: true,
  lastActiveCampaignExport: true,
});

export type Segment = z.infer<typeof segmentSchema>;
export type InsertSegment = z.infer<typeof insertSegmentSchema>;
export type SegmentRule = z.infer<typeof segmentRuleSchema>;

// Profile History
export const profileHistorySchema = z.object({
  id: z.string().optional(),
  userId: z.string(),
  field: z.string(),
  oldValue: z.any(),
  newValue: z.any(),
  changeType: z.enum(["create", "update", "delete"]),
  timestamp: z.date().or(z.string()),
  source: z.string().optional(),
});

export type ProfileHistory = z.infer<typeof profileHistorySchema>;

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
  loyaltyUsers: number;
  newsletterUsers: number;
  coldUsers: number;
  activeSegments: number;
  totalCampaigns: number;
  totalOrders: number;
};

// Export Job schemas
export const exportJobLogSchema = z.object({
  timestamp: z.date().or(z.string()),
  level: z.enum(["info", "success", "warning", "error"]),
  message: z.string(),
  contactEmail: z.string().optional(),
  contactId: z.string().optional(),
  error: z.string().optional(),
});

export const exportJobSchema = z.object({
  id: z.string().optional(),
  segmentId: z.string(),
  segmentName: z.string(),
  status: z.enum(["pending", "processing", "completed", "failed", "partial", "paused", "cancelled"]),
  currentPhase: z.enum(["sync", "tag", "completed"]).default("sync"),
  totalContacts: z.number().default(0),
  processedContacts: z.number().default(0),
  successfulContacts: z.number().default(0),
  failedContacts: z.number().default(0),
  progress: z.number().default(0),
  logs: z.array(exportJobLogSchema).default([]),
  createdAt: z.date().or(z.string()).optional(),
  updatedAt: z.date().or(z.string()).optional(),
});

export type ExportJob = z.infer<typeof exportJobSchema>;
export type ExportJobLog = z.infer<typeof exportJobLogSchema>;
