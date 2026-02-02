import mongoose, { Schema, Document } from 'mongoose';
import { nanoid } from 'nanoid';

// Simplified: Workflows are now purely segment-based
// When a user enters a segment, the workflow triggers
export type TriggerType = 'segment_entry';

export type DelayUnit = 'hours' | 'days' | 'weeks';

export type WorkflowStatus = 'draft' | 'active' | 'paused' | 'archived';

// Supported languages for workflow message localization
export const WORKFLOW_LANGUAGES = ['ro', 'sr', 'hr', 'sl', 'bg'] as const;
export type WorkflowLanguage = typeof WORKFLOW_LANGUAGES[number];

// Localized content for a single language
export interface ILocalizedContent {
  title?: string;
  message?: string;
  ctaName?: string;
  ctaLink?: string;
}

// Country code to language code mapping (includes alternate codes used by various systems)
export const COUNTRY_TO_LANGUAGE: Record<string, WorkflowLanguage> = {
  // Romania
  'RO': 'ro',
  'ROM': 'ro',
  'ROU': 'ro', // ISO 3166-1 alpha-3
  
  // Serbia
  'RS': 'sr',
  'SRB': 'sr', // ISO 3166-1 alpha-3
  'SR': 'sr',  // Alternate
  
  // Croatia
  'HR': 'hr',
  'HRV': 'hr', // ISO 3166-1 alpha-3
  'CRO': 'hr', // Common alternate
  
  // Slovenia
  'SI': 'sl',
  'SL': 'sl',  // Alternate (language code often confused with country)
  'SVN': 'sl', // ISO 3166-1 alpha-3
  
  // Bulgaria
  'BG': 'bg',
  'BGR': 'bg', // ISO 3166-1 alpha-3
};

export interface IWorkflowStep {
  _id: string;
  order: number;
  name: string;
  delayAmount: number;
  delayUnit: DelayUnit;
  // SendGrid template (optional - can use inline content instead)
  sendgridTemplateId?: string;
  sendgridTemplateName?: string;
  subject?: string;
  fromEmail?: string;
  fromName?: string;
  asmGroupId?: number;
  variableMappings?: Array<{
    variable: string;
    fieldPath: string;
    fallback?: string;
  }>;
  // Inline content support (alternative to SendGrid template)
  useInlineContent?: boolean;
  emailSubject?: string;
  emailBody?: string;
  couponCode?: string;
  generatedHtml?: string;
  // Default content (fallback when no localized version)
  contentTitle?: string;
  contentMessage?: string;
  contentCtaName?: string;
  contentCtaLink?: string;
  // Localized content per language
  localizedContent?: Partial<Record<WorkflowLanguage, ILocalizedContent>>;
}

export interface IWorkflowStats {
  totalRuns: number;
  activeRuns: number;
  completedRuns: number;
  totalMessagesSent: number;
  totalMessagesFailed: number;
}

export interface IWorkflow extends Document {
  _id: string;
  name: string;
  description?: string;
  segmentId: string; // Required - workflows are segment-based
  fromName?: string; // Workflow-level sender name (overrides default)
  fromEmail?: string; // Workflow-level sender email (overrides default)
  steps: IWorkflowStep[];
  status: WorkflowStatus;
  stats: IWorkflowStats;
  createdAt: Date;
  updatedAt: Date;
}

// Track which users have been processed for each workflow to avoid duplicates
export interface IWorkflowProcessedEntry extends Document {
  _id: string;
  workflowId: string;
  userEmail: string;
  userId?: string;
  processedAt: Date;
}

const WorkflowProcessedEntrySchema = new Schema<IWorkflowProcessedEntry>({
  _id: { type: String, required: true, default: () => nanoid() },
  workflowId: { type: String, required: true, index: true },
  userEmail: { type: String, required: true },
  userId: { type: String },
  processedAt: { type: Date, default: Date.now },
}, {
  _id: false,
  timestamps: false,
});

// Compound index for efficient lookup
WorkflowProcessedEntrySchema.index({ workflowId: 1, userEmail: 1 }, { unique: true });

export const WorkflowProcessedEntry = mongoose.model<IWorkflowProcessedEntry>('WorkflowProcessedEntry', WorkflowProcessedEntrySchema);

const VariableMappingSchema = new Schema({
  variable: { type: String, required: true },
  fieldPath: { type: String, required: true },
  fallback: { type: String, default: null },
}, { _id: false });

const LocalizedContentSchema = new Schema({
  title: { type: String },
  message: { type: String },
  ctaName: { type: String },
  ctaLink: { type: String },
}, { _id: false });

const WorkflowStepSchema = new Schema({
  _id: { type: String, required: true, default: () => nanoid() },
  order: { type: Number, required: true },
  name: { type: String, required: true },
  delayAmount: { type: Number, required: true },
  delayUnit: { type: String, enum: ['hours', 'days', 'weeks'], required: true },
  // SendGrid template (optional - can use inline content instead)
  sendgridTemplateId: { type: String },
  sendgridTemplateName: { type: String },
  subject: { type: String },
  fromEmail: { type: String },
  fromName: { type: String },
  asmGroupId: { type: Number },
  variableMappings: { type: [VariableMappingSchema], default: [] },
  // Inline content support (alternative to SendGrid template)
  useInlineContent: { type: Boolean, default: false },
  emailSubject: { type: String },
  emailBody: { type: String },
  couponCode: { type: String },
  generatedHtml: { type: String },
  // Default content (fallback when no localized version)
  contentTitle: { type: String },
  contentMessage: { type: String },
  contentCtaName: { type: String },
  contentCtaLink: { type: String },
  // Localized content per language (ro, sr, hr, sl, bg)
  localizedContent: {
    type: Map,
    of: LocalizedContentSchema,
    default: {},
  },
}, { _id: false });

const WorkflowStatsSchema = new Schema({
  totalRuns: { type: Number, default: 0 },
  activeRuns: { type: Number, default: 0 },
  completedRuns: { type: Number, default: 0 },
  totalMessagesSent: { type: Number, default: 0 },
  totalMessagesFailed: { type: Number, default: 0 },
}, { _id: false });

const WorkflowSchema = new Schema<IWorkflow>({
  _id: { type: String, required: true, default: () => nanoid() },
  name: { type: String, required: true },
  description: { type: String },
  segmentId: { type: String, required: true }, // Workflows are segment-based
  fromName: { type: String }, // Workflow-level sender name
  fromEmail: { type: String }, // Workflow-level sender email
  steps: { type: [WorkflowStepSchema], default: [] },
  status: { 
    type: String, 
    enum: ['draft', 'active', 'paused', 'archived'],
    default: 'draft'
  },
  stats: { type: WorkflowStatsSchema, default: () => ({}) },
}, {
  _id: false,
  timestamps: true,
});

WorkflowSchema.index({ status: 1 });
WorkflowSchema.index({ segmentId: 1 });
WorkflowSchema.index({ createdAt: -1 });

export const Workflow = mongoose.model<IWorkflow>('Workflow', WorkflowSchema);

export type WorkflowRunStatus = 'active' | 'completed' | 'failed' | 'cancelled';
export type WorkflowMessageStatus = 'pending' | 'sent' | 'failed' | 'cancelled';

export interface IWorkflowRun extends Document {
  _id: string;
  workflowId: string;
  userId: string;
  userEmail: string;
  triggerData?: Record<string, any>;
  currentStepIndex: number;
  status: WorkflowRunStatus;
  startedAt: Date;
  completedAt?: Date;
  lastMessageSentAt?: Date;
  leftSegmentAt?: Date; // When user was first detected as leaving segment
  error?: string;
  createdAt: Date;
  updatedAt: Date;
}

const WorkflowRunSchema = new Schema<IWorkflowRun>({
  _id: { type: String, required: true, default: () => nanoid() },
  workflowId: { type: String, required: true, index: true },
  userId: { type: String, required: true },
  userEmail: { type: String, required: true },
  triggerData: { type: Schema.Types.Mixed },
  currentStepIndex: { type: Number, default: 0 },
  status: { 
    type: String, 
    enum: ['active', 'completed', 'failed', 'cancelled'],
    default: 'active'
  },
  startedAt: { type: Date, default: Date.now },
  completedAt: { type: Date },
  lastMessageSentAt: { type: Date },
  leftSegmentAt: { type: Date }, // When user was first detected as leaving segment
  error: { type: String },
}, {
  _id: false,
  timestamps: true,
});

WorkflowRunSchema.index({ status: 1 });
WorkflowRunSchema.index({ workflowId: 1, status: 1 });
WorkflowRunSchema.index({ createdAt: -1 });
WorkflowRunSchema.index(
  { workflowId: 1, userEmail: 1 }, 
  { 
    unique: true, 
    partialFilterExpression: { status: 'active' },
    collation: { locale: 'en', strength: 2 }
  }
);

export const WorkflowRun = mongoose.model<IWorkflowRun>('WorkflowRun', WorkflowRunSchema);

export interface IWorkflowMessage extends Document {
  _id: string;
  workflowId: string;
  workflowRunId: string;
  stepId: string;
  stepIndex: number;
  userId: string;
  userEmail: string;
  sendgridTemplateId: string;
  subject?: string;
  fromEmail?: string;
  fromName?: string;
  asmGroupId?: number;
  personalizations?: Record<string, any>;
  scheduledFor: Date;
  status: WorkflowMessageStatus;
  sentAt?: Date;
  sendgridMessageId?: string;
  error?: string;
  attempts: number;
  createdAt: Date;
  updatedAt: Date;
}

const WorkflowMessageSchema = new Schema<IWorkflowMessage>({
  _id: { type: String, required: true, default: () => nanoid() },
  workflowId: { type: String, required: true, index: true },
  workflowRunId: { type: String, required: true, index: true },
  stepId: { type: String, required: true },
  stepIndex: { type: Number, required: true },
  userId: { type: String, required: true },
  userEmail: { type: String, required: true, index: true },
  sendgridTemplateId: { type: String, required: true },
  subject: { type: String },
  fromEmail: { type: String },
  fromName: { type: String },
  asmGroupId: { type: Number },
  personalizations: { type: Schema.Types.Mixed },
  scheduledFor: { type: Date, required: true, index: true },
  status: { 
    type: String, 
    enum: ['pending', 'sent', 'failed', 'cancelled'],
    default: 'pending'
  },
  sentAt: { type: Date },
  sendgridMessageId: { type: String },
  error: { type: String },
  attempts: { type: Number, default: 0 },
}, {
  _id: false,
  timestamps: true,
});

WorkflowMessageSchema.index({ status: 1, scheduledFor: 1 });
WorkflowMessageSchema.index({ workflowId: 1, status: 1 });
WorkflowMessageSchema.index({ createdAt: -1 });

export const WorkflowMessage = mongoose.model<IWorkflowMessage>('WorkflowMessage', WorkflowMessageSchema);
