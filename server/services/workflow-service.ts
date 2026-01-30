import { Workflow, WorkflowRun, WorkflowMessage, WorkflowProcessedEntry, IWorkflow, IWorkflowRun, IWorkflowMessage, WorkflowStatus, IWorkflowStep, DelayUnit, COUNTRY_TO_LANGUAGE, WorkflowLanguage, ILocalizedContent } from '../models/Workflow.js';
import { ensureMongoConnection, mongoose } from './mongodb.js';
import { nanoid } from 'nanoid';
import { Segment } from '../models/Segment.js';
import { mongoSegmentationService } from './mongo-segmentation-service.js';
import { enhancedMongoUserService } from './enhanced-mongo-user-service.js';
import { UnknownUser } from '../models/UnknownUser.js';

// Simplified: Workflows are segment-based only
export interface CreateWorkflowInput {
  name: string;
  description?: string;
  segmentId: string; // Required - workflows trigger on segment entry
  fromName?: string; // Workflow-level sender name
  fromEmail?: string; // Workflow-level sender email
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
// Maps variations like SI → sl, RS → sr
function standardizeCountryCode(country: string | undefined | null): string {
  if (!country) return '';
  
  const upper = country.toUpperCase().trim();
  
  // Map to standard codes
  const countryMap: Record<string, string> = {
    'RO': 'ro',
    'SI': 'sl',  // Slovenia uses 'sl' for language
    'SL': 'sl',
    'HR': 'hr',
    'RS': 'sr',  // Serbia uses 'sr' for language
    'SR': 'sr',
    'BG': 'bg',
  };
  
  return countryMap[upper] || country.toLowerCase();
}

// Helper to check if a string is a valid MongoDB ObjectId
function isValidObjectId(str: string): boolean {
  return /^[a-fA-F0-9]{24}$/.test(str);
}

// Helper to get localized content based on user's country
function getLocalizedContent(step: IWorkflowStep, userCountry?: string): { title?: string; message?: string; ctaName?: string; ctaLink?: string } {
  // Determine language from country
  const countryUpper = (userCountry || '').toUpperCase();
  const language = COUNTRY_TO_LANGUAGE[countryUpper];
  
  console.log(`🌍 Localization: country="${userCountry}" → countryUpper="${countryUpper}" → language="${language}"`);
  console.log(`🌍 Step localizedContent exists: ${!!step.localizedContent}, type: ${step.localizedContent ? typeof step.localizedContent : 'undefined'}`);
  
  // Get localized content for the language if available
  let localized: ILocalizedContent | undefined;
  if (language && step.localizedContent) {
    // Handle both Map and plain object (Mongoose Map is converted to object when lean())
    const localizedMap = step.localizedContent as any;
    const isMap = localizedMap instanceof Map;
    console.log(`🌍 localizedContent isMap: ${isMap}`);
    
    if (isMap) {
      localized = localizedMap.get(language);
      console.log(`🌍 Map.get("${language}") result: ${localized ? 'found' : 'undefined'}`);
    } else if (typeof localizedMap === 'object') {
      // Check what keys are available
      const availableKeys = Object.keys(localizedMap);
      console.log(`🌍 Object keys: ${availableKeys.join(', ')}`);
      localized = localizedMap[language];
      console.log(`🌍 Object["${language}"] result: ${localized ? 'found' : 'undefined'}`);
    }
  }
  
  const result = {
    title: localized?.title || step.contentTitle,
    message: localized?.message || step.contentMessage,
    ctaName: localized?.ctaName || step.contentCtaName,
    ctaLink: localized?.ctaLink || step.contentCtaLink,
  };
  
  console.log(`🌍 Final content: using ${localized ? 'localized' : 'default'} content, message preview: "${(result.message || '').substring(0, 50)}..."`);
  
  return result;
}

// Helper to get user's most recent abandoned cart for variable substitution
async function getUserAbandonedCart(email: string): Promise<any | null> {
  try {
    const { Cart } = await import('../models/Cart.js');
    const cart = await Cart.findOne({ 
      emailLower: email.toLowerCase(),
      status: 'abandoned'
    }).sort({ updatedAt: -1 }).lean();
    return cart;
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
    if (value === null || value === undefined) {
      return undefined;
    }
    value = value[part];
  }
  
  return value;
}

// Helper to check if a value is "truthy" for conditionals
function isTruthy(value: any): boolean {
  if (value === null || value === undefined || value === '' || value === false || value === 0) {
    return false;
  }
  if (Array.isArray(value) && value.length === 0) {
    return false;
  }
  return true;
}

// Helper to substitute variables in content
// Supports: {{user.firstName}}, {{user.lastName}}, {{user.email}}, {{user.country}}, {{user.currency}}
// Cart: {{cart.productName}}, {{cart.productNames}}, {{cart.firstProductName}}, {{cart.productPrice}}, {{cart.total}}, {{cart.currency}}, {{cart.itemCount}}, {{cart.productSku}}, {{cart.productImage}}
// Conditionals: {{#if variable}}content{{/if}}, {{#if variable}}content{{else}}other{{/if}}, {{#if !variable}}negated{{/if}}
function substituteVariables(content: string, variables: Record<string, any>): string {
  if (!content) return content;
  
  // First, process conditionals: {{#if variable}}...{{else}}...{{/if}} or {{#if variable}}...{{/if}}
  // Also supports negation: {{#if !variable}}...{{/if}}
  let result = content;
  
  // Regex to match {{#if condition}}...{{/if}} with optional {{else}}
  // Using a loop to handle nested conditions from innermost to outermost
  let iterations = 0;
  const maxIterations = 50; // Prevent infinite loops
  
  while (result.includes('{{#if') && iterations < maxIterations) {
    iterations++;
    
    // Find the innermost {{#if}}...{{/if}} block (one without nested #if inside)
    const ifPattern = /\{\{#if\s+(!?)([^}]+)\}\}((?:(?!\{\{#if)[\s\S])*?)\{\{\/if\}\}/;
    const match = result.match(ifPattern);
    
    if (!match) break;
    
    const [fullMatch, negation, conditionPath, innerContent] = match;
    const trimmedPath = conditionPath.trim();
    
    // Get the variable value
    const value = getVariableValue(variables, trimmedPath);
    let conditionMet = isTruthy(value);
    
    // Apply negation if present
    if (negation === '!') {
      conditionMet = !conditionMet;
    }
    
    // Check for {{else}} block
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
    console.warn('⚠️ Max iterations reached in conditional processing - possible malformed template');
  }
  
  // Then, substitute simple variables: {{variable}}
  result = result.replace(/\{\{([^}#\/]+)\}\}/g, (match, varPath) => {
    const path = varPath.trim();
    
    // Skip if this looks like a malformed conditional
    if (path.startsWith('if') || path.startsWith('else') || path.startsWith('/')) {
      console.warn(`⚠️ Possible malformed conditional: ${match}`);
      return match;
    }
    
    const value = getVariableValue(variables, path);
    
    if (value === null || value === undefined || value === '') {
      console.log(`⚠️ Variable substitution: "${path}" resolved to empty`);
      return ''; // Replace with empty if value not found
    }
    
    return String(value);
  });
  
  return result;
}

// Convert cart SKU to CDN format (1048003-10668 -> 1048003_10668)
function formatSkuForCdn(sku: string): string {
  return sku ? sku.replace(/-/g, '_') : '';
}

// Build CDN image URL from SKU
function buildCdnImageUrl(sku: string): string {
  if (!sku) return '';
  const cdnSku = formatSkuForCdn(sku);
  return `https://cdn.tom-tailor.com/products/${cdnSku}_1.jpg?fwidth=416&quality=100`;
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
    // All items as an array (for advanced templates)
    items: items.map((item: any) => ({
      name: item.name || '',
      price: item.price ? `${item.price}` : '',
      quantity: item.quantity || 1,
      sku: item.sku || '',
      image: buildCdnImageUrl(item.sku || ''),
    })),
  };
}

// Helper to get user profile data with fallback to unknown_users collection and cart data
async function getUserProfileWithFallback(userId: string): Promise<{ email: string; first_name: string; last_name: string; country: string; currency: string } | null> {
  let profileEmail = '';
  let firstName = '';
  let lastName = '';
  let country = '';
  let currency = '';
  
  // Try regular user lookup first
  const user = await enhancedMongoUserService.getUser(userId);
  if (user?.email) {
    profileEmail = user.email;
    firstName = (user as any).firstName || (user as any).first_name || '';
    lastName = (user as any).lastName || (user as any).last_name || '';
    country = (user as any).country || (user as any).address?.country || '';
    currency = (user as any).currency || (user as any).address?.currency || '';
  }
  
  // If no user found, fallback to unknown_users collection
  if (!profileEmail) {
    const queryConditions: any[] = [];
    
    if (isValidObjectId(userId)) {
      try {
        queryConditions.push({ _id: new mongoose.Types.ObjectId(userId) });
      } catch (e) {}
    }
    
    if (userId.includes('@')) {
      queryConditions.push({ email: userId });
      queryConditions.push({ emailLower: userId.toLowerCase() });
    }
    
    if (queryConditions.length === 0) {
      queryConditions.push({ _id: userId });
    }
    
    const unknownUser = await UnknownUser.findOne({
      $or: queryConditions
    }).lean();
    
    if (unknownUser?.email) {
      profileEmail = unknownUser.email;
      country = unknownUser.country || '';
      currency = unknownUser.currency || '';
    }
  }
  
  if (!profileEmail) {
    return null;
  }
  
  // If country is still empty, try to get it from the user's most recent cart
  if (!country && profileEmail) {
    try {
      const { Cart } = await import('../models/Cart.js');
      const recentCart = await Cart.findOne({ 
        emailLower: profileEmail.toLowerCase() 
      }).sort({ updatedAt: -1 }).select('country currency').lean();
      
      if (recentCart?.country) {
        country = recentCart.country;
        console.log(`🌍 Enriched country from cart: ${country} for ${profileEmail}`);
      }
      if (!currency && recentCart?.currency) {
        currency = recentCart.currency;
      }
    } catch (err) {
      // Cart lookup failed, continue without it
    }
  }
  
  return {
    email: profileEmail,
    first_name: firstName,
    last_name: lastName,
    country,
    currency,
  };
}

class WorkflowService {
  async getAll(): Promise<IWorkflow[]> {
    await ensureMongoConnection();
    return Workflow.find().sort({ createdAt: -1 }).lean();
  }

  async getById(id: string): Promise<IWorkflow | null> {
    await ensureMongoConnection();
    return Workflow.findById(id).lean();
  }

  async getByStatus(status: WorkflowStatus): Promise<IWorkflow[]> {
    await ensureMongoConnection();
    return Workflow.find({ status }).sort({ createdAt: -1 }).lean();
  }

  async getActiveWorkflows(): Promise<IWorkflow[]> {
    await ensureMongoConnection();
    return Workflow.find({ status: 'active' }).lean();
  }

  async create(input: CreateWorkflowInput): Promise<IWorkflow> {
    await ensureMongoConnection();
    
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

    const workflow = new Workflow({
      _id: nanoid(),
      name: input.name,
      description: input.description,
      segmentId: input.segmentId,
      fromName: input.fromName,
      fromEmail: input.fromEmail,
      steps,
      status: 'draft',
    });

    await workflow.save();
    return workflow.toObject();
  }

  async update(id: string, input: UpdateWorkflowInput): Promise<IWorkflow | null> {
    await ensureMongoConnection();
    
    const updateData: any = { ...input };
    
    if (input.steps) {
      updateData.steps = input.steps.map((step: any, index: number) => ({
        _id: step._id || nanoid(),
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

    return Workflow.findByIdAndUpdate(id, updateData, { new: true }).lean();
  }

  async updateStatus(id: string, status: WorkflowStatus): Promise<IWorkflow | null> {
    await ensureMongoConnection();
    return Workflow.findByIdAndUpdate(id, { status }, { new: true }).lean();
  }

  async delete(id: string): Promise<boolean> {
    await ensureMongoConnection();
    
    // Cascade delete: remove all related data first
    const [runsResult, messagesResult, processedResult] = await Promise.all([
      WorkflowRun.deleteMany({ workflowId: id }),
      WorkflowMessage.deleteMany({ workflowId: id }),
      WorkflowProcessedEntry.deleteMany({ workflowId: id }),
    ]);
    
    console.log(`Cascade delete for workflow ${id}: ${runsResult.deletedCount} runs, ${messagesResult.deletedCount} messages, ${processedResult.deletedCount} processed entries`);
    
    // Now delete the workflow itself
    const result = await Workflow.deleteOne({ _id: id });
    return result.deletedCount > 0;
  }

  async triggerWorkflow(
    workflowId: string, 
    userId: string, 
    userEmail: string, 
    triggerData?: Record<string, any>
  ): Promise<IWorkflowRun | null> {
    await ensureMongoConnection();
    
    const workflow = await Workflow.findById(workflowId);
    if (!workflow || workflow.status !== 'active' || workflow.steps.length === 0) {
      return null;
    }

    // Atomic deduplication at trigger level using findOneAndUpdate with upsert
    const wasMarked = await this.tryMarkUserProcessed(workflowId, userEmail, userId);
    if (!wasMarked) {
      console.log(`User ${userEmail} already processed for workflow ${workflowId}`);
      return null;
    }

    // Secondary safety: check for existing active run by email (stable identifier)
    const emailLower = userEmail.toLowerCase();
    const existingRun = await WorkflowRun.findOne({ 
      workflowId, 
      userEmail: { $regex: new RegExp(`^${emailLower}$`, 'i') },
      status: 'active' 
    });
    
    if (existingRun) {
      console.log(`User ${userEmail} already has an active run for workflow ${workflowId}`);
      return null;
    }

    const run = new WorkflowRun({
      _id: nanoid(),
      workflowId,
      userId,
      userEmail,
      triggerData,
      currentStepIndex: 0,
      status: 'active',
      startedAt: new Date(),
    });

    await run.save();

    const firstStep = workflow.steps[0];
    const delayMs = calculateDelayMs(firstStep.delayAmount, firstStep.delayUnit);
    const scheduledFor = new Date(Date.now() + delayMs);

    // Build personalizations with trigger data and content fields
    const messagePersonalizations: Record<string, any> = {
      ...triggerData,
    };
    
    // Get localized content based on user's country from triggerData
    const userCountry = triggerData?.country;
    const localizedContent = getLocalizedContent(firstStep, userCountry);
    
    // Apply variable substitution to content fields
    const substitutionVars = triggerData || {};
    
    // Add content fields with variable substitution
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
    // Add language code for template logic
    if (userCountry) {
      const lang = COUNTRY_TO_LANGUAGE[(userCountry || '').toUpperCase()];
      if (lang) {
        messagePersonalizations.language_code = lang;
      }
    }

    // Use step's fromEmail, or fall back to FROM_EMAIL environment variable
    const defaultFromEmail = process.env.FROM_EMAIL || 'noreply@yourcompany.com';
    const resolvedFromEmail = firstStep.fromEmail || defaultFromEmail;
    
    const message = new WorkflowMessage({
      _id: nanoid(),
      workflowId,
      workflowRunId: run._id,
      stepId: firstStep._id,
      stepIndex: 0,
      userId,
      userEmail,
      sendgridTemplateId: firstStep.sendgridTemplateId,
      subject: firstStep.subject,
      fromEmail: resolvedFromEmail,
      fromName: firstStep.fromName,
      asmGroupId: firstStep.asmGroupId,
      personalizations: messagePersonalizations,
      scheduledFor,
      status: 'pending',
    });

    await message.save();

    await Workflow.findByIdAndUpdate(workflowId, {
      $inc: { 'stats.totalRuns': 1, 'stats.activeRuns': 1 }
    });

    console.log(`Created workflow run for ${userEmail}, first message scheduled for ${scheduledFor}`);
    return run.toObject();
  }

  async getRuns(workflowId: string, limit = 50): Promise<IWorkflowRun[]> {
    await ensureMongoConnection();
    return WorkflowRun.find({ workflowId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  }

  async getRunById(runId: string): Promise<IWorkflowRun | null> {
    await ensureMongoConnection();
    return WorkflowRun.findById(runId).lean();
  }

  async getRunMessages(runId: string): Promise<IWorkflowMessage[]> {
    await ensureMongoConnection();
    return WorkflowMessage.find({ workflowRunId: runId })
      .sort({ stepIndex: 1 })
      .lean();
  }

  async getWorkflowMessages(workflowId: string, limit = 100): Promise<IWorkflowMessage[]> {
    await ensureMongoConnection();
    return WorkflowMessage.find({ workflowId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  }

  async getPendingMessages(limit = 100): Promise<IWorkflowMessage[]> {
    await ensureMongoConnection();
    return WorkflowMessage.find({
      status: 'pending',
      scheduledFor: { $lte: new Date() }
    })
      .sort({ scheduledFor: 1 })
      .limit(limit)
      .lean();
  }

  /**
   * Atomically claim a message for sending to prevent race conditions.
   * Returns the claimed message or null if already claimed by another process.
   */
  async claimMessage(messageId: string): Promise<IWorkflowMessage | null> {
    await ensureMongoConnection();
    
    const message = await WorkflowMessage.findOneAndUpdate(
      { _id: messageId, status: 'pending' },
      { status: 'sending', $inc: { attempts: 1 } },
      { new: true }
    );
    
    if (!message) {
      console.log(`⚠️ Message ${messageId} already claimed, skipping`);
      return null;
    }
    
    return message.toObject();
  }

  async markMessageSent(
    messageId: string, 
    sendgridMessageId: string
  ): Promise<IWorkflowMessage | null> {
    await ensureMongoConnection();
    
    // Update message from 'sending' to 'sent' (message was claimed first)
    const message = await WorkflowMessage.findOneAndUpdate(
      { _id: messageId, status: 'sending' },
      {
        status: 'sent',
        sentAt: new Date(),
        sendgridMessageId,
        error: null
      },
      { new: true }
    );
    
    if (!message) {
      console.log(`⚠️ Message ${messageId} not in 'sending' state, cannot mark sent`);
      return null;
    }

    // Update workflow stats
    await Workflow.findByIdAndUpdate(message.workflowId, {
      $inc: { 'stats.totalMessagesSent': 1 }
    });

    const workflow = await Workflow.findById(message.workflowId);
    if (workflow) {
      const nextStepIndex = message.stepIndex + 1;
      
      if (nextStepIndex < workflow.steps.length) {
        const nextStep = workflow.steps[nextStepIndex];
        const delayMs = calculateDelayMs(nextStep.delayAmount, nextStep.delayUnit);
        const scheduledFor = new Date(Date.now() + delayMs);

        // Build personalizations for next step with content fields
        const nextPersonalizations: Record<string, any> = {
          ...(message.personalizations || {}),
        };
        
        // Get localized content based on user's country from existing personalizations
        const userCountry = message.personalizations?.country;
        const nextLocalizedContent = getLocalizedContent(nextStep, userCountry);
        
        // Apply variable substitution using stored personalizations (which contain user/cart data)
        const substitutionVars = message.personalizations || {};
        
        // Add content fields from next step with variable substitution
        if (nextLocalizedContent.title) {
          nextPersonalizations.title = substituteVariables(nextLocalizedContent.title, substitutionVars);
        }
        if (nextLocalizedContent.message) {
          nextPersonalizations.message = substituteVariables(nextLocalizedContent.message, substitutionVars);
        }
        // Explicitly set CTA fields - use empty string if not defined to prevent inheritance from previous step
        nextPersonalizations.cta_name = nextLocalizedContent.ctaName 
          ? substituteVariables(nextLocalizedContent.ctaName, substitutionVars) 
          : '';
        nextPersonalizations.cta_link = nextLocalizedContent.ctaLink 
          ? substituteVariables(nextLocalizedContent.ctaLink, substitutionVars) 
          : '';

        // Use step's fromEmail, or inherit from previous message, or fall back to FROM_EMAIL
        const defaultFromEmail = process.env.FROM_EMAIL || 'noreply@yourcompany.com';
        const resolvedFromEmail = nextStep.fromEmail || message.fromEmail || defaultFromEmail;

        const nextMessage = new WorkflowMessage({
          _id: nanoid(),
          workflowId: message.workflowId,
          workflowRunId: message.workflowRunId,
          stepId: nextStep._id,
          stepIndex: nextStepIndex,
          userId: message.userId,
          userEmail: message.userEmail,
          sendgridTemplateId: nextStep.sendgridTemplateId,
          subject: nextStep.subject,
          fromEmail: resolvedFromEmail,
          fromName: nextStep.fromName,
          asmGroupId: nextStep.asmGroupId,
          personalizations: nextPersonalizations,
          scheduledFor,
          status: 'pending',
        });

        await nextMessage.save();

        await WorkflowRun.findByIdAndUpdate(message.workflowRunId, {
          currentStepIndex: nextStepIndex,
          lastMessageSentAt: new Date()
        });
      } else {
        await WorkflowRun.findByIdAndUpdate(message.workflowRunId, {
          status: 'completed',
          completedAt: new Date(),
          lastMessageSentAt: new Date()
        });

        await Workflow.findByIdAndUpdate(message.workflowId, {
          $inc: { 'stats.activeRuns': -1, 'stats.completedRuns': 1 }
        });
      }
    }

    return message;
  }

  async markMessageFailed(messageId: string, error: string): Promise<IWorkflowMessage | null> {
    await ensureMongoConnection();
    
    // Only update if message is in 'sending' status (was claimed)
    const message = await WorkflowMessage.findOneAndUpdate(
      { _id: messageId, status: 'sending' },
      {
        status: 'failed',
        error
      },
      { new: true }
    );

    if (message) {
      await Workflow.findByIdAndUpdate(message.workflowId, {
        $inc: { 'stats.totalMessagesFailed': 1 }
      });
    }

    return message;
  }

  async cancelRun(runId: string): Promise<IWorkflowRun | null> {
    await ensureMongoConnection();
    
    const run = await WorkflowRun.findByIdAndUpdate(
      runId,
      { status: 'cancelled' },
      { new: true }
    );

    if (run) {
      await WorkflowMessage.updateMany(
        { workflowRunId: runId, status: 'pending' },
        { status: 'cancelled' }
      );

      await Workflow.findByIdAndUpdate(run.workflowId, {
        $inc: { 'stats.activeRuns': -1 }
      });
    }

    return run;
  }

  async retryFailedMessages(workflowId: string): Promise<number> {
    await ensureMongoConnection();
    
    const result = await WorkflowMessage.updateMany(
      { workflowId, status: 'failed' },
      { 
        status: 'pending', 
        error: null, 
        attempts: 0,
        scheduledFor: new Date()
      }
    );

    console.log(`🔄 Reset ${result.modifiedCount} failed messages for workflow ${workflowId} to pending`);
    return result.modifiedCount;
  }

  async getWorkflowStats(workflowId: string) {
    await ensureMongoConnection();
    
    const [totalRuns, activeRuns, completedRuns, messageStats] = await Promise.all([
      WorkflowRun.countDocuments({ workflowId }),
      WorkflowRun.countDocuments({ workflowId, status: 'active' }),
      WorkflowRun.countDocuments({ workflowId, status: 'completed' }),
      WorkflowMessage.aggregate([
        { $match: { workflowId } },
        { $group: {
          _id: '$status',
          count: { $sum: 1 }
        }}
      ])
    ]);

    const messagesByStatus = messageStats.reduce((acc: any, curr: any) => {
      acc[curr._id] = curr.count;
      return acc;
    }, {});

    return {
      totalRuns,
      activeRuns,
      completedRuns,
      messagesSent: messagesByStatus.sent || 0,
      messagesFailed: messagesByStatus.failed || 0,
      messagesPending: messagesByStatus.pending || 0,
    };
  }

  /**
   * Get detailed activity summary using email-based comparison (not userId)
   * This provides accurate tracking even when userIds change during regeneration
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
    await ensureMongoConnection();
    
    const workflow = await Workflow.findById(workflowId).lean();
    if (!workflow) {
      throw new Error('Workflow not found');
    }
    
    const segment = await Segment.findById(workflow.segmentId).lean();
    const segmentUserIds = segment?.userIds || [];
    
    // Get all processed entries (using email as key)
    const processedEntries = await WorkflowProcessedEntry.find({ workflowId }).lean();
    const processedEmails = new Set(processedEntries.map(e => e.userEmail?.toLowerCase()));
    
    // Get all workflow runs
    const runs = await WorkflowRun.find({ workflowId }).lean();
    const runsByEmail = new Map<string, IWorkflowRun>();
    runs.forEach(r => runsByEmail.set(r.userEmail?.toLowerCase(), r));
    
    // Build email map for segment users using batch lookup
    const segmentEmailMap = new Map<string, string>(); // email -> userId
    const usersDB = mongoose.connection.useDb('users');
    
    // Batch load all users by their IDs (much faster than individual lookups)
    // Cast to any[] to handle string IDs (nanoid format, not ObjectId)
    const userDocs = await usersDB.collection('all_users_v2').find(
      { _id: { $in: segmentUserIds as any[] } },
      { projection: { _id: 1, email: 1 } }
    ).toArray();
    
    for (const doc of userDocs) {
      if (doc.email) {
        segmentEmailMap.set(String(doc.email).toLowerCase(), String(doc._id));
      }
    }
    
    // Fallback: check unknown_users for any IDs not found in all_users_v2
    const foundUserIds = new Set(userDocs.map(d => String(d._id)));
    const missingUserIds = segmentUserIds.filter(id => !foundUserIds.has(id));
    
    if (missingUserIds.length > 0) {
      const unknownDocs = await usersDB.collection('unknown_users').find(
        { _id: { $in: missingUserIds as any[] } },
        { projection: { _id: 1, email: 1 } }
      ).toArray();
      
      for (const doc of unknownDocs) {
        if (doc.email) {
          segmentEmailMap.set(String(doc.email).toLowerCase(), String(doc._id));
        }
      }
    }
    
    // Find users in segment whose email has NOT been processed
    const inSegmentNotProcessed: Array<{ email: string; userId: string }> = [];
    segmentEmailMap.forEach((userId, email) => {
      if (!processedEmails.has(email)) {
        inSegmentNotProcessed.push({ email, userId });
      }
    });
    
    // Find users who were processed but are no longer in segment
    const processedButLeftSegment: Array<{ email: string; status: string }> = [];
    for (const entry of processedEntries) {
      const emailLower = entry.userEmail?.toLowerCase();
      if (emailLower && !segmentEmailMap.has(emailLower)) {
        const run = runsByEmail.get(emailLower);
        processedButLeftSegment.push({ 
          email: entry.userEmail, 
          status: run?.status || 'unknown'
        });
      }
    }
    
    // Get message stats
    const messageStats = await WorkflowMessage.aggregate([
      { $match: { workflowId } },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);
    const msgCounts = messageStats.reduce((acc: any, curr: any) => {
      acc[curr._id] = curr.count;
      return acc;
    }, {});
    
    // Count runs by status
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
      }
    };
  }

  async isUserInSegment(email: string, segmentId: string): Promise<boolean> {
    await ensureMongoConnection();
    
    try {
      const segment = await Segment.findById(segmentId).lean();
      if (!segment) {
        console.log(`⚠️ Segment ${segmentId} not found`);
        return false;
      }

      const emailLower = email.toLowerCase();
      
      // Check if user email is in the segment's userIds array
      if (segment.userIds && segment.userIds.length > 0) {
        if (segment.userIds.includes(emailLower)) {
          return true;
        }
      }

      // Re-evaluate segment rules for this user
      const matchCount = await mongoSegmentationService.evaluateSegmentForEmail(emailLower, segment.rules);
      return matchCount > 0;
    } catch (error) {
      console.error(`Error checking segment membership for ${email}:`, error);
      return false;
    }
  }

  /**
   * Check if a user has already been processed for a workflow
   */
  async hasUserBeenProcessed(workflowId: string, userEmail: string): Promise<boolean> {
    await ensureMongoConnection();
    const entry = await WorkflowProcessedEntry.findOne({ 
      workflowId, 
      userEmail: userEmail.toLowerCase() 
    });
    return !!entry;
  }

  /**
   * Mark a user as processed for a workflow
   */
  async markUserProcessed(workflowId: string, userEmail: string, userId?: string): Promise<void> {
    await ensureMongoConnection();
    try {
      await WorkflowProcessedEntry.create({
        _id: nanoid(),
        workflowId,
        userEmail: userEmail.toLowerCase(),
        userId,
        processedAt: new Date(),
      });
    } catch (error: any) {
      // Ignore duplicate key errors - user already processed
      if (error.code !== 11000) {
        throw error;
      }
    }
  }

  /**
   * Try to mark a user as processed - returns true if successful, false if already processed
   * This is used for atomic duplicate prevention
   */
  async tryMarkUserProcessed(workflowId: string, userEmail: string, userId?: string): Promise<boolean> {
    await ensureMongoConnection();
    const emailLower = userEmail.toLowerCase();
    try {
      // Try to insert directly - unique index will prevent duplicates atomically
      // This is the only truly race-safe approach
      await WorkflowProcessedEntry.create({
        _id: nanoid(),
        workflowId,
        userEmail: emailLower,
        userId,
        processedAt: new Date()
      });
      
      return true; // Successfully marked as processed
    } catch (error: any) {
      // Duplicate key error (code 11000) - user already processed
      if (error.code === 11000) {
        console.log(`⚠️ User ${emailLower} already processed for workflow ${workflowId} (duplicate key)`);
        return false;
      }
      throw error;
    }
  }

  /**
   * Process segment entries for all active workflows
   * This is called by the scheduled job to trigger workflows for new segment entries
   */
  async processSegmentEntries(): Promise<{ processed: number; errors: number }> {
    await ensureMongoConnection();
    
    let processed = 0;
    let errors = 0;
    
    try {
      const activeWorkflows = await this.getActiveWorkflows();
      console.log(`🔄 Processing segment entries for ${activeWorkflows.length} active workflows`);

      for (const workflow of activeWorkflows) {
        if (!workflow.segmentId || workflow.steps.length === 0) {
          continue;
        }

        try {
          // Get the segment
          const segment = await Segment.findById(workflow.segmentId).lean();
          if (!segment) {
            console.log(`⚠️ Workflow "${workflow.name}": Segment ${workflow.segmentId} not found`);
            continue;
          }

          // Get current segment members (user IDs)
          const segmentUserIds = segment.userIds || [];
          if (segmentUserIds.length === 0) {
            continue;
          }

          // Get already processed users for this workflow (by email - stable identifier)
          const processedEntries = await WorkflowProcessedEntry.find({ 
            workflowId: workflow._id 
          }).select('userEmail').lean();
          const processedEmails = new Set(processedEntries.map(e => e.userEmail?.toLowerCase()));

          // Build a map of userId -> email for filtering
          // We need to look up emails first to compare against processed emails
          const userEmailMap = new Map<string, string>();
          for (const userId of segmentUserIds) {
            const profile = await getUserProfileWithFallback(userId);
            if (profile?.email) {
              userEmailMap.set(userId, profile.email.toLowerCase());
            }
          }

          // Find new entries (users in segment whose email has not been processed)
          const newEntries = segmentUserIds.filter(userId => {
            const email = userEmailMap.get(userId);
            return email && !processedEmails.has(email);
          });

          if (newEntries.length > 0) {
            console.log(`📧 Workflow "${workflow.name}": Found ${newEntries.length} new segment entries`);
          }

          // Trigger workflow for each new entry (userIds are user IDs, need to look up emails)
          for (const userId of newEntries) {
            try {
              // Look up user profile with fallback to unknown_users
              const profile = await getUserProfileWithFallback(userId);
              if (!profile?.email) {
                console.log(`⚠️ No email found for user ${userId}, skipping workflow trigger`);
                continue;
              }
              
              // Fetch cart data for abandoned cart workflows
              const cart = await getUserAbandonedCart(profile.email);
              const cartVars = buildCartVariables(cart);
              
              // Build trigger data with user profile info for SendGrid personalizations
              const standardizedCountry = standardizeCountryCode(profile.country);
              const triggerData: Record<string, any> = { 
                source: 'segment_entry', 
                segmentId: segment._id,
                // User fields for template variables
                user: {
                  firstName: profile.first_name,
                  lastName: profile.last_name,
                  email: profile.email,
                  country: standardizedCountry,
                  currency: profile.currency,
                },
                // Also include flat fields for backward compatibility
                first_name: profile.first_name,
                last_name: profile.last_name,
                country: standardizedCountry,
                currency: profile.currency,
                email: profile.email,
                // Cart variables for abandoned cart workflows
                cart: cartVars,
              };
              
              // Trigger the workflow - it now handles its own atomic deduplication
              const run = await this.triggerWorkflow(
                workflow._id,
                userId,
                profile.email,
                triggerData
              );

              if (run) {
                processed++;
                console.log(`✅ Triggered workflow "${workflow.name}" for ${profile.email}`);
              }
            } catch (error) {
              console.error(`❌ Error triggering workflow for ${userId}:`, error);
              errors++;
            }
          }
        } catch (error) {
          console.error(`❌ Error processing workflow "${workflow.name}":`, error);
          errors++;
        }
      }

      if (processed > 0 || errors > 0) {
        console.log(`📊 Segment entry processing complete: ${processed} triggered, ${errors} errors`);
      }

      return { processed, errors };
    } catch (error) {
      console.error('❌ Error in processSegmentEntries:', error);
      return { processed, errors: errors + 1 };
    }
  }

  /**
   * Clear processed entries for a workflow (useful when resetting)
   */
  async clearProcessedEntries(workflowId: string): Promise<number> {
    await ensureMongoConnection();
    const result = await WorkflowProcessedEntry.deleteMany({ workflowId });
    return result.deletedCount;
  }

  /**
   * Process segment entries for a specific workflow (manual trigger)
   */
  async processSegmentEntriesForWorkflow(workflowId: string): Promise<{ processed: number; errors: number }> {
    await ensureMongoConnection();
    
    let processed = 0;
    let errors = 0;
    
    try {
      const workflow = await Workflow.findById(workflowId).lean();
      if (!workflow) {
        throw new Error('Workflow not found');
      }
      
      if (!workflow.segmentId || workflow.steps.length === 0) {
        return { processed: 0, errors: 0 };
      }
      
      // Get the segment
      const segment = await Segment.findById(workflow.segmentId).lean();
      if (!segment) {
        throw new Error(`Segment ${workflow.segmentId} not found`);
      }
      
      // Get current segment members (user IDs)
      const segmentUserIds = segment.userIds || [];
      if (segmentUserIds.length === 0) {
        console.log(`📭 Workflow "${workflow.name}": No users in segment`);
        return { processed: 0, errors: 0 };
      }
      
      console.log(`🔍 Workflow "${workflow.name}": Checking ${segmentUserIds.length} segment members`);
      
      // Get already processed users for this workflow (by email - stable identifier)
      const processedEntries = await WorkflowProcessedEntry.find({ 
        workflowId: workflow._id 
      }).select('userEmail').lean();
      const processedEmails = new Set(processedEntries.map(e => e.userEmail?.toLowerCase()));
      
      // Build a map of userId -> email and filter out already processed
      const userEmailMap = new Map<string, string>();
      for (const userId of segmentUserIds) {
        const profile = await getUserProfileWithFallback(userId);
        if (profile?.email) {
          userEmailMap.set(userId, profile.email.toLowerCase());
        }
      }
      
      // Find new entries (users whose email has not been processed)
      const newEntries = segmentUserIds.filter(userId => {
        const email = userEmailMap.get(userId);
        return email && !processedEmails.has(email);
      });
      
      if (newEntries.length === 0) {
        console.log(`📭 Workflow "${workflow.name}": No new entries to process`);
        return { processed: 0, errors: 0 };
      }
      
      console.log(`📧 Workflow "${workflow.name}": Found ${newEntries.length} new entries to process`);
      
      // Trigger workflow for each new entry
      for (const userId of newEntries) {
        try {
          // Look up user profile with fallback to unknown_users
          const profile = await getUserProfileWithFallback(userId);
          if (!profile?.email) {
            console.log(`⚠️ No email found for user ${userId}, skipping`);
            continue;
          }
          
          // Fetch cart data for abandoned cart workflows
          const cart = await getUserAbandonedCart(profile.email);
          const cartVars = buildCartVariables(cart);
          
          // Build trigger data with user profile info for SendGrid personalizations
          const standardizedCountry = standardizeCountryCode(profile.country);
          const triggerData: Record<string, any> = { 
            source: 'manual_trigger', 
            segmentId: segment._id,
            // User fields for template variables
            user: {
              firstName: profile.first_name,
              lastName: profile.last_name,
              email: profile.email,
              country: standardizedCountry,
              currency: profile.currency,
            },
            // Also include flat fields for backward compatibility
            first_name: profile.first_name,
            last_name: profile.last_name,
            country: standardizedCountry,
            currency: profile.currency,
            email: profile.email,
            // Cart variables for abandoned cart workflows
            cart: cartVars,
          };
          
          const run = await this.triggerWorkflow(
            workflow._id,
            userId,
            profile.email,
            triggerData
          );
          
          if (run) {
            processed++;
            console.log(`✅ Triggered workflow "${workflow.name}" for ${profile.email}`);
          }
        } catch (error) {
          console.error(`❌ Error triggering for ${userId}:`, error);
          errors++;
        }
      }
      
      console.log(`📊 Manual processing complete: ${processed} triggered, ${errors} errors`);
      return { processed, errors };
    } catch (error) {
      console.error('❌ Error in processSegmentEntriesForWorkflow:', error);
      throw error;
    }
  }

  /**
   * Check segment membership for active runs and handle exits with grace period
   * Grace period: 1 hour (protects against temporary segment recalculation issues)
   */
  async processSegmentExits(): Promise<{ checked: number; exited: number; cancelled: number }> {
    await ensureMongoConnection();
    
    const GRACE_PERIOD_MS = 60 * 60 * 1000; // 1 hour
    let checked = 0;
    let exited = 0;
    let cancelled = 0;
    
    try {
      // Get all active workflows
      const activeWorkflows = await this.getActiveWorkflows();
      
      for (const workflow of activeWorkflows) {
        if (!workflow.segmentId) continue;
        
        // Get segment's current user IDs
        const segment = await Segment.findById(workflow.segmentId).lean();
        if (!segment) continue;
        
        const segmentUserIds = segment.userIds || [];
        
        // Build a set of emails from segment userIds
        // Segments can store either emails directly OR database user IDs
        // We need to handle both cases efficiently using bulk queries
        const segmentEmails = new Set<string>();
        const idsToLookup: string[] = [];
        
        // First pass: separate emails from database IDs
        for (const userId of segmentUserIds) {
          const userIdLower = userId.toLowerCase();
          if (userIdLower.includes('@')) {
            segmentEmails.add(userIdLower);
          } else {
            idsToLookup.push(userId);
          }
        }
        
        // Bulk lookup for database IDs if any, using existing mongoose connection
        if (idsToLookup.length > 0) {
          // Verify mongoose connection is ready
          if (mongoose.connection.readyState !== 1) {
            console.error('❌ Segment exit check: Mongoose not connected, skipping segment', workflow.segmentId);
            continue;
          }
          
          const CHUNK_SIZE = 1000; // Process in chunks to avoid $in size limits
          const allFoundIds = new Set<string>();
          
          // Process in chunks to handle large segments
          for (let i = 0; i < idsToLookup.length; i += CHUNK_SIZE) {
            const chunk = idsToLookup.slice(i, i + CHUNK_SIZE);
            
            // Query all_users_v2 for loyalty/newsletter users using users database
            const usersDB = mongoose.connection.useDb('users', { useCache: true });
            const loyaltyUsers = await usersDB.collection('all_users_v2')
              .find({ _id: { $in: chunk } as any }, { projection: { _id: 1, email: 1, emailLower: 1 } })
              .toArray();
            
            for (const user of loyaltyUsers) {
              const email = (user.emailLower || user.email || '').toLowerCase();
              if (email) {
                segmentEmails.add(email);
                allFoundIds.add(String(user._id));
              }
            }
          }
          
          // Check unknown_users for remaining IDs
          const remainingIds = idsToLookup.filter(id => !allFoundIds.has(id));
          
          if (remainingIds.length > 0) {
            for (let i = 0; i < remainingIds.length; i += CHUNK_SIZE) {
              const chunk = remainingIds.slice(i, i + CHUNK_SIZE);
              const usersDB = mongoose.connection.useDb('users', { useCache: true });
              const unknownUsers = await usersDB.collection('unknown_users')
                .find({ _id: { $in: chunk } as any }, { projection: { _id: 1, email: 1, emailLower: 1 } })
                .toArray();
              
              for (const user of unknownUsers) {
                const email = (user.emailLower || user.email || '').toLowerCase();
                if (email) segmentEmails.add(email);
              }
            }
          }
        }
        
        // Get all active runs for this workflow
        const activeRuns = await WorkflowRun.find({ 
          workflowId: workflow._id, 
          status: 'active' 
        }).lean();
        
        for (const run of activeRuns) {
          checked++;
          // Use email (lowercase) to check segment membership
          const userEmailLower = run.userEmail?.toLowerCase() || '';
          const isInSegment = segmentEmails.has(userEmailLower);
          
          if (isInSegment) {
            // User is in segment - clear leftSegmentAt if it was set
            if (run.leftSegmentAt) {
              await WorkflowRun.findByIdAndUpdate(run._id, { 
                $unset: { leftSegmentAt: 1 } 
              });
              console.log(`🔄 User ${run.userEmail} re-entered segment, cleared exit timer`);
            }
          } else {
            // User is not in segment
            if (!run.leftSegmentAt) {
              // First time detecting exit - start grace period
              await WorkflowRun.findByIdAndUpdate(run._id, { 
                leftSegmentAt: new Date() 
              });
              exited++;
              console.log(`⏱️ User ${run.userEmail} left segment, starting 1h grace period`);
            } else {
              // Check if grace period has expired
              const timeSinceExit = Date.now() - new Date(run.leftSegmentAt).getTime();
              if (timeSinceExit >= GRACE_PERIOD_MS) {
                // Grace period expired - cancel the run
                await this.cancelRun(run._id);
                cancelled++;
                console.log(`🚫 User ${run.userEmail} cancelled after grace period (left segment >1h ago)`);
              }
            }
          }
        }
      }
      
      if (checked > 0) {
        console.log(`📊 Segment exit check: ${checked} runs checked, ${exited} newly exited, ${cancelled} cancelled`);
      }
      
      return { checked, exited, cancelled };
    } catch (error) {
      console.error('❌ Error in processSegmentExits:', error);
      return { checked, exited, cancelled };
    }
  }

  /**
   * Complete all active runs and cancel pending messages for a workflow
   */
  async completeAllActiveRuns(workflowId: string): Promise<{ completedRuns: number; cancelledMessages: number }> {
    await ensureMongoConnection();
    
    try {
      // Mark all active runs as completed
      const runResult = await WorkflowRun.updateMany(
        { workflowId, status: 'active' },
        { $set: { status: 'completed', completedAt: new Date() } }
      );
      
      // Cancel all pending/sending messages
      const msgResult = await WorkflowMessage.updateMany(
        { workflowId, status: { $in: ['pending', 'sending'] } },
        { $set: { status: 'cancelled' } }
      );
      
      // Update workflow stats
      const completedCount = await WorkflowRun.countDocuments({ workflowId, status: 'completed' });
      await Workflow.findByIdAndUpdate(workflowId, {
        $set: { 'stats.activeRuns': 0, 'stats.completedRuns': completedCount }
      });
      
      console.log(`✅ Completed ${runResult.modifiedCount} active runs and cancelled ${msgResult.modifiedCount} pending messages`);
      
      return { 
        completedRuns: runResult.modifiedCount, 
        cancelledMessages: msgResult.modifiedCount 
      };
    } catch (error: any) {
      console.error('❌ Error completing active runs:', error);
      throw error;
    }
  }

  /**
   * Restart a workflow by clearing all processed entries, runs, and messages
   */
  async restartWorkflow(workflowId: string): Promise<{ clearedEntries: number; clearedRuns: number; clearedMessages: number }> {
    await ensureMongoConnection();
    
    try {
      const entriesResult = await WorkflowProcessedEntry.deleteMany({ workflowId });
      const runsResult = await WorkflowRun.deleteMany({ workflowId });
      const messagesResult = await WorkflowMessage.deleteMany({ workflowId });
      
      await Workflow.findByIdAndUpdate(workflowId, {
        $set: { 
          'stats.totalRuns': 0, 
          'stats.activeRuns': 0, 
          'stats.completedRuns': 0, 
          'stats.totalMessagesSent': 0, 
          'stats.totalMessagesFailed': 0 
        }
      });
      
      console.log(`🔄 Workflow restarted: ${entriesResult.deletedCount} entries, ${runsResult.deletedCount} runs, ${messagesResult.deletedCount} messages`);
      
      return { 
        clearedEntries: entriesResult.deletedCount, 
        clearedRuns: runsResult.deletedCount, 
        clearedMessages: messagesResult.deletedCount 
      };
    } catch (error: any) {
      console.error('❌ Error restarting workflow:', error);
      throw error;
    }
  }
  /**
   * Deduplicate workflow runs and messages - keeps the oldest run per user and removes duplicates
   */
  async deduplicateWorkflow(workflowId: string): Promise<{ removedRuns: number; removedMessages: number }> {
    await ensureMongoConnection();
    
    try {
      // Get all runs for this workflow
      const allRuns = await WorkflowRun.find({ workflowId }).sort({ createdAt: 1 }).lean();
      
      // Group by userId
      const runsByUser: Record<string, typeof allRuns> = {};
      allRuns.forEach(run => {
        if (!runsByUser[run.userId]) runsByUser[run.userId] = [];
        runsByUser[run.userId].push(run);
      });
      
      // Find duplicate run IDs to remove (keep the first/oldest one per user)
      const runIdsToRemove: string[] = [];
      for (const [userId, runs] of Object.entries(runsByUser)) {
        if (runs.length > 1) {
          // Keep the first (oldest), remove the rest
          const duplicates = runs.slice(1);
          runIdsToRemove.push(...duplicates.map(r => r._id));
          console.log(`🔄 User ${runs[0].userEmail}: keeping run ${runs[0]._id}, removing ${duplicates.length} duplicates`);
        }
      }
      
      if (runIdsToRemove.length === 0) {
        console.log(`✅ No duplicates found in workflow ${workflowId}`);
        return { removedRuns: 0, removedMessages: 0 };
      }
      
      // Delete duplicate runs and their messages
      const messagesResult = await WorkflowMessage.deleteMany({ workflowRunId: { $in: runIdsToRemove } });
      const runsResult = await WorkflowRun.deleteMany({ _id: { $in: runIdsToRemove } });
      
      // Update workflow stats
      const activeCount = await WorkflowRun.countDocuments({ workflowId, status: 'active' });
      const completedCount = await WorkflowRun.countDocuments({ workflowId, status: 'completed' });
      const totalCount = await WorkflowRun.countDocuments({ workflowId });
      
      await Workflow.findByIdAndUpdate(workflowId, {
        $set: { 
          'stats.totalRuns': totalCount,
          'stats.activeRuns': activeCount, 
          'stats.completedRuns': completedCount 
        }
      });
      
      console.log(`✅ Deduplication complete: removed ${runsResult.deletedCount} runs and ${messagesResult.deletedCount} messages`);
      
      return { 
        removedRuns: runsResult.deletedCount, 
        removedMessages: messagesResult.deletedCount 
      };
    } catch (error: any) {
      console.error('❌ Error deduplicating workflow:', error);
      throw error;
    }
  }
  /**
   * Reset cancelled messages and runs back to pending/active status for a workflow
   */
  async resetCancelledMessages(workflowId: string): Promise<{ resetRuns: number; resetMessages: number }> {
    await ensureMongoConnection();
    
    try {
      // Reset cancelled runs back to active
      const runResult = await WorkflowRun.updateMany(
        { workflowId, status: 'cancelled' },
        { 
          $set: { status: 'active' },
          $unset: { leftSegmentAt: 1 }
        }
      );
      
      // Reset cancelled messages back to pending
      const msgResult = await WorkflowMessage.updateMany(
        { workflowId, status: 'cancelled' },
        { $set: { status: 'pending' } }
      );
      
      console.log(`✅ Reset ${runResult.modifiedCount} cancelled runs to active and ${msgResult.modifiedCount} cancelled messages to pending`);
      
      return { 
        resetRuns: runResult.modifiedCount, 
        resetMessages: msgResult.modifiedCount 
      };
    } catch (error: any) {
      console.error('❌ Error resetting cancelled messages:', error);
      throw error;
    }
  }
}

export const workflowService = new WorkflowService();
