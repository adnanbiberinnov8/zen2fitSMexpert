import { pgTable, serial, text, varchar, timestamp, boolean, json, integer, decimal } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { z } from "zod";

// Export auth schema for Replit Auth
export * from "./models/auth";

// User schema and types
export const userSchema = z.object({
  _id: z.string().optional(),
  username: z.string().optional(), // Make optional for newsletter users
  email: z.string().email(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  phone: z.string().optional(),
  userType: z.enum(["loyalty", "newsletter"]).optional(), // Add user type
  dateOfBirth: z.date().optional(),
  address: z.object({
    street: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    zipCode: z.string().optional(),
    country: z.string().optional(),
  }).optional(),
  preferences: z.object({
    interests: z.string().optional(),
  }).optional(),
  consents: z.object({
    // Legacy flat structure for backward compatibility
    consent_sms: z.boolean().optional(),
    consent_email: z.boolean().optional(),
    consent: z.boolean().optional(),
    request_delete: z.boolean().optional(),
    
    // New detailed consent structure
    detailed: z.array(z.object({
      type: z.enum([
        "Membership Newsletter",
        "Membership Loyalty", 
        "Channel Email",
        "Channel SMS",
        "Tracking"
      ]),
      legalBasis: z.enum([
        "acceptance of Terms&Conditions",
        "un-subscribe",
        "legitimate interest",
        "contract"
      ]),
      status: z.boolean(),
      sources: z.array(z.string()), // e.g., ["newsletter_signup_form", "loyalty_signup_form"]
      metadata: z.object({
        activeCampaign: z.string().optional(),
        oldSitefinity: z.string().optional(),
        facebookAPI: z.string().optional(),
        source: z.string().optional(),
        timestamp: z.date().optional(),
      }).optional(),
    })).optional(),
  }).optional(),
  profile: z.object({
    company: z.string().optional(),
    jobTitle: z.string().optional(),
    industry: z.string().optional(),
    language: z.string().optional(),
    bio: z.string().optional(),
  }).optional(),
  metadata: z.object({
    originalSFId: z.string().optional(),
    syncedAt: z.date().optional(),
    source: z.string().optional(),
    dataCompleteness: z.object({
      hasPhone: z.boolean().optional(),
      hasName: z.boolean().optional(),
      hasCompany: z.boolean().optional(),
      hasJobTitle: z.boolean().optional(),
    }).optional(),
  }).optional(),
  rawSFData: z.object({
    sfUser: z.record(z.any()).optional(),
    sitefinityProfile: z.record(z.any()).optional(),
    userProfile: z.record(z.any()).optional(),
  }).optional(),
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export const insertUserSchema = userSchema.omit({ _id: true, createdAt: true, updatedAt: true });

export type User = z.infer<typeof userSchema>;
export type InsertUser = z.infer<typeof insertUserSchema>;

// Newsletter User schema and types
export const newsletterUserSchema = z.object({
  _id: z.string().optional(),
  email: z.string().email(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  phone: z.string().optional(),
  source: z.string().default("manual"),
  status: z.enum(["active", "unsubscribed", "bounced"]).default("active"),
  tags: z.array(z.string()).default([]),
  customFields: z.record(z.any()).default({}),
  subscriptionDate: z.date().default(() => new Date()),
  unsubscribeDate: z.date().optional(),
  doubleOptIn: z.boolean().default(false),
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export const insertNewsletterUserSchema = newsletterUserSchema.omit({ _id: true, createdAt: true, updatedAt: true });

export type NewsletterUser = z.infer<typeof newsletterUserSchema>;
export type InsertNewsletterUser = z.infer<typeof insertNewsletterUserSchema>;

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
  operator: z.enum(["=", "!=", ">", ">=", "<", "<=", "in", "not_in", "contains", "not_contains", "starts_with", "between"]),
  value: z.union([
    z.string(), 
    z.number(), 
    z.array(z.string()),
    z.object({ from: z.string(), to: z.string() }) // For date range "between" operator
  ]),
  logicalOperator: z.enum(["AND", "OR"]).optional(),
});

export const segmentSchema = z.object({
  _id: z.string().optional(),
  name: z.string(),
  description: z.string().optional(),
  folder: z.string().optional(),
  rules: z.array(segmentRuleSchema),
  userIds: z.array(z.string()).optional(),
  userCount: z.number().default(0),
  isActive: z.boolean().default(true),
  refreshInterval: z.enum(['5min', '1hour', 'daily']).default('daily'),
  lastCalculated: z.date().optional(),
  indexName: z.string().optional().nullable(),
  dailyActiveCampaignExport: z.boolean().default(false),
  lastActiveCampaignExport: z.date().optional(),
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export const insertSegmentSchema = segmentSchema.omit({ _id: true, createdAt: true, updatedAt: true, userIds: true, userCount: true, lastCalculated: true, indexName: true, lastActiveCampaignExport: true });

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
  loyaltyUsers: number;
  newsletterUsers: number;
  totalEvents: number;
  totalPurchases: number;
  totalRevenue: number;
  activeSegments: number;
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

// ActiveCampaign Export Job schema and types
export const exportJobLogSchema = z.object({
  timestamp: z.date(),
  level: z.enum(["info", "success", "warning", "error"]),
  message: z.string(),
  contactEmail: z.string().optional(),
  contactId: z.string().optional(),
  error: z.string().optional(),
});

export const failedContactSchema = z.object({
  userId: z.string(),
  email: z.string(),
  error: z.string(),
});

export const exportJobSchema = z.object({
  _id: z.string().optional(),
  segmentId: z.string(),
  segmentName: z.string(),
  status: z.enum(["pending", "processing", "completed", "failed", "partial", "paused", "cancelled"]),
  currentPhase: z.enum(["sync", "tag", "completed"]).default("sync"),
  totalContacts: z.number().default(0),
  processedContacts: z.number().default(0),
  successfulContacts: z.number().default(0),
  failedContacts: z.number().default(0),
  progress: z.number().default(0), // 0-100
  syncedContactIds: z.array(z.string()).default([]),
  logs: z.array(exportJobLogSchema).default([]),
  failedContactDetails: z.array(failedContactSchema).default([]), // Store full contact details for retry
  startedAt: z.date().optional(),
  completedAt: z.date().optional(),
  pausedAt: z.date().optional(),
  cancelledAt: z.date().optional(),
  checkpoint: z.record(z.any()).optional(),
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export const insertExportJobSchema = exportJobSchema.omit({ _id: true, createdAt: true, updatedAt: true });

export type ExportJob = z.infer<typeof exportJobSchema>;
export type InsertExportJob = z.infer<typeof insertExportJobSchema>;
export type ExportJobLog = z.infer<typeof exportJobLogSchema>;
export type FailedContact = z.infer<typeof failedContactSchema>;

// PostgreSQL Tables for caching MongoDB data
export const usersTable = pgTable('users', {
  id: serial('id').primaryKey(),
  mongoId: text('mongo_id').unique().notNull(),
  username: varchar('username', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }).notNull(),
  firstName: varchar('first_name', { length: 255 }),
  lastName: varchar('last_name', { length: 255 }),
  phone: varchar('phone', { length: 50 }),
  dateOfBirth: timestamp('date_of_birth'),
  address: json('address'), // JSON object for address
  preferences: json('preferences'), // JSON object for preferences  
  profile: json('profile'), // JSON object for company, jobTitle, etc.
  metadata: json('metadata'), // JSON object for sync info, completeness
  rawSFData: json('raw_sf_data'), // JSON object for all SF data
  interests: json('interests'), // JSON array for user interests
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
  syncedAt: timestamp('synced_at').defaultNow(),
});

// Drizzle schemas for PostgreSQL users table
export const insertUserDBSchema = createInsertSchema(usersTable);
export const selectUserDBSchema = createSelectSchema(usersTable);

export type UserDB = typeof usersTable.$inferSelect;
export type InsertUserDB = typeof usersTable.$inferInsert;

// ==========================================
// AI Agent Orchestration System Schemas
// ==========================================

// Agent model options
export const agentModelSchema = z.enum(['opus', 'sonnet', 'haiku']);
export type AgentModel = z.infer<typeof agentModelSchema>;

// Agent category
export const agentCategorySchema = z.enum(['orchestrator', 'domain', 'development']);
export type AgentCategory = z.infer<typeof agentCategorySchema>;

// Agent Configuration schema
export const agentConfigurationSchema = z.object({
  _id: z.string().optional(),
  agentId: z.string(),
  name: z.string(),
  description: z.string(),
  slashCommand: z.string(),
  category: agentCategorySchema,
  enabled: z.boolean().default(true),
  model: agentModelSchema.default('sonnet'),
  temperature: z.number().min(0).max(1).default(0.7),
  maxTokens: z.number().min(256).max(8192).default(2048),
  systemPromptOverride: z.string().optional(),
  canDelegateToAgents: z.array(z.string()).default([]),
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export const updateAgentConfigSchema = agentConfigurationSchema.partial().omit({
  _id: true,
  agentId: true,
  name: true,
  description: true,
  slashCommand: true,
  category: true,
  createdAt: true
});

export type AgentConfiguration = z.infer<typeof agentConfigurationSchema>;
export type UpdateAgentConfig = z.infer<typeof updateAgentConfigSchema>;

// Agent Usage schema
export const agentUsageSchema = z.object({
  _id: z.string().optional(),
  agentId: z.string(),
  sessionId: z.string(),
  conversationId: z.string().optional(),
  model: z.string(),
  requestTimestamp: z.date(),
  inputTokens: z.number().default(0),
  outputTokens: z.number().default(0),
  totalTokens: z.number().default(0),
  inputCostCents: z.number().default(0),
  outputCostCents: z.number().default(0),
  totalCostCents: z.number().default(0),
  cdpTokens: z.number().default(0),
  latencyMs: z.number().default(0),
  skillsUsed: z.array(z.string()).default([]),
  errorType: z.string().optional(),
  createdAt: z.date().optional(),
});

export type AgentUsage = z.infer<typeof agentUsageSchema>;

// Orchestration state
export const orchestrationStateSchema = z.enum([
  'idle',
  'understanding_intent',
  'planning',
  'delegating',
  'executing_skill',
  'awaiting_confirmation',
  'processing_result',
  'synthesizing_response',
  'completed',
  'error_recovery'
]);

export type OrchestrationState = z.infer<typeof orchestrationStateSchema>;

// State transition
export const stateTransitionSchema = z.object({
  fromState: orchestrationStateSchema,
  toState: orchestrationStateSchema,
  timestamp: z.date(),
  agentId: z.string().optional(),
  reason: z.string().optional(),
});

export type StateTransition = z.infer<typeof stateTransitionSchema>;

// Conversation message
export const conversationMessageSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string(),
  agentId: z.string().optional(),
  skillUsed: z.string().optional(),
  timestamp: z.date(),
  tokenCount: z.number().optional(),
});

export type ConversationMessage = z.infer<typeof conversationMessageSchema>;

// Conversation status
export const conversationStatusSchema = z.enum(['active', 'completed', 'error', 'timeout']);
export type ConversationStatus = z.infer<typeof conversationStatusSchema>;

// Pending action
export const pendingActionSchema = z.object({
  skillName: z.string(),
  params: z.record(z.any()),
  preview: z.any(),
  agentId: z.string(),
});

export type PendingAction = z.infer<typeof pendingActionSchema>;

// Agent Conversation schema
export const agentConversationSchema = z.object({
  _id: z.string(),
  sessionId: z.string(),
  userId: z.string().optional(),
  feature: z.string(),
  currentState: orchestrationStateSchema,
  stateHistory: z.array(stateTransitionSchema),
  messages: z.array(conversationMessageSchema),
  primaryAgent: z.string(),
  involvedAgents: z.array(z.string()),
  context: z.record(z.any()),
  pendingAction: pendingActionSchema.optional(),
  status: conversationStatusSchema,
  totalTokens: z.number().default(0),
  totalCdpTokens: z.number().default(0),
  totalCostCents: z.number().default(0),
  transitionCount: z.number().default(0),
  createdAt: z.date().optional(),
  updatedAt: z.date().optional(),
});

export type AgentConversation = z.infer<typeof agentConversationSchema>;

// Orchestrated chat request
export const orchestratedChatRequestSchema = z.object({
  message: z.string().min(1, 'Message is required'),
  conversationId: z.string().optional(),
  feature: z.string().optional().default('general'),
  context: z.record(z.any()).optional(),
});

export type OrchestratedChatRequest = z.infer<typeof orchestratedChatRequestSchema>;

// Orchestrated response
export const orchestratedResponseSchema = z.object({
  message: z.string(),
  conversationId: z.string(),
  state: orchestrationStateSchema,
  agentUsed: z.string().optional(),
  skillUsed: z.string().optional(),
  pendingAction: pendingActionSchema.optional(),
  usage: z.object({
    tokens: z.number(),
    costCents: z.number(),
    cdpTokens: z.number(),
    latencyMs: z.number(),
  }).optional(),
  involvedAgents: z.array(z.string()),
});

export type OrchestratedResponse = z.infer<typeof orchestratedResponseSchema>;

// Usage summary
export const usageSummarySchema = z.object({
  totalRequests: z.number(),
  totalInputTokens: z.number(),
  totalOutputTokens: z.number(),
  totalTokens: z.number(),
  totalCostCents: z.number(),
  totalCdpTokens: z.number(),
  avgLatencyMs: z.number(),
});

export type UsageSummary = z.infer<typeof usageSummarySchema>;

// Model pricing info for UI
export const modelPricingInfoSchema = z.object({
  key: z.string(),
  displayName: z.string(),
  pricing: z.object({
    input: z.string(),
    output: z.string(),
  }),
  capabilities: z.array(z.string()),
});

export type ModelPricingInfo = z.infer<typeof modelPricingInfoSchema>;
