import { db } from '../db';
import {
  workflowsTable,
  workflowRunsTable,
  workflowMessagesTable,
  workflowProcessedEntriesTable,
  segmentsTable,
  usersTable,
  unknownUsersTable,
  cartsTable,
} from '@shared/pg-schema';
import { eq, and, or, desc, asc, sql, inArray, count, lte, ilike } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { segmentationService } from './segmentation-service.js';
import { userRepository } from './user-repository.js';

// Re-export types used by consumers of this service
export type TriggerType = 'segment_entry';
export type DelayUnit = 'hours' | 'days' | 'weeks';
export type WorkflowStatus = 'draft' | 'active' | 'paused' | 'archived';
export type WorkflowRunStatus = 'active' | 'completed' | 'failed' | 'cancelled';
export type WorkflowMessageStatus = 'pending' | 'sent' | 'failed' | 'cancelled' | 'sending';

export const WORKFLOW_LANGUAGES = ['ro', 'sr', 'hr', 'sl', 'bg'] as const;
export type WorkflowLanguage = typeof WORKFLOW_LANGUAGES[number];

export interface ILocalizedContent {
  title?: string;
  message?: string;
  ctaName?: string;
  ctaLink?: string;
}

export const COUNTRY_TO_LANGUAGE: Record<string, WorkflowLanguage> = {
  'RO': 'ro', 'ROM': 'ro', 'ROU': 'ro',
  'RS': 'sr', 'SRB': 'sr', 'SR': 'sr',
  'HR': 'hr', 'HRV': 'hr', 'CRO': 'hr',
  'SI': 'sl', 'SL': 'sl', 'SVN': 'sl',
  'BG': 'bg', 'BGR': 'bg',
};

export interface IWorkflowStep {
  _id: string;
  order: number;
  name: string;
  delayAmount: number;
  delayUnit: DelayUnit;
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
  useInlineContent?: boolean;
  emailSubject?: string;
  emailBody?: string;
  couponCode?: string;
  generatedHtml?: string;
  contentTitle?: string;
  contentMessage?: string;
  contentCtaName?: string;
  contentCtaLink?: string;
  localizedContent?: Partial<Record<WorkflowLanguage, ILocalizedContent>>;
}

export interface IWorkflowStats {
  totalRuns: number;
  activeRuns: number;
  completedRuns: number;
  totalMessagesSent: number;
  totalMessagesFailed: number;
}

// Row types from Drizzle tables (replacing Mongoose Document interfaces)
export type WorkflowRow = typeof workflowsTable.$inferSelect;
export type WorkflowRunRow = typeof workflowRunsTable.$inferSelect;
export type WorkflowMessageRow = typeof workflowMessagesTable.$inferSelect;
export type WorkflowProcessedEntryRow = typeof workflowProcessedEntriesTable.$inferSelect;

// Simplified: Workflows are segment-based only
export interface CreateWorkflowInput {
  name: string;
  description?: string;
  segmentId: string;
  fromName?: string;
  fromEmail?: string;
  steps: Array<{
    name: string;
    delayAmount: number;
    delayUnit: DelayUnit;
    sendgridTemplateId: string;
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
  }>;
}

export interface UpdateWorkflowInput extends Partial<CreateWorkflowInput> {
  status?: WorkflowStatus;
}

function calculateDelayMs(amount: number, unit: DelayUnit): number {
  switch (unit) {
    case 'hours':
      return amount * 60 * 60 * 1000;
    case 'days':
      return amount * 24 * 60 * 60 * 1000;
    case 'weeks':
      return amount * 7 * 24 * 60 * 60 * 1000;
    default:
      return amount * 60 * 60 * 1000;
  }
}

// Standardize country codes to: ro, sl, hr, sr (lowercase)
function standardizeCountryCode(country: string | undefined | null): string {
  if (!country) return '';
  const upper = country.toUpperCase().trim();
  const countryMap: Record<string, string> = {
    'RO': 'ro', 'SI': 'sl', 'SL': 'sl', 'HR': 'hr', 'RS': 'sr', 'SR': 'sr', 'BG': 'bg',
  };
  return countryMap[upper] || country.toLowerCase();
}

// Helper to get localized content based on user's country
function getLocalizedContent(step: IWorkflowStep, userCountry?: string): { title?: string; message?: string; ctaName?: string; ctaLink?: string } {
  const countryUpper = (userCountry || '').toUpperCase();
  const language = COUNTRY_TO_LANGUAGE[countryUpper];

  console.log(`Localization: country="${userCountry}" -> countryUpper="${countryUpper}" -> language="${language}"`);
  console.log(`Step localizedContent exists: ${!!step.localizedContent}, type: ${step.localizedContent ? typeof step.localizedContent : 'undefined'}`);

  let localized: ILocalizedContent | undefined;
  if (language && step.localizedContent) {
    const localizedMap = step.localizedContent as any;
    if (typeof localizedMap === 'object') {
      const availableKeys = Object.keys(localizedMap);
      console.log(`Object keys: ${availableKeys.join(', ')}`);
      localized = localizedMap[language];
      console.log(`Object["${language}"] result: ${localized ? 'found' : 'undefined'}`);
    }
  }

  const result = {
    title: localized?.title || step.contentTitle,
    message: localized?.message || step.contentMessage,
    ctaName: localized?.ctaName || step.contentCtaName,
    ctaLink: localized?.ctaLink || step.contentCtaLink,
  };

  console.log(`Final content: using ${localized ? 'localized' : 'default'} content, message preview: "${(result.message || '').substring(0, 50)}..."`);

  return result;
}

// Helper to get user's most recent abandoned cart for variable substitution
async function getUserAbandonedCart(email: string): Promise<any | null> {
  try {
    const [cart] = await db
      .select()
      .from(cartsTable)
      .where(
        and(
          eq(cartsTable.emailLower, email.toLowerCase()),
          eq(cartsTable.status, 'abandoned')
        )
      )
      .orderBy(desc(cartsTable.updatedAt))
      .limit(1);
    return cart || null;
  } catch (err) {
    console.error('Error fetching user cart:', err);
    return null;
  }
}

// Helper to get variable value from nested path
function getVariableValue(variables: Record<string, any>, path: string): any {
  const parts = path.split('.');
  let value: any = variables;
  for (const part of parts) {
    if (value === null || value === undefined) return undefined;
    value = value[part];
  }
  return value;
}

// Helper to check if a value is "truthy" for conditionals
function isTruthy(value: any): boolean {
  if (value === null || value === undefined || value === '' || value === false || value === 0) return false;
  if (Array.isArray(value) && value.length === 0) return false;
  return true;
}

// Helper to substitute variables in content
function substituteVariables(content: string, variables: Record<string, any>): string {
  if (!content) return content;

  let result = content;

  // Process conditionals: {{#if variable}}...{{else}}...{{/if}}
  let iterations = 0;
  const maxIterations = 50;

  while (result.includes('{{#if') && iterations < maxIterations) {
    iterations++;
    const ifPattern = /\{\{#if\s+(!?)([^}]+)\}\}((?:(?!\{\{#if)[\s\S])*?)\{\{\/if\}\}/;
    const match = result.match(ifPattern);
    if (!match) break;

    const [fullMatch, negation, conditionPath, innerContent] = match;
    const trimmedPath = conditionPath.trim();
    const value = getVariableValue(variables, trimmedPath);
    let conditionMet = isTruthy(value);
    if (negation === '!') conditionMet = !conditionMet;

    const elsePattern = /^([\s\S]*?)\{\{else\}\}([\s\S]*)$/;
    const elseMatch = innerContent.match(elsePattern);

    let replacement: string;
    if (elseMatch) {
      const [, ifContent, elseContent] = elseMatch;
      replacement = conditionMet ? ifContent : elseContent;
    } else {
      replacement = conditionMet ? innerContent : '';
    }
    result = result.replace(fullMatch, replacement);
  }

  if (iterations >= maxIterations) {
    console.warn('Max iterations reached in conditional processing - possible malformed template');
  }

  // Substitute simple variables: {{variable}}
  result = result.replace(/\{\{([^}#\/]+)\}\}/g, (match, varPath) => {
    const path = varPath.trim();
    if (path.startsWith('if') || path.startsWith('else') || path.startsWith('/')) {
      console.warn(`Possible malformed conditional: ${match}`);
      return match;
    }
    const value = getVariableValue(variables, path);
    if (value === null || value === undefined || value === '') {
      console.log(`Variable substitution: "${path}" resolved to empty`);
      return '';
    }
    return String(value);
  });

  return result;
}

// Convert cart SKU to CDN format
function formatSkuForCdn(sku: string): string {
  return sku ? sku.replace(/-/g, '_') : '';
}

// Build CDN image URL from SKU
function buildCdnImageUrl(sku: string): string {
  if (!sku) return '';
  const cdnSku = formatSkuForCdn(sku);
  const cdnBase = process.env.CDN_BASE_URL || '';
  return cdnBase ? `${cdnBase}/products/${cdnSku}_1.jpg?fwidth=416&quality=100` : '';
}

// Build cart variables for template substitution
function buildCartVariables(cart: any): Record<string, any> {
  if (!cart) return {};
  const items = cart.items || [];
  const firstItem = items[0] || {};
  const firstSku = firstItem.sku || '';
  return {
    productName: firstItem.name || '',
    firstProductName: firstItem.name || '',
    productNames: items.map((i: any) => i.name).join(', '),
    productPrice: firstItem.price ? `${firstItem.price}` : '',
    productSku: firstSku,
    productImage: buildCdnImageUrl(firstSku),
    total: cart.cartTotal ? `${cart.cartTotal}` : '',
    currency: cart.currency || 'EUR',
    itemCount: items.length.toString(),
    orderNumber: cart.orderNumber || '',
    items: items.map((item: any) => ({
      name: item.name || '',
      price: item.price ? `${item.price}` : '',
      quantity: item.quantity || 1,
      sku: item.sku || '',
      image: buildCdnImageUrl(item.sku || ''),
    })),
  };
}

// Helper to get user profile data with fallback to unknown_users and cart data
async function getUserProfileWithFallback(userId: string): Promise<{ email: string; first_name: string; last_name: string; country: string; currency: string } | null> {
  let profileEmail = '';
  let firstName = '';
  let lastName = '';
  let country = '';
  let currency = '';

  // Try regular user lookup first
  const user = await userRepository.findUserById(userId);
  if (user?.email) {
    profileEmail = user.email;
    firstName = user.firstName || '';
    lastName = user.lastName || '';
    country = user.country || '';
    currency = '';
  }

  // If no user found, try by email (userId might be an email)
  if (!profileEmail && userId.includes('@')) {
    const userByEmail = await userRepository.findUserByEmail(userId);
    if (userByEmail?.email) {
      profileEmail = userByEmail.email;
      firstName = userByEmail.firstName || '';
      lastName = userByEmail.lastName || '';
      country = userByEmail.country || '';
    }
  }

  // Fallback to unknown_users table
  if (!profileEmail) {
    const conditions = [];
    conditions.push(eq(unknownUsersTable.id, userId));
    if (userId.includes('@')) {
      conditions.push(eq(unknownUsersTable.emailLower, userId.toLowerCase()));
    }

    const [unknownUser] = await db
      .select()
      .from(unknownUsersTable)
      .where(conditions.length > 1 ? or(...conditions) : conditions[0])
      .limit(1);

    if (unknownUser?.email) {
      profileEmail = unknownUser.email;
      country = unknownUser.country || '';
      currency = unknownUser.currency || '';
    }
  }

  if (!profileEmail) return null;

  // If country is still empty, try to get it from the user's most recent cart
  if (!country && profileEmail) {
    try {
      const [recentCart] = await db
        .select({ country: cartsTable.country, currency: cartsTable.currency })
        .from(cartsTable)
        .where(eq(cartsTable.emailLower, profileEmail.toLowerCase()))
        .orderBy(desc(cartsTable.updatedAt))
        .limit(1);

      if (recentCart?.country) {
        country = recentCart.country;
        console.log(`Enriched country from cart: ${country} for ${profileEmail}`);
      }
      if (!currency && recentCart?.currency) {
        currency = recentCart.currency;
      }
    } catch (err) {
      // Cart lookup failed, continue without it
    }
  }

  return { email: profileEmail, first_name: firstName, last_name: lastName, country, currency };
}

// Helper to cast JSONB columns to typed objects
function parseSteps(steps: unknown): IWorkflowStep[] {
  return (steps as IWorkflowStep[]) || [];
}

function parseStats(stats: unknown): IWorkflowStats {
  const s = stats as Partial<IWorkflowStats> | null;
  return {
    totalRuns: s?.totalRuns ?? 0,
    activeRuns: s?.activeRuns ?? 0,
    completedRuns: s?.completedRuns ?? 0,
    totalMessagesSent: s?.totalMessagesSent ?? 0,
    totalMessagesFailed: s?.totalMessagesFailed ?? 0,
  };
}

class WorkflowService {
  async getAll(): Promise<WorkflowRow[]> {
    return db
      .select()
      .from(workflowsTable)
      .orderBy(desc(workflowsTable.createdAt));
  }

  async getById(id: string): Promise<WorkflowRow | null> {
    const [row] = await db
      .select()
      .from(workflowsTable)
      .where(eq(workflowsTable.id, id))
      .limit(1);
    return row || null;
  }

  async getByStatus(status: WorkflowStatus): Promise<WorkflowRow[]> {
    return db
      .select()
      .from(workflowsTable)
      .where(eq(workflowsTable.status, status))
      .orderBy(desc(workflowsTable.createdAt));
  }

  async getActiveWorkflows(): Promise<WorkflowRow[]> {
    return db
      .select()
      .from(workflowsTable)
      .where(eq(workflowsTable.status, 'active'));
  }

  async create(input: CreateWorkflowInput): Promise<WorkflowRow> {
    const steps: IWorkflowStep[] = input.steps.map((step, index) => ({
      _id: nanoid(),
      order: index,
      name: step.name,
      delayAmount: step.delayAmount,
      delayUnit: step.delayUnit,
      sendgridTemplateId: step.sendgridTemplateId,
      sendgridTemplateName: step.sendgridTemplateName,
      subject: step.subject,
      fromEmail: step.fromEmail,
      fromName: step.fromName,
      asmGroupId: step.asmGroupId,
      variableMappings: step.variableMappings || [],
      contentTitle: (step as any).contentTitle,
      contentMessage: (step as any).contentMessage,
      contentCtaName: (step as any).contentCtaName,
      contentCtaLink: (step as any).contentCtaLink,
      localizedContent: (step as any).localizedContent,
    }));

    const [workflow] = await db
      .insert(workflowsTable)
      .values({
        id: nanoid(),
        name: input.name,
        description: input.description,
        segmentId: input.segmentId,
        fromName: input.fromName,
        fromEmail: input.fromEmail,
        steps: steps as any,
        status: 'draft',
        stats: { totalRuns: 0, activeRuns: 0, completedRuns: 0, totalMessagesSent: 0, totalMessagesFailed: 0 },
      })
      .returning();

    return workflow;
  }

  async update(id: string, input: UpdateWorkflowInput): Promise<WorkflowRow | null> {
    const updateData: Record<string, any> = {};

    if (input.name !== undefined) updateData.name = input.name;
    if (input.description !== undefined) updateData.description = input.description;
    if (input.segmentId !== undefined) updateData.segmentId = input.segmentId;
    if (input.fromName !== undefined) updateData.fromName = input.fromName;
    if (input.fromEmail !== undefined) updateData.fromEmail = input.fromEmail;
    if (input.status !== undefined) updateData.status = input.status;

    if (input.steps) {
      updateData.steps = input.steps.map((step: any, index: number) => ({
        id: step.id || step._id || nanoid(),
        order: index,
        name: step.name,
        delayAmount: step.delayAmount,
        delayUnit: step.delayUnit,
        sendgridTemplateId: step.sendgridTemplateId,
        sendgridTemplateName: step.sendgridTemplateName,
        subject: step.subject,
        fromEmail: step.fromEmail,
        fromName: step.fromName,
        asmGroupId: step.asmGroupId,
        variableMappings: step.variableMappings || [],
        contentTitle: step.contentTitle,
        contentMessage: step.contentMessage,
        contentCtaName: step.contentCtaName,
        contentCtaLink: step.contentCtaLink,
        localizedContent: step.localizedContent,
      }));
    }

    updateData.updatedAt = new Date();

    const [updated] = await db
      .update(workflowsTable)
      .set(updateData)
      .where(eq(workflowsTable.id, id))
      .returning();

    return updated || null;
  }

  async updateStatus(id: string, status: WorkflowStatus): Promise<WorkflowRow | null> {
    const [updated] = await db
      .update(workflowsTable)
      .set({ status, updatedAt: new Date() })
      .where(eq(workflowsTable.id, id))
      .returning();
    return updated || null;
  }

  async delete(id: string): Promise<boolean> {
    // Cascade delete: remove all related data first
    const [runsResult, messagesResult, processedResult] = await Promise.all([
      db.delete(workflowRunsTable).where(eq(workflowRunsTable.workflowId, id)),
      db.delete(workflowMessagesTable).where(eq(workflowMessagesTable.workflowId, id)),
      db.delete(workflowProcessedEntriesTable).where(eq(workflowProcessedEntriesTable.workflowId, id)),
    ]);

    console.log(`Cascade delete for workflow ${id}: runs, messages, and processed entries removed`);

    const result = await db
      .delete(workflowsTable)
      .where(eq(workflowsTable.id, id));
    return true;
  }

  async triggerWorkflow(
    workflowId: string,
    userId: string,
    userEmail: string,
    triggerData?: Record<string, any>
  ): Promise<WorkflowRunRow | null> {
    const workflow = await this.getById(workflowId);
    if (!workflow || workflow.status !== 'active') return null;

    const steps = parseSteps(workflow.steps);
    if (steps.length === 0) return null;

    // Atomic deduplication at trigger level using unique constraint
    const wasMarked = await this.tryMarkUserProcessed(workflowId, userEmail, userId);
    if (!wasMarked) {
      console.log(`User ${userEmail} already processed for workflow ${workflowId}`);
      return null;
    }

    // Secondary safety: check for existing active run by email
    const emailLower = userEmail.toLowerCase();
    const [existingRun] = await db
      .select()
      .from(workflowRunsTable)
      .where(
        and(
          eq(workflowRunsTable.workflowId, workflowId),
          eq(workflowRunsTable.status, 'active'),
          sql`lower(${workflowRunsTable.userEmail}) = ${emailLower}`
        )
      )
      .limit(1);

    if (existingRun) {
      console.log(`User ${userEmail} already has an active run for workflow ${workflowId}`);
      return null;
    }

    const runId = nanoid();
    const [run] = await db
      .insert(workflowRunsTable)
      .values({
        id: runId,
        workflowId,
        userId,
        userEmail,
        triggerData: triggerData as any,
        currentStepIndex: 0,
        status: 'active',
        startedAt: new Date(),
      })
      .returning();

    const firstStep = steps[0];
    const delayMs = calculateDelayMs(firstStep.delayAmount, firstStep.delayUnit);
    const scheduledFor = new Date(Date.now() + delayMs);

    // Build personalizations with trigger data and content fields
    const messagePersonalizations: Record<string, any> = {
      ...triggerData,
    };

    const userCountry = triggerData?.country;
    const localizedContent = getLocalizedContent(firstStep, userCountry);
    const substitutionVars = triggerData || {};

    if (localizedContent.title) {
      messagePersonalizations.title = substituteVariables(localizedContent.title, substitutionVars);
    }
    if (localizedContent.message) {
      messagePersonalizations.message = substituteVariables(localizedContent.message, substitutionVars);
    }
    if (localizedContent.ctaName) {
      messagePersonalizations.cta_name = substituteVariables(localizedContent.ctaName, substitutionVars);
    }
    if (localizedContent.ctaLink) {
      messagePersonalizations.cta_link = substituteVariables(localizedContent.ctaLink, substitutionVars);
    }
    if (userCountry) {
      const lang = COUNTRY_TO_LANGUAGE[(userCountry || '').toUpperCase()];
      if (lang) {
        messagePersonalizations.language_code = lang;
      }
    }

    const defaultFromEmail = process.env.FROM_EMAIL || 'noreply@yourcompany.com';
    const resolvedFromEmail = firstStep.fromEmail || defaultFromEmail;

    await db.insert(workflowMessagesTable).values({
      id: nanoid(),
      workflowId,
      workflowRunId: run.id,
      stepId: firstStep.id || firstStep._id,
      stepIndex: 0,
      userId,
      userEmail,
      sendgridTemplateId: firstStep.sendgridTemplateId,
      subject: firstStep.subject,
      fromEmail: resolvedFromEmail,
      fromName: firstStep.fromName,
      asmGroupId: firstStep.asmGroupId,
      personalizations: messagePersonalizations as any,
      scheduledFor,
      status: 'pending',
    });

    // Increment workflow stats
    const currentStats = parseStats(workflow.stats);
    await db
      .update(workflowsTable)
      .set({
        stats: {
          ...currentStats,
          totalRuns: currentStats.totalRuns + 1,
          activeRuns: currentStats.activeRuns + 1,
        } as any,
        updatedAt: new Date(),
      })
      .where(eq(workflowsTable.id, workflowId));

    console.log(`Created workflow run for ${userEmail}, first message scheduled for ${scheduledFor}`);
    return run;
  }

  async getRuns(workflowId: string, limit = 1000): Promise<WorkflowRunRow[]> {
    return db
      .select()
      .from(workflowRunsTable)
      .where(eq(workflowRunsTable.workflowId, workflowId))
      .orderBy(desc(workflowRunsTable.createdAt))
      .limit(limit);
  }

  async getRunById(runId: string): Promise<WorkflowRunRow | null> {
    const [row] = await db
      .select()
      .from(workflowRunsTable)
      .where(eq(workflowRunsTable.id, runId))
      .limit(1);
    return row || null;
  }

  async getRunMessages(runId: string): Promise<WorkflowMessageRow[]> {
    return db
      .select()
      .from(workflowMessagesTable)
      .where(eq(workflowMessagesTable.workflowRunId, runId))
      .orderBy(asc(workflowMessagesTable.stepIndex));
  }

  async getWorkflowMessages(workflowId: string, limit = 1000): Promise<WorkflowMessageRow[]> {
    return db
      .select()
      .from(workflowMessagesTable)
      .where(eq(workflowMessagesTable.workflowId, workflowId))
      .orderBy(desc(workflowMessagesTable.createdAt))
      .limit(limit);
  }

  async getPendingMessages(limit = 100): Promise<WorkflowMessageRow[]> {
    return db
      .select()
      .from(workflowMessagesTable)
      .where(
        and(
          eq(workflowMessagesTable.status, 'pending'),
          lte(workflowMessagesTable.scheduledFor, new Date())
        )
      )
      .orderBy(asc(workflowMessagesTable.scheduledFor))
      .limit(limit);
  }

  /**
   * Atomically claim a message for sending to prevent race conditions.
   * Uses a CTE pattern: UPDATE ... WHERE status='pending' RETURNING
   */
  async claimMessage(messageId: string): Promise<WorkflowMessageRow | null> {
    const [message] = await db
      .update(workflowMessagesTable)
      .set({
        status: 'sending',
        attempts: sql`${workflowMessagesTable.attempts} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(workflowMessagesTable.id, messageId),
          eq(workflowMessagesTable.status, 'pending')
        )
      )
      .returning();

    if (!message) {
      console.log(`Message ${messageId} already claimed, skipping`);
      return null;
    }

    return message;
  }

  async markMessageSent(
    messageId: string,
    sendgridMessageId: string
  ): Promise<WorkflowMessageRow | null> {
    // Update message from 'sending' to 'sent'
    const [message] = await db
      .update(workflowMessagesTable)
      .set({
        status: 'sent',
        sentAt: new Date(),
        sendgridMessageId,
        error: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(workflowMessagesTable.id, messageId),
          eq(workflowMessagesTable.status, 'sending')
        )
      )
      .returning();

    if (!message) {
      console.log(`Message ${messageId} not in 'sending' state, cannot mark sent`);
      return null;
    }

    // Update workflow stats - increment totalMessagesSent
    const workflow = await this.getById(message.workflowId);
    if (workflow) {
      const currentStats = parseStats(workflow.stats);
      await db
        .update(workflowsTable)
        .set({
          stats: {
            ...currentStats,
            totalMessagesSent: currentStats.totalMessagesSent + 1,
          } as any,
          updatedAt: new Date(),
        })
        .where(eq(workflowsTable.id, message.workflowId));

      const steps = parseSteps(workflow.steps);
      const nextStepIndex = message.stepIndex + 1;

      if (nextStepIndex < steps.length) {
        const nextStep = steps[nextStepIndex];
        const delayMs = calculateDelayMs(nextStep.delayAmount, nextStep.delayUnit);
        const scheduledFor = new Date(Date.now() + delayMs);

        // Build personalizations for next step with content fields
        const nextPersonalizations: Record<string, any> = {
          ...((message.personalizations as Record<string, any>) || {}),
        };

        const userCountry = (message.personalizations as any)?.country;
        const nextLocalizedContent = getLocalizedContent(nextStep, userCountry);
        const substitutionVars = (message.personalizations as Record<string, any>) || {};

        if (nextLocalizedContent.title) {
          nextPersonalizations.title = substituteVariables(nextLocalizedContent.title, substitutionVars);
        }
        if (nextLocalizedContent.message) {
          nextPersonalizations.message = substituteVariables(nextLocalizedContent.message, substitutionVars);
        }
        nextPersonalizations.cta_name = nextLocalizedContent.ctaName
          ? substituteVariables(nextLocalizedContent.ctaName, substitutionVars)
          : '';
        nextPersonalizations.cta_link = nextLocalizedContent.ctaLink
          ? substituteVariables(nextLocalizedContent.ctaLink, substitutionVars)
          : '';

        const defaultFromEmail = process.env.FROM_EMAIL || 'noreply@yourcompany.com';
        const resolvedFromEmail = nextStep.fromEmail || message.fromEmail || defaultFromEmail;

        await db.insert(workflowMessagesTable).values({
          id: nanoid(),
          workflowId: message.workflowId,
          workflowRunId: message.workflowRunId,
          stepId: nextStep.id || nextStep._id,
          stepIndex: nextStepIndex,
          userId: message.userId,
          userEmail: message.userEmail,
          sendgridTemplateId: nextStep.sendgridTemplateId,
          subject: nextStep.subject,
          fromEmail: resolvedFromEmail,
          fromName: nextStep.fromName,
          asmGroupId: nextStep.asmGroupId,
          personalizations: nextPersonalizations as any,
          scheduledFor,
          status: 'pending',
        });

        await db
          .update(workflowRunsTable)
          .set({
            currentStepIndex: nextStepIndex,
            lastMessageSentAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(workflowRunsTable.id, message.workflowRunId!));
      } else {
        // All steps completed
        await db
          .update(workflowRunsTable)
          .set({
            status: 'completed',
            completedAt: new Date(),
            lastMessageSentAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(workflowRunsTable.id, message.workflowRunId!));

        const updatedStats = parseStats(workflow.stats);
        await db
          .update(workflowsTable)
          .set({
            stats: {
              ...updatedStats,
              totalMessagesSent: updatedStats.totalMessagesSent + 1,
              activeRuns: Math.max(0, updatedStats.activeRuns - 1),
              completedRuns: updatedStats.completedRuns + 1,
            } as any,
            updatedAt: new Date(),
          })
          .where(eq(workflowsTable.id, message.workflowId));
      }
    }

    return message;
  }

  async markMessageFailed(messageId: string, error: string): Promise<WorkflowMessageRow | null> {
    const [message] = await db
      .update(workflowMessagesTable)
      .set({
        status: 'failed',
        error,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(workflowMessagesTable.id, messageId),
          eq(workflowMessagesTable.status, 'sending')
        )
      )
      .returning();

    if (message) {
      const workflow = await this.getById(message.workflowId);
      if (workflow) {
        const currentStats = parseStats(workflow.stats);
        await db
          .update(workflowsTable)
          .set({
            stats: {
              ...currentStats,
              totalMessagesFailed: currentStats.totalMessagesFailed + 1,
            } as any,
            updatedAt: new Date(),
          })
          .where(eq(workflowsTable.id, message.workflowId));
      }
    }

    return message || null;
  }

  async cancelRun(runId: string): Promise<WorkflowRunRow | null> {
    const [run] = await db
      .update(workflowRunsTable)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(eq(workflowRunsTable.id, runId))
      .returning();

    if (run) {
      // Cancel pending messages for this run
      await db
        .update(workflowMessagesTable)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(
          and(
            eq(workflowMessagesTable.workflowRunId, runId),
            eq(workflowMessagesTable.status, 'pending')
          )
        );

      const workflow = await this.getById(run.workflowId);
      if (workflow) {
        const currentStats = parseStats(workflow.stats);
        await db
          .update(workflowsTable)
          .set({
            stats: {
              ...currentStats,
              activeRuns: Math.max(0, currentStats.activeRuns - 1),
            } as any,
            updatedAt: new Date(),
          })
          .where(eq(workflowsTable.id, run.workflowId));
      }
    }

    return run || null;
  }

  async retryFailedMessages(workflowId: string): Promise<number> {
    const result = await db
      .update(workflowMessagesTable)
      .set({
        status: 'pending',
        error: null,
        attempts: 0,
        scheduledFor: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(workflowMessagesTable.workflowId, workflowId),
          eq(workflowMessagesTable.status, 'failed')
        )
      )
      .returning();

    console.log(`Reset ${result.length} failed messages for workflow ${workflowId} to pending`);
    return result.length;
  }

  async getWorkflowStats(workflowId: string) {
    const [totalRunsResult] = await db
      .select({ c: count() })
      .from(workflowRunsTable)
      .where(eq(workflowRunsTable.workflowId, workflowId));

    const [activeRunsResult] = await db
      .select({ c: count() })
      .from(workflowRunsTable)
      .where(
        and(
          eq(workflowRunsTable.workflowId, workflowId),
          eq(workflowRunsTable.status, 'active')
        )
      );

    const [completedRunsResult] = await db
      .select({ c: count() })
      .from(workflowRunsTable)
      .where(
        and(
          eq(workflowRunsTable.workflowId, workflowId),
          eq(workflowRunsTable.status, 'completed')
        )
      );

    // Message stats grouped by status
    const messageStats = await db
      .select({
        status: workflowMessagesTable.status,
        c: count(),
      })
      .from(workflowMessagesTable)
      .where(eq(workflowMessagesTable.workflowId, workflowId))
      .groupBy(workflowMessagesTable.status);

    const messagesByStatus = messageStats.reduce((acc: any, curr) => {
      acc[curr.status!] = curr.c;
      return acc;
    }, {});

    return {
      totalRuns: totalRunsResult.c,
      activeRuns: activeRunsResult.c,
      completedRuns: completedRunsResult.c,
      messagesSent: messagesByStatus.sent || 0,
      messagesFailed: messagesByStatus.failed || 0,
      messagesPending: messagesByStatus.pending || 0,
    };
  }

  /**
   * Get detailed activity summary using email-based comparison
   */
  async getActivitySummary(workflowId: string): Promise<{
    segmentUsers: number;
    processedUsers: number;
    activeRuns: number;
    cancelledRuns: number;
    completedRuns: number;
    inSegmentNotProcessed: Array<{ email: string; userId: string }>;
    processedButLeftSegment: Array<{ email: string; status: string }>;
    messageStats: { sent: number; pending: number; failed: number; cancelled: number };
  }> {
    const workflow = await this.getById(workflowId);
    if (!workflow) throw new Error('Workflow not found');

    // Get the segment
    const [segment] = await db
      .select()
      .from(segmentsTable)
      .where(eq(segmentsTable.id, workflow.segmentId!))
      .limit(1);

    // Calculate segment users dynamically via rules
    const segmentRules = (segment?.rules as any[]) || [];
    const segmentResult = segmentRules.length > 0
      ? await segmentationService.calculateSegment(segmentRules)
      : { userIds: [], userCount: 0, preview: [] };

    const segmentUserIds = segmentResult.userIds;

    // Get all processed entries
    const processedEntries = await db
      .select()
      .from(workflowProcessedEntriesTable)
      .where(eq(workflowProcessedEntriesTable.workflowId, workflowId));
    const processedEmails = new Set(processedEntries.map(e => e.userEmail?.toLowerCase()));

    // Get all workflow runs
    const runs = await db
      .select()
      .from(workflowRunsTable)
      .where(eq(workflowRunsTable.workflowId, workflowId));
    const runsByEmail = new Map<string, WorkflowRunRow>();
    runs.forEach(r => {
      if (r.userEmail) runsByEmail.set(r.userEmail.toLowerCase(), r);
    });

    // Build email map for segment users
    const segmentEmailMap = new Map<string, string>();
    if (segmentUserIds.length > 0) {
      const CHUNK_SIZE = 1000;
      for (let i = 0; i < segmentUserIds.length; i += CHUNK_SIZE) {
        const chunk = segmentUserIds.slice(i, i + CHUNK_SIZE);
        const users = await db
          .select({ id: usersTable.id, email: usersTable.email })
          .from(usersTable)
          .where(inArray(usersTable.id, chunk));

        for (const u of users) {
          if (u.email) segmentEmailMap.set(u.email.toLowerCase(), u.id);
        }

        // Check unknown_users for IDs not found
        const foundIds = new Set(users.map(u => u.id));
        const missingIds = chunk.filter(id => !foundIds.has(id));
        if (missingIds.length > 0) {
          const unknownUsers = await db
            .select({ id: unknownUsersTable.id, email: unknownUsersTable.email })
            .from(unknownUsersTable)
            .where(inArray(unknownUsersTable.id, missingIds));

          for (const u of unknownUsers) {
            if (u.email) segmentEmailMap.set(u.email.toLowerCase(), u.id);
          }
        }
      }
    }

    // Find users in segment not yet processed
    const inSegmentNotProcessed: Array<{ email: string; userId: string }> = [];
    segmentEmailMap.forEach((userId, email) => {
      if (!processedEmails.has(email)) {
        inSegmentNotProcessed.push({ email, userId });
      }
    });

    // Find users processed but no longer in segment
    const processedButLeftSegment: Array<{ email: string; status: string }> = [];
    for (const entry of processedEntries) {
      const emailLower = entry.userEmail?.toLowerCase();
      if (emailLower && !segmentEmailMap.has(emailLower)) {
        const run = runsByEmail.get(emailLower);
        processedButLeftSegment.push({
          email: entry.userEmail,
          status: run?.status || 'unknown',
        });
      }
    }

    // Get message stats
    const msgStats = await db
      .select({
        status: workflowMessagesTable.status,
        c: count(),
      })
      .from(workflowMessagesTable)
      .where(eq(workflowMessagesTable.workflowId, workflowId))
      .groupBy(workflowMessagesTable.status);

    const msgCounts = msgStats.reduce((acc: any, curr) => {
      acc[curr.status!] = curr.c;
      return acc;
    }, {});

    const activeRuns = runs.filter(r => r.status === 'active').length;
    const cancelledRuns = runs.filter(r => r.status === 'cancelled').length;
    const completedRuns = runs.filter(r => r.status === 'completed').length;

    return {
      segmentUsers: segmentUserIds.length,
      processedUsers: processedEmails.size,
      activeRuns,
      cancelledRuns,
      completedRuns,
      inSegmentNotProcessed,
      processedButLeftSegment,
      messageStats: {
        sent: msgCounts.sent || 0,
        pending: msgCounts.pending || 0,
        failed: msgCounts.failed || 0,
        cancelled: msgCounts.cancelled || 0,
      },
    };
  }

  async isUserInSegment(email: string, segmentId: string): Promise<boolean> {
    try {
      const [segment] = await db
        .select()
        .from(segmentsTable)
        .where(eq(segmentsTable.id, segmentId))
        .limit(1);

      if (!segment) {
        console.log(`Segment ${segmentId} not found`);
        return false;
      }

      const emailLower = email.toLowerCase();

      // Re-evaluate segment rules for this user
      const segmentRules = (segment.rules as any[]) || [];
      if (segmentRules.length === 0) return false;

      const result = await segmentationService.calculateSegment(segmentRules);
      // Check if the user's email is in the calculated segment
      if (result.userIds.length > 0) {
        // Look up the user by email to get their ID
        const [user] = await db
          .select({ id: usersTable.id })
          .from(usersTable)
          .where(eq(usersTable.emailLower, emailLower))
          .limit(1);

        if (user && result.userIds.includes(user.id)) return true;
      }

      return false;
    } catch (error) {
      console.error(`Error checking segment membership for ${email}:`, error);
      return false;
    }
  }

  /**
   * Check if a user has already been processed for a workflow
   */
  async hasUserBeenProcessed(workflowId: string, userEmail: string): Promise<boolean> {
    const [entry] = await db
      .select()
      .from(workflowProcessedEntriesTable)
      .where(
        and(
          eq(workflowProcessedEntriesTable.workflowId, workflowId),
          eq(workflowProcessedEntriesTable.userEmail, userEmail.toLowerCase())
        )
      )
      .limit(1);
    return !!entry;
  }

  /**
   * Mark a user as processed for a workflow
   */
  async markUserProcessed(workflowId: string, userEmail: string, userId?: string): Promise<void> {
    await db
      .insert(workflowProcessedEntriesTable)
      .values({
        id: nanoid(),
        workflowId,
        userEmail: userEmail.toLowerCase(),
        userId,
        processedAt: new Date(),
      })
      .onConflictDoNothing();
  }

  /**
   * Try to mark a user as processed - returns true if successful, false if already processed.
   * Uses onConflictDoNothing for atomic duplicate prevention.
   */
  async tryMarkUserProcessed(workflowId: string, userEmail: string, userId?: string): Promise<boolean> {
    const emailLower = userEmail.toLowerCase();
    const result = await db
      .insert(workflowProcessedEntriesTable)
      .values({
        id: nanoid(),
        workflowId,
        userEmail: emailLower,
        userId,
        processedAt: new Date(),
      })
      .onConflictDoNothing()
      .returning();

    if (result.length === 0) {
      console.log(`User ${emailLower} already processed for workflow ${workflowId} (conflict)`);
      return false;
    }

    return true;
  }

  /**
   * Process segment entries for all active workflows
   */
  async processSegmentEntries(): Promise<{ processed: number; errors: number }> {
    let processed = 0;
    let errors = 0;

    try {
      const activeWorkflows = await this.getActiveWorkflows();
      console.log(`Processing segment entries for ${activeWorkflows.length} active workflows`);

      for (const workflow of activeWorkflows) {
        const steps = parseSteps(workflow.steps);
        if (!workflow.segmentId || steps.length === 0) continue;

        try {
          // Get the segment
          const [segment] = await db
            .select()
            .from(segmentsTable)
            .where(eq(segmentsTable.id, workflow.segmentId))
            .limit(1);

          if (!segment) {
            console.log(`Workflow "${workflow.name}": Segment ${workflow.segmentId} not found`);
            continue;
          }

          // Calculate current segment members dynamically
          const segmentRules = (segment.rules as any[]) || [];
          if (segmentRules.length === 0) continue;

          const segmentResult = await segmentationService.calculateSegment(segmentRules);
          const segmentUserIds = segmentResult.userIds;
          if (segmentUserIds.length === 0) continue;

          // Get already processed users for this workflow
          const processedEntries = await db
            .select({ userEmail: workflowProcessedEntriesTable.userEmail })
            .from(workflowProcessedEntriesTable)
            .where(eq(workflowProcessedEntriesTable.workflowId, workflow.id));
          const processedEmails = new Set(processedEntries.map(e => e.userEmail?.toLowerCase()));

          // Build userId -> email map
          const userEmailMap = new Map<string, string>();
          for (const userId of segmentUserIds) {
            const profile = await getUserProfileWithFallback(userId);
            if (profile?.email) {
              userEmailMap.set(userId, profile.email.toLowerCase());
            }
          }

          // Find new entries
          const newEntries = segmentUserIds.filter(userId => {
            const email = userEmailMap.get(userId);
            return email && !processedEmails.has(email);
          });

          if (newEntries.length > 0) {
            console.log(`Workflow "${workflow.name}": Found ${newEntries.length} new segment entries`);
          }

          for (const userId of newEntries) {
            try {
              const profile = await getUserProfileWithFallback(userId);
              if (!profile?.email) {
                console.log(`No email found for user ${userId}, skipping workflow trigger`);
                continue;
              }

              const cart = await getUserAbandonedCart(profile.email);
              const cartVars = buildCartVariables(cart);

              const standardizedCountry = standardizeCountryCode(profile.country);
              const triggerData: Record<string, any> = {
                source: 'segment_entry',
                segmentId: segment.id,
                user: {
                  firstName: profile.first_name,
                  lastName: profile.last_name,
                  email: profile.email,
                  country: standardizedCountry,
                  currency: profile.currency,
                },
                first_name: profile.first_name,
                last_name: profile.last_name,
                country: standardizedCountry,
                currency: profile.currency,
                email: profile.email,
                cart: cartVars,
              };

              const run = await this.triggerWorkflow(workflow.id, userId, profile.email, triggerData);
              if (run) {
                processed++;
                console.log(`Triggered workflow "${workflow.name}" for ${profile.email}`);
              }
            } catch (error) {
              console.error(`Error triggering workflow for ${userId}:`, error);
              errors++;
            }
          }
        } catch (error) {
          console.error(`Error processing workflow "${workflow.name}":`, error);
          errors++;
        }
      }

      if (processed > 0 || errors > 0) {
        console.log(`Segment entry processing complete: ${processed} triggered, ${errors} errors`);
      }

      return { processed, errors };
    } catch (error) {
      console.error('Error in processSegmentEntries:', error);
      return { processed, errors: errors + 1 };
    }
  }

  /**
   * Clear processed entries for a workflow
   */
  async clearProcessedEntries(workflowId: string): Promise<number> {
    const result = await db
      .delete(workflowProcessedEntriesTable)
      .where(eq(workflowProcessedEntriesTable.workflowId, workflowId))
      .returning();
    return result.length;
  }

  /**
   * Process segment entries for a specific workflow (manual trigger)
   */
  async processSegmentEntriesForWorkflow(workflowId: string): Promise<{ processed: number; errors: number }> {
    let processed = 0;
    let errors = 0;

    try {
      const workflow = await this.getById(workflowId);
      if (!workflow) throw new Error('Workflow not found');

      const steps = parseSteps(workflow.steps);
      if (!workflow.segmentId || steps.length === 0) {
        return { processed: 0, errors: 0 };
      }

      const [segment] = await db
        .select()
        .from(segmentsTable)
        .where(eq(segmentsTable.id, workflow.segmentId))
        .limit(1);

      if (!segment) throw new Error(`Segment ${workflow.segmentId} not found`);

      const segmentRules = (segment.rules as any[]) || [];
      if (segmentRules.length === 0) {
        console.log(`Workflow "${workflow.name}": No rules in segment`);
        return { processed: 0, errors: 0 };
      }

      const segmentResult = await segmentationService.calculateSegment(segmentRules);
      const segmentUserIds = segmentResult.userIds;

      if (segmentUserIds.length === 0) {
        console.log(`Workflow "${workflow.name}": No users in segment`);
        return { processed: 0, errors: 0 };
      }

      console.log(`Workflow "${workflow.name}": Checking ${segmentUserIds.length} segment members`);

      // Get already processed users
      const processedEntries = await db
        .select({ userEmail: workflowProcessedEntriesTable.userEmail })
        .from(workflowProcessedEntriesTable)
        .where(eq(workflowProcessedEntriesTable.workflowId, workflow.id));
      const processedEmails = new Set(processedEntries.map(e => e.userEmail?.toLowerCase()));

      const userEmailMap = new Map<string, string>();
      for (const userId of segmentUserIds) {
        const profile = await getUserProfileWithFallback(userId);
        if (profile?.email) {
          userEmailMap.set(userId, profile.email.toLowerCase());
        }
      }

      const newEntries = segmentUserIds.filter(userId => {
        const email = userEmailMap.get(userId);
        return email && !processedEmails.has(email);
      });

      if (newEntries.length === 0) {
        console.log(`Workflow "${workflow.name}": No new entries to process`);
        return { processed: 0, errors: 0 };
      }

      console.log(`Workflow "${workflow.name}": Found ${newEntries.length} new entries to process`);

      for (const userId of newEntries) {
        try {
          const profile = await getUserProfileWithFallback(userId);
          if (!profile?.email) {
            console.log(`No email found for user ${userId}, skipping`);
            continue;
          }

          const cart = await getUserAbandonedCart(profile.email);
          const cartVars = buildCartVariables(cart);

          const standardizedCountry = standardizeCountryCode(profile.country);
          const triggerData: Record<string, any> = {
            source: 'manual_trigger',
            segmentId: segment.id,
            user: {
              firstName: profile.first_name,
              lastName: profile.last_name,
              email: profile.email,
              country: standardizedCountry,
              currency: profile.currency,
            },
            first_name: profile.first_name,
            last_name: profile.last_name,
            country: standardizedCountry,
            currency: profile.currency,
            email: profile.email,
            cart: cartVars,
          };

          const run = await this.triggerWorkflow(workflow.id, userId, profile.email, triggerData);
          if (run) {
            processed++;
            console.log(`Triggered workflow "${workflow.name}" for ${profile.email}`);
          }
        } catch (error) {
          console.error(`Error triggering for ${userId}:`, error);
          errors++;
        }
      }

      console.log(`Manual processing complete: ${processed} triggered, ${errors} errors`);
      return { processed, errors };
    } catch (error) {
      console.error('Error in processSegmentEntriesForWorkflow:', error);
      throw error;
    }
  }

  /**
   * Check segment membership for active runs and handle exits with grace period
   * Grace period: 1 hour
   */
  async processSegmentExits(): Promise<{ checked: number; exited: number; cancelled: number }> {
    const GRACE_PERIOD_MS = 60 * 60 * 1000; // 1 hour
    let checked = 0;
    let exited = 0;
    let cancelled = 0;

    try {
      const activeWorkflows = await this.getActiveWorkflows();

      for (const workflow of activeWorkflows) {
        if (!workflow.segmentId) continue;

        const [segment] = await db
          .select()
          .from(segmentsTable)
          .where(eq(segmentsTable.id, workflow.segmentId))
          .limit(1);
        if (!segment) continue;

        // Calculate current segment members dynamically
        const segmentRules = (segment.rules as any[]) || [];
        const segmentResult = segmentRules.length > 0
          ? await segmentationService.calculateSegment(segmentRules)
          : { userIds: [], userCount: 0, preview: [] };
        const segmentUserIds = segmentResult.userIds;

        // Build a set of emails from segment userIds
        const segmentEmails = new Set<string>();
        const idsToLookup: string[] = [];

        for (const userId of segmentUserIds) {
          const userIdLower = userId.toLowerCase();
          if (userIdLower.includes('@')) {
            segmentEmails.add(userIdLower);
          } else {
            idsToLookup.push(userId);
          }
        }

        // Bulk lookup for database IDs
        if (idsToLookup.length > 0) {
          const CHUNK_SIZE = 1000;
          const allFoundIds = new Set<string>();

          for (let i = 0; i < idsToLookup.length; i += CHUNK_SIZE) {
            const chunk = idsToLookup.slice(i, i + CHUNK_SIZE);

            const users = await db
              .select({ id: usersTable.id, email: usersTable.email, emailLower: usersTable.emailLower })
              .from(usersTable)
              .where(inArray(usersTable.id, chunk));

            for (const user of users) {
              const email = (user.emailLower || user.email || '').toLowerCase();
              if (email) {
                segmentEmails.add(email);
                allFoundIds.add(user.id);
              }
            }
          }

          // Check unknown_users for remaining IDs
          const remainingIds = idsToLookup.filter(id => !allFoundIds.has(id));
          if (remainingIds.length > 0) {
            for (let i = 0; i < remainingIds.length; i += CHUNK_SIZE) {
              const chunk = remainingIds.slice(i, i + CHUNK_SIZE);

              const unknownUsers = await db
                .select({ id: unknownUsersTable.id, email: unknownUsersTable.email, emailLower: unknownUsersTable.emailLower })
                .from(unknownUsersTable)
                .where(inArray(unknownUsersTable.id, chunk));

              for (const user of unknownUsers) {
                const email = (user.emailLower || user.email || '').toLowerCase();
                if (email) segmentEmails.add(email);
              }
            }
          }
        }

        // Get all active runs for this workflow
        const activeRuns = await db
          .select()
          .from(workflowRunsTable)
          .where(
            and(
              eq(workflowRunsTable.workflowId, workflow.id),
              eq(workflowRunsTable.status, 'active')
            )
          );

        for (const run of activeRuns) {
          checked++;
          const userEmailLower = run.userEmail?.toLowerCase() || '';
          const isInSegment = segmentEmails.has(userEmailLower);

          if (isInSegment) {
            // User is in segment - clear leftSegmentAt if it was set
            if (run.leftSegmentAt) {
              await db
                .update(workflowRunsTable)
                .set({ leftSegmentAt: null, updatedAt: new Date() })
                .where(eq(workflowRunsTable.id, run.id));
              console.log(`User ${run.userEmail} re-entered segment, cleared exit timer`);
            }
          } else {
            if (!run.leftSegmentAt) {
              // First time detecting exit - start grace period
              await db
                .update(workflowRunsTable)
                .set({ leftSegmentAt: new Date(), updatedAt: new Date() })
                .where(eq(workflowRunsTable.id, run.id));
              exited++;
              console.log(`User ${run.userEmail} left segment, starting 1h grace period`);
            } else {
              // Check if grace period has expired
              const timeSinceExit = Date.now() - new Date(run.leftSegmentAt).getTime();
              if (timeSinceExit >= GRACE_PERIOD_MS) {
                await this.cancelRun(run.id);
                cancelled++;
                console.log(`User ${run.userEmail} cancelled after grace period (left segment >1h ago)`);
              }
            }
          }
        }
      }

      if (checked > 0) {
        console.log(`Segment exit check: ${checked} runs checked, ${exited} newly exited, ${cancelled} cancelled`);
      }

      return { checked, exited, cancelled };
    } catch (error) {
      console.error('Error in processSegmentExits:', error);
      return { checked, exited, cancelled };
    }
  }

  /**
   * Complete all active runs and cancel pending messages for a workflow
   */
  async completeAllActiveRuns(workflowId: string): Promise<{ completedRuns: number; cancelledMessages: number }> {
    try {
      // Mark all active runs as completed
      const completedRunsList = await db
        .update(workflowRunsTable)
        .set({ status: 'completed', completedAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(workflowRunsTable.workflowId, workflowId),
            eq(workflowRunsTable.status, 'active')
          )
        )
        .returning();

      // Cancel all pending/sending messages
      const cancelledMsgList = await db
        .update(workflowMessagesTable)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(
          and(
            eq(workflowMessagesTable.workflowId, workflowId),
            or(
              eq(workflowMessagesTable.status, 'pending'),
              eq(workflowMessagesTable.status, 'sending')
            )
          )
        )
        .returning();

      // Count completed runs
      const [completedCountResult] = await db
        .select({ c: count() })
        .from(workflowRunsTable)
        .where(
          and(
            eq(workflowRunsTable.workflowId, workflowId),
            eq(workflowRunsTable.status, 'completed')
          )
        );

      const workflow = await this.getById(workflowId);
      if (workflow) {
        const currentStats = parseStats(workflow.stats);
        await db
          .update(workflowsTable)
          .set({
            stats: {
              ...currentStats,
              activeRuns: 0,
              completedRuns: completedCountResult.c,
            } as any,
            updatedAt: new Date(),
          })
          .where(eq(workflowsTable.id, workflowId));
      }

      console.log(`Completed ${completedRunsList.length} active runs and cancelled ${cancelledMsgList.length} pending messages`);

      return {
        completedRuns: completedRunsList.length,
        cancelledMessages: cancelledMsgList.length,
      };
    } catch (error: any) {
      console.error('Error completing active runs:', error);
      throw error;
    }
  }

  /**
   * Restart a workflow by clearing all processed entries, runs, and messages
   */
  async restartWorkflow(workflowId: string): Promise<{ clearedEntries: number; clearedRuns: number; clearedMessages: number }> {
    try {
      const entriesResult = await db
        .delete(workflowProcessedEntriesTable)
        .where(eq(workflowProcessedEntriesTable.workflowId, workflowId))
        .returning();

      const runsResult = await db
        .delete(workflowRunsTable)
        .where(eq(workflowRunsTable.workflowId, workflowId))
        .returning();

      const messagesResult = await db
        .delete(workflowMessagesTable)
        .where(eq(workflowMessagesTable.workflowId, workflowId))
        .returning();

      await db
        .update(workflowsTable)
        .set({
          stats: {
            totalRuns: 0,
            activeRuns: 0,
            completedRuns: 0,
            totalMessagesSent: 0,
            totalMessagesFailed: 0,
          } as any,
          updatedAt: new Date(),
        })
        .where(eq(workflowsTable.id, workflowId));

      console.log(`Workflow restarted: ${entriesResult.length} entries, ${runsResult.length} runs, ${messagesResult.length} messages`);

      return {
        clearedEntries: entriesResult.length,
        clearedRuns: runsResult.length,
        clearedMessages: messagesResult.length,
      };
    } catch (error: any) {
      console.error('Error restarting workflow:', error);
      throw error;
    }
  }

  /**
   * Deduplicate workflow runs and messages - keeps the oldest run per user and removes duplicates
   */
  async deduplicateWorkflow(workflowId: string): Promise<{ removedRuns: number; removedMessages: number }> {
    try {
      const allRuns = await db
        .select()
        .from(workflowRunsTable)
        .where(eq(workflowRunsTable.workflowId, workflowId))
        .orderBy(asc(workflowRunsTable.createdAt));

      // Group by userId
      const runsByUser: Record<string, WorkflowRunRow[]> = {};
      allRuns.forEach(run => {
        const key = run.userId || run.id;
        if (!runsByUser[key]) runsByUser[key] = [];
        runsByUser[key].push(run);
      });

      const runIdsToRemove: string[] = [];
      for (const [userId, runs] of Object.entries(runsByUser)) {
        if (runs.length > 1) {
          const duplicates = runs.slice(1);
          runIdsToRemove.push(...duplicates.map(r => r.id));
          console.log(`User ${runs[0].userEmail}: keeping run ${runs[0].id}, removing ${duplicates.length} duplicates`);
        }
      }

      if (runIdsToRemove.length === 0) {
        console.log(`No duplicates found in workflow ${workflowId}`);
        return { removedRuns: 0, removedMessages: 0 };
      }

      // Delete duplicate runs and their messages
      const deletedMessages = await db
        .delete(workflowMessagesTable)
        .where(inArray(workflowMessagesTable.workflowRunId, runIdsToRemove))
        .returning();

      const deletedRuns = await db
        .delete(workflowRunsTable)
        .where(inArray(workflowRunsTable.id, runIdsToRemove))
        .returning();

      // Update workflow stats
      const [activeCountResult] = await db
        .select({ c: count() })
        .from(workflowRunsTable)
        .where(and(eq(workflowRunsTable.workflowId, workflowId), eq(workflowRunsTable.status, 'active')));

      const [completedCountResult] = await db
        .select({ c: count() })
        .from(workflowRunsTable)
        .where(and(eq(workflowRunsTable.workflowId, workflowId), eq(workflowRunsTable.status, 'completed')));

      const [totalCountResult] = await db
        .select({ c: count() })
        .from(workflowRunsTable)
        .where(eq(workflowRunsTable.workflowId, workflowId));

      const workflow = await this.getById(workflowId);
      if (workflow) {
        const currentStats = parseStats(workflow.stats);
        await db
          .update(workflowsTable)
          .set({
            stats: {
              ...currentStats,
              totalRuns: totalCountResult.c,
              activeRuns: activeCountResult.c,
              completedRuns: completedCountResult.c,
            } as any,
            updatedAt: new Date(),
          })
          .where(eq(workflowsTable.id, workflowId));
      }

      console.log(`Deduplication complete: removed ${deletedRuns.length} runs and ${deletedMessages.length} messages`);

      return {
        removedRuns: deletedRuns.length,
        removedMessages: deletedMessages.length,
      };
    } catch (error: any) {
      console.error('Error deduplicating workflow:', error);
      throw error;
    }
  }

  /**
   * Reset cancelled messages and runs back to pending/active status for a workflow
   */
  async resetCancelledMessages(workflowId: string): Promise<{ resetRuns: number; resetMessages: number }> {
    try {
      // Reset cancelled runs back to active
      const resetRunsList = await db
        .update(workflowRunsTable)
        .set({
          status: 'active',
          leftSegmentAt: null,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(workflowRunsTable.workflowId, workflowId),
            eq(workflowRunsTable.status, 'cancelled')
          )
        )
        .returning();

      // Reset cancelled messages back to pending
      const resetMsgList = await db
        .update(workflowMessagesTable)
        .set({ status: 'pending', updatedAt: new Date() })
        .where(
          and(
            eq(workflowMessagesTable.workflowId, workflowId),
            eq(workflowMessagesTable.status, 'cancelled')
          )
        )
        .returning();

      console.log(`Reset ${resetRunsList.length} cancelled runs to active and ${resetMsgList.length} cancelled messages to pending`);

      return {
        resetRuns: resetRunsList.length,
        resetMessages: resetMsgList.length,
      };
    } catch (error: any) {
      console.error('Error resetting cancelled messages:', error);
      throw error;
    }
  }
}

export const workflowService = new WorkflowService();
