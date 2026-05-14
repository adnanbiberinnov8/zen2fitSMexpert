import {
  pgTable,
  text,
  varchar,
  timestamp,
  boolean,
  integer,
  real,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { nanoid } from "nanoid";

// ============================================================
// USERS - Unified table (replaces dual MongoDB collections)
// ============================================================
export const usersTable = pgTable(
  "users",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    email: varchar("email", { length: 255 }).notNull(),
    emailLower: varchar("email_lower", { length: 255 }).notNull(),
    firstName: varchar("first_name", { length: 255 }),
    lastName: varchar("last_name", { length: 255 }),
    phone: varchar("phone", { length: 50 }),
    userType: varchar("user_type", { length: 20 }).notNull().default("cold"),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    dateOfBirth: timestamp("date_of_birth"),
    country: varchar("country", { length: 100 }),
    city: varchar("city", { length: 100 }),
    language: varchar("language", { length: 10 }),
    source: varchar("source", { length: 50 }).default("manual"),

    // Consents - flat booleans for fast filtering
    consentEmail: boolean("consent_email").default(false),
    consentSms: boolean("consent_sms").default(false),
    consent: boolean("consent").default(false),
    requestDelete: boolean("request_delete").default(false),
    consentsDetailed: jsonb("consents_detailed"),

    // Complex nested objects as JSONB
    address: jsonb("address"),
    preferences: jsonb("preferences"),
    profile: jsonb("profile"),
    metadata: jsonb("metadata"),
    rawSFData: jsonb("raw_sf_data"),
    orderData: jsonb("order_data"),
    tags: jsonb("tags"),
    customFields: jsonb("custom_fields"),

    subscriptionDate: timestamp("subscription_date"),
    unsubscribeDate: timestamp("unsubscribe_date"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("users_email_lower_idx").on(table.emailLower),
    index("users_user_type_idx").on(table.userType),
    index("users_country_idx").on(table.country),
    index("users_consent_email_idx").on(table.consentEmail),
    index("users_status_idx").on(table.status),
    index("users_source_idx").on(table.source),
    index("users_created_at_idx").on(table.createdAt),
    index("users_user_type_country_idx").on(table.userType, table.country),
    index("users_user_type_consent_email_idx").on(table.userType, table.consentEmail),
    index("users_user_type_status_idx").on(table.userType, table.status),
  ]
);

// ============================================================
// SEGMENTS
// ============================================================
export const segmentsTable = pgTable(
  "segments",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    folder: varchar("folder", { length: 255 }),
    rules: jsonb("rules").notNull().default([]),
    userCount: integer("user_count").default(0),
    isActive: boolean("is_active").default(true),
    refreshInterval: varchar("refresh_interval", { length: 20 }).default("daily"),
    lastCalculated: timestamp("last_calculated"),
    dailyActiveCampaignExport: boolean("daily_active_campaign_export").default(false),
    lastActiveCampaignExport: timestamp("last_active_campaign_export"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("segments_folder_idx").on(table.folder),
    index("segments_is_active_idx").on(table.isActive),
  ]
);

// ============================================================
// SEGMENT HISTORY
// ============================================================
export const segmentHistoryTable = pgTable(
  "segment_history",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    segmentId: text("segment_id")
      .notNull()
      .references(() => segmentsTable.id, { onDelete: "cascade" }),
    snapshotDate: timestamp("snapshot_date").notNull(),
    counts: jsonb("counts"),
    entered24h: integer("entered_24h").default(0),
    exited24h: integer("exited_24h").default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("segment_history_segment_id_idx").on(table.segmentId),
    index("segment_history_snapshot_date_idx").on(table.snapshotDate),
  ]
);

// ============================================================
// CAMPAIGNS
// ============================================================
export const campaignsTable = pgTable(
  "campaigns",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    name: varchar("name", { length: 255 }).notNull(),
    slug: varchar("slug", { length: 255 }).notNull(),
    folder: varchar("folder", { length: 255 }),
    segmentId: text("segment_id"),
    sendgridTemplateId: varchar("sendgrid_template_id", { length: 255 }),
    fromEmail: varchar("from_email", { length: 255 }),
    fromName: varchar("from_name", { length: 255 }),
    subjectOverride: text("subject_override"),
    category: varchar("category", { length: 255 }),
    asmGroupId: integer("asm_group_id"),
    ipPool: varchar("ip_pool", { length: 255 }),
    sendAt: integer("send_at"),
    status: varchar("status", { length: 20 }).notNull().default("draft"),
    parentCampaignId: text("parent_campaign_id"),
    templateConfig: jsonb("template_config"),
    stats: jsonb("stats").default({
      processed: 0,
      delivered: 0,
      opens: 0,
      unique_opens: 0,
      clicks: 0,
      unique_clicks: 0,
      bounces: 0,
      spam: 0,
      blocks: 0,
      deferred: 0,
    }),
    totalEmails: integer("total_emails").default(0),
    optOutCount: integer("opt_out_count").default(0),
    sentCount: integer("sent_count").default(0),
    failedCount: integer("failed_count").default(0),
    lastProcessedOffset: integer("last_processed_offset").default(0),
    lastProcessedEmail: varchar("last_processed_email", { length: 255 }),
    startedAt: timestamp("started_at"),
    completedAt: timestamp("completed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("campaigns_slug_idx").on(table.slug),
    index("campaigns_status_idx").on(table.status),
    index("campaigns_segment_id_idx").on(table.segmentId),
    index("campaigns_folder_idx").on(table.folder),
  ]
);

// ============================================================
// RECIPIENTS
// ============================================================
export const recipientsTable = pgTable(
  "recipients",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => campaignsTable.id, { onDelete: "cascade" }),
    userId: text("user_id"),
    email: varchar("email", { length: 255 }).notNull(),
    personalization: jsonb("personalization").default({}),
    status: varchar("status", { length: 20 }).notNull().default("queued"),
    error: text("error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("recipients_campaign_email_idx").on(table.campaignId, table.email),
    index("recipients_campaign_id_idx").on(table.campaignId),
    index("recipients_status_idx").on(table.status),
  ]
);

// ============================================================
// CAMPAIGN EVENTS
// ============================================================
export const campaignEventsTable = pgTable(
  "campaign_events",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => campaignsTable.id, { onDelete: "cascade" }),
    recipientId: text("recipient_id"),
    type: varchar("type", { length: 30 }).notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    ts: timestamp("ts").notNull(),
    payload: jsonb("payload").default({}),
    sgEventId: varchar("sg_event_id", { length: 255 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("campaign_events_sg_event_id_idx").on(table.sgEventId),
    index("campaign_events_campaign_id_idx").on(table.campaignId),
    index("campaign_events_type_idx").on(table.type),
    index("campaign_events_email_idx").on(table.email),
  ]
);

// ============================================================
// EMAIL TEMPLATES
// ============================================================
export const emailTemplatesTable = pgTable(
  "email_templates",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description").default(""),
    subject: varchar("subject", { length: 500 }).default(""),
    preheader: varchar("preheader", { length: 500 }).default(""),
    modules: jsonb("modules").default([]),
    languageVersions: jsonb("language_versions"),
    globalConfig: jsonb("global_config").default({
      backgroundColor: "#ffffff",
      contentWidth: "600px",
      fontFamily: "Arial, sans-serif",
    }),
    utmConfig: jsonb("utm_config"),
    status: varchar("status", { length: 20 }).default("draft"),
    sendgridTemplateId: varchar("sendgrid_template_id", { length: 255 }),
    sendgridVersionId: varchar("sendgrid_version_id", { length: 255 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("email_templates_status_idx").on(table.status)]
);

// ============================================================
// EMAIL MODULES
// ============================================================
export const emailModulesTable = pgTable(
  "email_modules",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    name: varchar("name", { length: 255 }).notNull(),
    type: varchar("type", { length: 50 }).notNull(),
    description: text("description").default(""),
    config: jsonb("config").default({}),
    htmlTemplate: text("html_template").default(""),
    languages: jsonb("languages"),
    isDefault: boolean("is_default").default(false),
    isReusable: boolean("is_reusable").default(false),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("email_modules_type_idx").on(table.type),
    index("email_modules_is_reusable_idx").on(table.isReusable),
  ]
);

// ============================================================
// MODULE STYLES
// ============================================================
export const moduleStylesTable = pgTable(
  "module_styles",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    moduleType: varchar("module_type", { length: 50 }).notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    label: varchar("label", { length: 255 }),
    htmlTemplate: text("html_template").default(""),
    isDefault: boolean("is_default").default(false),
    isActive: boolean("is_active").default(true),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("module_styles_type_name_idx").on(table.moduleType, table.name),
    index("module_styles_module_type_idx").on(table.moduleType),
  ]
);

// ============================================================
// ORDERS
// ============================================================
export const ordersTable = pgTable(
  "orders",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    orderId: varchar("order_id", { length: 255 }).notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    emailLower: varchar("email_lower", { length: 255 }).notNull(),
    totalPrice: real("total_price"),
    currency: varchar("currency", { length: 10 }),
    country: varchar("country", { length: 100 }),
    items: jsonb("items").default([]),
    addresses: jsonb("addresses"),
    dateTime: timestamp("date_time"),
    orderType: varchar("order_type", { length: 50 }),
    status: varchar("status", { length: 50 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("orders_order_id_idx").on(table.orderId),
    index("orders_email_lower_idx").on(table.emailLower),
    index("orders_date_time_idx").on(table.dateTime),
  ]
);

// ============================================================
// CARTS
// ============================================================
export const cartsTable = pgTable(
  "carts",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    orderNumber: varchar("order_number", { length: 255 }),
    email: varchar("email", { length: 255 }).notNull(),
    emailLower: varchar("email_lower", { length: 255 }).notNull(),
    items: jsonb("items").default([]),
    cartTotal: real("cart_total"),
    currency: varchar("currency", { length: 10 }),
    country: varchar("country", { length: 100 }),
    status: varchar("status", { length: 50 }).default("active"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("carts_order_number_idx").on(table.orderNumber),
    index("carts_email_lower_idx").on(table.emailLower),
  ]
);

// ============================================================
// WORKFLOWS
// ============================================================
export const workflowsTable = pgTable(
  "workflows",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    segmentId: text("segment_id"),
    fromName: varchar("from_name", { length: 255 }),
    fromEmail: varchar("from_email", { length: 255 }),
    steps: jsonb("steps").default([]),
    status: varchar("status", { length: 20 }).default("draft"),
    stats: jsonb("stats").default({}),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("workflows_status_idx").on(table.status)]
);

// ============================================================
// WORKFLOW RUNS
// ============================================================
export const workflowRunsTable = pgTable(
  "workflow_runs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    workflowId: text("workflow_id")
      .notNull()
      .references(() => workflowsTable.id, { onDelete: "cascade" }),
    userId: text("user_id"),
    userEmail: varchar("user_email", { length: 255 }),
    triggerData: jsonb("trigger_data"),
    currentStepIndex: integer("current_step_index").default(0),
    status: varchar("status", { length: 20 }).default("pending"),
    startedAt: timestamp("started_at"),
    completedAt: timestamp("completed_at"),
    lastMessageSentAt: timestamp("last_message_sent_at"),
    leftSegmentAt: timestamp("left_segment_at"),
    error: text("error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("workflow_runs_workflow_id_idx").on(table.workflowId),
    index("workflow_runs_status_idx").on(table.status),
    index("workflow_runs_workflow_status_idx").on(table.workflowId, table.status),
  ]
);

// ============================================================
// WORKFLOW MESSAGES
// ============================================================
export const workflowMessagesTable = pgTable(
  "workflow_messages",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    workflowId: text("workflow_id").notNull(),
    workflowRunId: text("workflow_run_id"),
    stepId: text("step_id"),
    stepIndex: integer("step_index").notNull().default(0),
    userId: text("user_id"),
    userEmail: varchar("user_email", { length: 255 }),
    sendgridTemplateId: varchar("sendgrid_template_id", { length: 255 }),
    subject: text("subject"),
    fromEmail: varchar("from_email", { length: 255 }),
    fromName: varchar("from_name", { length: 255 }),
    asmGroupId: integer("asm_group_id"),
    personalizations: jsonb("personalizations"),
    scheduledFor: timestamp("scheduled_for"),
    status: varchar("status", { length: 20 }).default("pending"),
    sentAt: timestamp("sent_at"),
    sendgridMessageId: varchar("sendgrid_message_id", { length: 255 }),
    error: text("error"),
    attempts: integer("attempts").default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("workflow_messages_workflow_id_idx").on(table.workflowId),
    index("workflow_messages_status_idx").on(table.status),
    index("workflow_messages_status_scheduled_idx").on(table.status, table.scheduledFor),
    index("workflow_messages_workflow_run_id_idx").on(table.workflowRunId),
  ]
);

// ============================================================
// WORKFLOW PROCESSED ENTRIES
// ============================================================
export const workflowProcessedEntriesTable = pgTable(
  "workflow_processed_entries",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    workflowId: text("workflow_id").notNull(),
    userEmail: varchar("user_email", { length: 255 }).notNull(),
    userId: text("user_id"),
    processedAt: timestamp("processed_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("workflow_processed_workflow_email_idx").on(
      table.workflowId,
      table.userEmail
    ),
  ]
);

// ============================================================
// OPT OUTS
// ============================================================
export const optOutsTable = pgTable(
  "opt_outs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    email: varchar("email", { length: 255 }).notNull(),
    emailLower: varchar("email_lower", { length: 255 }).notNull(),
    country: varchar("country", { length: 100 }),
    source: varchar("source", { length: 100 }),
    optedOutAt: timestamp("opted_out_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("opt_outs_email_lower_idx").on(table.emailLower),
  ]
);

// ============================================================
// UNKNOWN USERS
// ============================================================
export const unknownUsersTable = pgTable(
  "unknown_users",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    email: varchar("email", { length: 255 }).notNull(),
    emailLower: varchar("email_lower", { length: 255 }).notNull(),
    source: varchar("source", { length: 100 }),
    country: varchar("country", { length: 100 }),
    currency: varchar("currency", { length: 10 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("unknown_users_email_lower_idx").on(table.emailLower),
  ]
);

// ============================================================
// PIXEL QUEUE
// ============================================================
export const pixelQueueTable = pgTable(
  "pixel_queue",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    type: varchar("type", { length: 50 }).notNull(),
    payload: jsonb("payload").default({}),
    status: varchar("status", { length: 20 }).default("pending"),
    attempts: integer("attempts").default(0),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("pixel_queue_status_idx").on(table.status),
    index("pixel_queue_type_idx").on(table.type),
  ]
);

// ============================================================
// SYSTEM JOBS
// ============================================================
export const systemJobsTable = pgTable(
  "system_jobs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    jobType: varchar("job_type", { length: 50 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("pending"),
    progress: integer("progress").default(0),
    totalItems: integer("total_items").default(0),
    processedItems: integer("processed_items").default(0),
    logs: jsonb("logs").default([]),
    result: jsonb("result"),
    error: text("error"),
    startedAt: timestamp("started_at"),
    completedAt: timestamp("completed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("system_jobs_job_type_idx").on(table.jobType),
    index("system_jobs_status_idx").on(table.status),
  ]
);

// ============================================================
// EXPORT JOBS (ActiveCampaign)
// ============================================================
export const exportJobsTable = pgTable(
  "export_jobs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    segmentId: text("segment_id").notNull(),
    segmentName: varchar("segment_name", { length: 255 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("pending"),
    currentPhase: varchar("current_phase", { length: 20 }).default("sync"),
    totalContacts: integer("total_contacts").default(0),
    processedContacts: integer("processed_contacts").default(0),
    successfulContacts: integer("successful_contacts").default(0),
    failedContacts: integer("failed_contacts").default(0),
    progress: integer("progress").default(0),
    syncedContactIds: jsonb("synced_contact_ids").default([]),
    logs: jsonb("logs").default([]),
    failedContactDetails: jsonb("failed_contact_details").default([]),
    startedAt: timestamp("started_at"),
    completedAt: timestamp("completed_at"),
    pausedAt: timestamp("paused_at"),
    cancelledAt: timestamp("cancelled_at"),
    checkpoint: jsonb("checkpoint"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("export_jobs_segment_id_idx").on(table.segmentId),
    index("export_jobs_status_idx").on(table.status),
  ]
);

// ============================================================
// USER EMAIL INTERACTIONS
// ============================================================
export const userEmailInteractionsTable = pgTable(
  "user_email_interactions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    email: varchar("email", { length: 255 }).notNull(),
    emailLower: varchar("email_lower", { length: 255 }).notNull(),
    stats: jsonb("stats").default({}),
    engagement: jsonb("engagement").default({}),
    recentEvents: jsonb("recent_events").default([]),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("user_email_interactions_email_lower_idx").on(table.emailLower),
  ]
);

// ============================================================
// PROFILE HISTORY
// ============================================================
export const profileHistoryTable = pgTable(
  "profile_history",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    userId: text("user_id").notNull(),
    field: varchar("field", { length: 255 }).notNull(),
    oldValue: jsonb("old_value"),
    newValue: jsonb("new_value"),
    changeType: varchar("change_type", { length: 20 }).notNull(),
    source: varchar("source", { length: 100 }),
    timestamp: timestamp("timestamp").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("profile_history_user_id_idx").on(table.userId),
    index("profile_history_timestamp_idx").on(table.timestamp),
  ]
);

// ============================================================
// IMAGE FOLDERS
// ============================================================
export const imageFoldersTable = pgTable("image_folders", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => nanoid()),
  name: varchar("name", { length: 255 }).notNull(),
  parentId: text("parent_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// ============================================================
// LIBRARY IMAGES
// ============================================================
export const libraryImagesTable = pgTable(
  "library_images",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    fileName: varchar("file_name", { length: 500 }).notNull(),
    originalFileName: varchar("original_file_name", { length: 500 }),
    mimeType: varchar("mime_type", { length: 50 }).notNull(),
    fileSize: integer("file_size").notNull(),
    width: integer("width"),
    height: integer("height"),
    altText: text("alt_text").default(""),
    folderId: text("folder_id"),
    storageProvider: varchar("storage_provider", { length: 50 }).default("s3"),
    bucket: varchar("bucket", { length: 255 }),
    objectKey: varchar("object_key", { length: 500 }),
    cdnUrl: text("cdn_url").notNull(),
    isDeleted: boolean("is_deleted").default(false),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("library_images_folder_id_idx").on(table.folderId),
    index("library_images_is_deleted_idx").on(table.isDeleted),
  ]
);

// ============================================================
// IMAGE USAGE
// ============================================================
export const imageUsageTable = pgTable(
  "image_usage",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    imageId: text("image_id").notNull(),
    entityType: varchar("entity_type", { length: 50 }).notNull(),
    entityId: text("entity_id").notNull(),
    fieldPath: varchar("field_path", { length: 255 }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("image_usage_image_id_idx").on(table.imageId),
    index("image_usage_entity_idx").on(table.entityType, table.entityId),
  ]
);

// ============================================================
// CSV EXPORT JOBS
// ============================================================
export const csvExportJobsTable = pgTable(
  "csv_export_jobs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    segmentId: text("segment_id"),
    segmentName: varchar("segment_name", { length: 255 }),
    status: varchar("status", { length: 20 }).notNull().default("pending"),
    progress: integer("progress").default(0),
    totalUsers: integer("total_users").default(0),
    processedUsers: integer("processed_users").default(0),
    fileName: varchar("file_name", { length: 500 }),
    fileUrl: text("file_url"),
    logs: jsonb("logs").default([]),
    error: text("error"),
    startedAt: timestamp("started_at"),
    completedAt: timestamp("completed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("csv_export_jobs_status_idx").on(table.status)]
);

// ============================================================
// RELATIONS
// ============================================================
export const segmentsRelations = relations(segmentsTable, ({ many }) => ({
  history: many(segmentHistoryTable),
}));

export const segmentHistoryRelations = relations(
  segmentHistoryTable,
  ({ one }) => ({
    segment: one(segmentsTable, {
      fields: [segmentHistoryTable.segmentId],
      references: [segmentsTable.id],
    }),
  })
);

export const campaignsRelations = relations(campaignsTable, ({ many }) => ({
  recipients: many(recipientsTable),
  events: many(campaignEventsTable),
}));

export const recipientsRelations = relations(recipientsTable, ({ one }) => ({
  campaign: one(campaignsTable, {
    fields: [recipientsTable.campaignId],
    references: [campaignsTable.id],
  }),
}));

export const campaignEventsRelations = relations(
  campaignEventsTable,
  ({ one }) => ({
    campaign: one(campaignsTable, {
      fields: [campaignEventsTable.campaignId],
      references: [campaignsTable.id],
    }),
  })
);

export const workflowsRelations = relations(workflowsTable, ({ many }) => ({
  runs: many(workflowRunsTable),
}));

export const workflowRunsRelations = relations(
  workflowRunsTable,
  ({ one }) => ({
    workflow: one(workflowsTable, {
      fields: [workflowRunsTable.workflowId],
      references: [workflowsTable.id],
    }),
  })
);

// ============================================================
// BRANDBOOK - Design tokens + brand voice + guidelines
// ============================================================
export const brandbookTable = pgTable("brandbook", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => nanoid()),
  name: varchar("name", { length: 255 }).notNull(),
  isActive: boolean("is_active").default(true),
  colors: jsonb("colors").default({}),
  fonts: jsonb("fonts").default({}),
  spacing: jsonb("spacing").default({}),
  borderRadius: jsonb("border_radius").default({}),
  shadows: jsonb("shadows").default({}),
  logos: jsonb("logos").default({}),
  brandVoice: jsonb("brand_voice").default({}),
  guidelines: text("guidelines"),
  // Phase 2: structured visual identity for image generation. Replaces the markdown
  // Visual Direction in agent_configs.creative-director.instructions.
  visualIdentity: jsonb("visual_identity").default({}),
  // Approved hero shots used as style anchors for series consistency (Phase 5).
  styleReferenceImages: jsonb("style_reference_images").default([]),
  // Real product reference images preserved during AI generation (Phase 4 product hero path).
  productAssets: jsonb("product_assets").default([]),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// ============================================================
// AGENT CONFIGS - Editable agent prompts
// ============================================================
export const agentConfigsTable = pgTable(
  "agent_configs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    agentId: varchar("agent_id", { length: 100 }).notNull(),
    displayName: varchar("display_name", { length: 255 }).notNull(),
    description: text("description"),
    instructions: text("instructions"),
    skills: text("skills"),
    guardrails: text("guardrails"),
    workflow: text("workflow"),
    aiModel: varchar("ai_model", { length: 100 }),
    temperature: real("temperature").default(0.7),
    maxTokens: integer("max_tokens").default(2048),
    enabled: boolean("enabled").default(true),
    useBrandbook: boolean("use_brandbook").default(false),
    humanModelIds: jsonb("human_model_ids").default([]),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("agent_configs_agent_id_idx").on(table.agentId),
  ]
);

// ============================================================
// HUMAN MODELS - Model images for virtual try-on
// ============================================================
export const humanModelsTable = pgTable(
  "human_models",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    name: varchar("name", { length: 255 }).notNull(),
    gender: varchar("gender", { length: 20 }).notNull(),
    garmentType: varchar("garment_type", { length: 20 }).notNull().default("upper"),
    imageUrl: text("image_url").notNull(),
    thumbnailUrl: text("thumbnail_url"),
    objectKey: varchar("object_key", { length: 500 }),
    fileSize: integer("file_size"),
    width: integer("width"),
    height: integer("height"),
    isActive: boolean("is_active").default(true),
    tags: jsonb("tags").default([]),
    metadata: jsonb("metadata").default({}),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("human_models_gender_idx").on(table.gender),
    index("human_models_is_active_idx").on(table.isActive),
  ]
);

// ============================================================
// GENERATED IMAGES - Track all AI-generated images
// ============================================================
export const generatedImagesTable = pgTable(
  "generated_images",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    type: varchar("type", { length: 30 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("pending"),
    sourceImageUrl: text("source_image_url"),
    humanModelId: text("human_model_id"),
    scenePreset: varchar("scene_preset", { length: 50 }),
    prompt: text("prompt"),
    resultImageUrl: text("result_image_url"),
    resultObjectKey: varchar("result_object_key", { length: 500 }),
    falRequestId: varchar("fal_request_id", { length: 255 }),
    falModel: varchar("fal_model", { length: 255 }),
    processingTimeMs: integer("processing_time_ms"),
    parameters: jsonb("parameters").default({}),
    error: text("error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("generated_images_type_idx").on(table.type),
    index("generated_images_status_idx").on(table.status),
  ]
);

// ============================================================
// SOCIAL MEDIA POSTS
// ============================================================
export const socialMediaPostsTable = pgTable(
  "social_media_posts",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => nanoid()),
    platform: varchar("platform", { length: 20 }).notNull(), // instagram, tiktok, facebook, linkedin
    contentType: varchar("content_type", { length: 20 }).notNull(), // post, story, reel, carousel, video
    caption: text("caption"),
    hashtags: jsonb("hashtags").default([]), // string[]
    imageIds: jsonb("image_ids").default([]), // string[] → generatedImagesTable
    videoId: text("video_id"),
    dimensions: jsonb("dimensions"), // { width, height }
    status: varchar("status", { length: 20 }).notNull().default("draft"), // draft, ready
    metadata: jsonb("metadata").default({}),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("social_media_posts_platform_idx").on(table.platform),
    index("social_media_posts_content_type_idx").on(table.contentType),
    index("social_media_posts_status_idx").on(table.status),
    index("social_media_posts_created_at_idx").on(table.createdAt),
  ]
);

// ============================================================
// INSTAGRAM CONNECTIONS
// ============================================================
export const instagramConnectionsTable = pgTable(
  "instagram_connections",
  {
    id: text("id").primaryKey().$defaultFn(() => nanoid()),
    instagramUserId: varchar("instagram_user_id", { length: 100 }).notNull(),
    instagramUsername: varchar("instagram_username", { length: 100 }),
    accessToken: text("access_token").notNull(),
    tokenExpiresAt: timestamp("token_expires_at").notNull(),
    tokenType: varchar("token_type", { length: 20 }).default("long_lived"),
    profilePictureUrl: text("profile_picture_url"),
    isActive: boolean("is_active").default(true),
    lastRefreshedAt: timestamp("last_refreshed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("ig_connections_ig_user_id_idx").on(table.instagramUserId),
    index("ig_connections_is_active_idx").on(table.isActive),
    index("ig_connections_token_expires_idx").on(table.tokenExpiresAt),
  ]
);

// ============================================================
// SCHEDULED POSTS (Instagram publishing queue)
// ============================================================
export const scheduledPostsTable = pgTable(
  "scheduled_posts",
  {
    id: text("id").primaryKey().$defaultFn(() => nanoid()),
    socialMediaPostId: text("social_media_post_id").notNull(),
    instagramConnectionId: text("instagram_connection_id").notNull(),
    scheduledAt: integer("scheduled_at").notNull(),
    status: varchar("status", { length: 20 }).notNull().default("scheduled"),
    publishType: varchar("publish_type", { length: 20 }).notNull(),
    instagramMediaId: varchar("instagram_media_id", { length: 100 }),
    instagramPermalink: text("instagram_permalink"),
    error: text("error"),
    attemptCount: integer("attempt_count").default(0),
    publishedAt: timestamp("published_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("scheduled_posts_status_idx").on(table.status),
    index("scheduled_posts_scheduled_at_idx").on(table.scheduledAt),
    index("scheduled_posts_social_media_post_idx").on(table.socialMediaPostId),
    index("scheduled_posts_connection_idx").on(table.instagramConnectionId),
  ]
);

// ============================================================
// SYSTEM SETTINGS (single-row key/value config)
// ============================================================
export const systemSettingsTable = pgTable(
  "system_settings",
  {
    key: varchar("key", { length: 100 }).primaryKey(),
    value: jsonb("value").notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  }
);

// ============================================================
// TYPE EXPORTS
// ============================================================
export type UserRecord = typeof usersTable.$inferSelect;
export type InsertUserRecord = typeof usersTable.$inferInsert;
export type SegmentRecord = typeof segmentsTable.$inferSelect;
export type InsertSegmentRecord = typeof segmentsTable.$inferInsert;
export type CampaignRecord = typeof campaignsTable.$inferSelect;
export type InsertCampaignRecord = typeof campaignsTable.$inferInsert;
export type RecipientRecord = typeof recipientsTable.$inferSelect;
export type InsertRecipientRecord = typeof recipientsTable.$inferInsert;
export type CampaignEventRecord = typeof campaignEventsTable.$inferSelect;
export type InsertCampaignEventRecord = typeof campaignEventsTable.$inferInsert;
export type EmailTemplateRecord = typeof emailTemplatesTable.$inferSelect;
export type InsertEmailTemplateRecord = typeof emailTemplatesTable.$inferInsert;
export type EmailModuleRecord = typeof emailModulesTable.$inferSelect;
export type InsertEmailModuleRecord = typeof emailModulesTable.$inferInsert;
export type ModuleStyleRecord = typeof moduleStylesTable.$inferSelect;
export type InsertModuleStyleRecord = typeof moduleStylesTable.$inferInsert;
export type OrderRecord = typeof ordersTable.$inferSelect;
export type InsertOrderRecord = typeof ordersTable.$inferInsert;
export type CartRecord = typeof cartsTable.$inferSelect;
export type InsertCartRecord = typeof cartsTable.$inferInsert;
export type WorkflowRecord = typeof workflowsTable.$inferSelect;
export type InsertWorkflowRecord = typeof workflowsTable.$inferInsert;
export type WorkflowRunRecord = typeof workflowRunsTable.$inferSelect;
export type OptOutRecord = typeof optOutsTable.$inferSelect;
export type UnknownUserRecord = typeof unknownUsersTable.$inferSelect;
export type SystemJobRecord = typeof systemJobsTable.$inferSelect;
export type InsertSystemJobRecord = typeof systemJobsTable.$inferInsert;
export type ExportJobRecord = typeof exportJobsTable.$inferSelect;
export type UserEmailInteractionRecord = typeof userEmailInteractionsTable.$inferSelect;
export type ProfileHistoryRecord = typeof profileHistoryTable.$inferSelect;
export type ImageFolderRecord = typeof imageFoldersTable.$inferSelect;
export type LibraryImageRecord = typeof libraryImagesTable.$inferSelect;
export type ImageUsageRecord = typeof imageUsageTable.$inferSelect;
export type CsvExportJobRecord = typeof csvExportJobsTable.$inferSelect;
export type BrandbookRecord = typeof brandbookTable.$inferSelect;
export type InsertBrandbookRecord = typeof brandbookTable.$inferInsert;
export type AgentConfigRecord = typeof agentConfigsTable.$inferSelect;
export type InsertAgentConfigRecord = typeof agentConfigsTable.$inferInsert;
export type HumanModelRecord = typeof humanModelsTable.$inferSelect;
export type InsertHumanModelRecord = typeof humanModelsTable.$inferInsert;
export type GeneratedImageRecord = typeof generatedImagesTable.$inferSelect;
export type InsertGeneratedImageRecord = typeof generatedImagesTable.$inferInsert;
export type SocialMediaPostRecord = typeof socialMediaPostsTable.$inferSelect;
export type InsertSocialMediaPostRecord = typeof socialMediaPostsTable.$inferInsert;
export type InstagramConnectionRecord = typeof instagramConnectionsTable.$inferSelect;
export type InsertInstagramConnectionRecord = typeof instagramConnectionsTable.$inferInsert;
export type ScheduledPostRecord = typeof scheduledPostsTable.$inferSelect;
export type InsertScheduledPostRecord = typeof scheduledPostsTable.$inferInsert;
