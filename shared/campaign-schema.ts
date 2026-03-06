import { z } from "zod";

// Campaign Status Enum
export const CampaignStatus = z.enum([
  "draft",
  "scheduled", 
  "queued", 
  "sending",
  "paused",
  "completed",
  "failed"
]);

// Recipient Status Enum
export const RecipientStatus = z.enum([
  "queued",
  "sent", 
  "failed"
]);

// Event Types Enum
export const CampaignEventType = z.enum([
  "processed",
  "delivered", 
  "open",
  "click",
  "bounce",
  "spamreport",
  "blocked",
  "deferred",
  "dropped"
]);

// Campaign Stats Schema
export const CampaignStatsSchema = z.object({
  processed: z.number().default(0),
  delivered: z.number().default(0),
  opens: z.number().default(0),
  unique_opens: z.number().default(0),
  clicks: z.number().default(0),
  unique_clicks: z.number().default(0),
  bounces: z.number().default(0),
  spam: z.number().default(0),
  blocks: z.number().default(0),
  deferred: z.number().default(0),
});

// Campaign Schema
export const CampaignSchema = z.object({
  _id: z.string(),
  name: z.string(),
  slug: z.string(),
  folder: z.string().optional(),
  segment_id: z.string(),
  sendgrid_template_id: z.string(),
  from_email: z.string(),
  from_name: z.string(),
  subject_override: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  asm_group_id: z.number().nullable().optional(),
  ip_pool: z.string().nullable().optional(),
  send_at: z.number().nullable().optional(),
  status: CampaignStatus,
  parent_campaign_id: z.string().nullable().optional(),
  template_config: z.object({
    variableMappings: z.array(z.object({
      variable: z.string(),
      fieldPaths: z.array(z.string()).optional(),
      fieldPath: z.string().nullable().optional(),
      fallback: z.string().nullable().optional(),
      separator: z.string().nullable().optional(),
    })).optional(),
    defaultData: z.record(z.string()).optional(),
  }).nullable().optional(),
  stats: CampaignStatsSchema,
  // Job tracking fields
  total_emails: z.number().default(0),
  opt_out_count: z.number().default(0),
  sent_count: z.number().default(0),
  failed_count: z.number().default(0),
  last_processed_offset: z.number().default(0),
  last_processed_email: z.string().nullable().optional(),
  started_at: z.date().nullable().optional(),
  completed_at: z.date().nullable().optional(),
  created_at: z.date(),
  updated_at: z.date(),
});

// Variable Mapping Schema (supports multi-select with fieldPaths array)
export const VariableMappingSchema = z.object({
  variable: z.string(),
  fieldPaths: z.array(z.string()).optional(), // New: multiple fields to combine
  fieldPath: z.string().nullable().optional(), // Legacy: single field (for backwards compat)
  fallback: z.string().nullable().optional(),
  separator: z.string().nullable().optional(), // Character to join multiple fields (default: space)
});

// Template Config Schema
export const TemplateConfigSchema = z.object({
  variableMappings: z.array(VariableMappingSchema).optional(),
  defaultData: z.record(z.string()).optional(),
});

// Campaign Create Schema
export const CampaignCreateSchema = z.object({
  name: z.string().min(1),
  folder: z.string().optional(),
  segment_id: z.string().optional(),
  sendgrid_template_id: z.string(),
  manual_emails: z.array(z.string().email()).optional(),
  from_email: z.string().email().optional(),
  from_name: z.string().optional(),
  subject_override: z.string().optional(),
  category: z.string().optional(),
  asm_group_id: z.number().optional(),
  ip_pool: z.string().optional(),
  send_at: z.number().optional(), // Unix timestamp for scheduled sending
  template_config: TemplateConfigSchema.optional(),
});

export type VariableMapping = z.infer<typeof VariableMappingSchema>;
export type TemplateConfig = z.infer<typeof TemplateConfigSchema>;

// Campaign Clone Schema
export const CampaignCloneSchema = z.object({
  segment_id: z.string().optional(),
  sendgrid_template_id: z.string().optional(),
  send_at: z.number().optional(),
});

// Recipient Schema
export const RecipientSchema = z.object({
  _id: z.string(),
  campaign_id: z.string(),
  user_id: z.string().nullable().optional(),
  email: z.string().email(),
  personalization: z.record(z.any()),
  status: RecipientStatus,
  error: z.string().nullable().optional(),
});

// Campaign Event Schema
export const CampaignEventSchema = z.object({
  _id: z.string(),
  campaign_id: z.string(),
  recipient_id: z.string().nullable().optional(),
  type: CampaignEventType,
  email: z.string().email(),
  ts: z.date(),
  payload: z.record(z.any()),
  sg_event_id: z.string(),
});

// SendGrid Template Schema
export const SendGridTemplateSchema = z.object({
  id: z.string(),
  name: z.string(),
  generation: z.literal("dynamic"),
  updated_at: z.string(),
  versions: z.array(z.object({
    id: z.string(),
    name: z.string(),
    active: z.number(),
    updated_at: z.string(),
    subject: z.string(),
  })),
});

// Types
export type Campaign = z.infer<typeof CampaignSchema>;
export type CampaignCreate = z.infer<typeof CampaignCreateSchema>;
export type CampaignClone = z.infer<typeof CampaignCloneSchema>;
export type CampaignStats = z.infer<typeof CampaignStatsSchema>;
export type Recipient = z.infer<typeof RecipientSchema>;
export type CampaignEvent = z.infer<typeof CampaignEventSchema>;
export type SendGridTemplate = z.infer<typeof SendGridTemplateSchema>;

// Derived metrics interface
export interface CampaignMetrics {
  open_rate: number;
  unique_open_rate: number; 
  ctr: number;
  unique_ctr: number;
  bounce_rate: number;
}