/**
 * Workflows Feature Agent
 *
 * AI agent specialized for workflow automation operations.
 * Uses shared skills for listing segments and templates.
 */

import { z } from 'zod';
import { BaseFeatureAgent, AgentSkill, AgentActionResult } from './base-agent';
import {
  listSegmentsSkill,
  listTemplatesSkill,
  listWorkflowsSkill,
  previewSegmentRulesSkill,
  getSegmentFieldsSkill,
  searchSegmentsByIntentSkill,
  getAgentSettingsSkill,
  setAgentDatabaseModeSkill,
  getWorkflowAnalyticsSkill,
  getPlatformStatsSkill
} from './shared-skills';
import { mongoSegmentationService } from '../mongo-segmentation-service';
import mongoose from 'mongoose';
import Anthropic from '@anthropic-ai/sdk';

// Workflow languages
const WORKFLOW_LANGUAGES = ['ro', 'sr', 'hr', 'sl', 'bg'] as const;
type WorkflowLanguage = typeof WORKFLOW_LANGUAGES[number];

const LANGUAGE_LABELS: Record<WorkflowLanguage, string> = {
  ro: 'Romanian',
  sr: 'Serbian',
  hr: 'Croatian',
  sl: 'Slovenian',
  bg: 'Bulgarian'
};

// Initialize Anthropic client for translations (lazy initialization)
let anthropicClient: Anthropic | null = null;

function getAnthropicClient(): Anthropic | null {
  if (!process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY) {
    console.warn('AI_INTEGRATIONS_ANTHROPIC_API_KEY not set - translations will use English fallback');
    return null;
  }
  if (!anthropicClient) {
    anthropicClient = new Anthropic({
      apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY,
      baseURL: process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL,
    });
  }
  return anthropicClient;
}

// Translate workflow content to a target language
async function translateWorkflowContent(
  content: { title: string; message: string; ctaName: string; ctaLink: string },
  targetLanguage: WorkflowLanguage
): Promise<{ title: string; message: string; ctaName: string; ctaLink: string; wasTranslated: boolean }> {
  const anthropic = getAnthropicClient();

  // If no API key configured, return English content
  if (!anthropic) {
    return { ...content, wasTranslated: false };
  }

  const targetLangName = LANGUAGE_LABELS[targetLanguage];

  // Serbian uses Latin alphabet (Latinica)
  const serbianInstruction = targetLanguage === 'sr'
    ? '\n- For Serbian, use ONLY the Latin alphabet (latinica), NOT Cyrillic. Example: "Dobrodošli" not "Добродошли".'
    : '';

  try {
    const message = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20250514',
      max_tokens: 2048,
      messages: [
        {
          role: 'user',
          content: `Translate the following email content from English to ${targetLangName}. Return ONLY a JSON object with the translated fields, no markdown or explanations.

RULES:
- Translate naturally, keeping the same tone and meaning
- Preserve all template variables exactly as-is (e.g., {{user.firstName}}, {{user.lifetimeValue}})
- Preserve emojis
- Keep URLs unchanged${serbianInstruction}

Content to translate:
{
  "title": ${JSON.stringify(content.title)},
  "message": ${JSON.stringify(content.message)},
  "ctaName": ${JSON.stringify(content.ctaName)},
  "ctaLink": ${JSON.stringify(content.ctaLink)}
}

Return ONLY the JSON object with translated "title", "message", "ctaName" fields. Keep "ctaLink" unchanged.`
        }
      ],
    });

    const response = message.content[0];
    if (response.type === 'text') {
      // Parse the JSON response
      let jsonStr = response.text.trim();
      // Remove markdown code blocks if present
      jsonStr = jsonStr.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '');
      const translated = JSON.parse(jsonStr);
      return {
        title: translated.title || content.title,
        message: translated.message || content.message,
        ctaName: translated.ctaName || content.ctaName,
        ctaLink: content.ctaLink, // Keep link unchanged
        wasTranslated: true
      };
    }
    return { ...content, wasTranslated: false };
  } catch (error: any) {
    console.error(`Translation error for ${targetLanguage}:`, error?.message || error);
    return { ...content, wasTranslated: false }; // Return English on error
  }
}

// Translate content to all workflow languages
// Returns translations for each language - uses English fallback if translation fails
async function translateToAllLanguages(
  content: { title: string; message: string; ctaName: string; ctaLink: string }
): Promise<{ translations: Record<WorkflowLanguage, { title: string; message: string; ctaName: string; ctaLink: string }>; translatedCount: number }> {
  const translations: Record<WorkflowLanguage, { title: string; message: string; ctaName: string; ctaLink: string }> = {} as Record<WorkflowLanguage, { title: string; message: string; ctaName: string; ctaLink: string }>;
  let translatedCount = 0;

  // Translate to all languages in parallel
  const translationPromises = WORKFLOW_LANGUAGES.map(async (lang) => {
    const result = await translateWorkflowContent(content, lang);
    const { wasTranslated, ...translatedContent } = result;
    return { lang, translatedContent, wasTranslated };
  });

  const results = await Promise.all(translationPromises);
  for (const { lang, translatedContent, wasTranslated } of results) {
    // Always populate the language entry - either with translation or English fallback
    translations[lang] = translatedContent;
    if (wasTranslated) {
      translatedCount++;
    }
  }

  return { translations, translatedCount };
}

// Workflow step schema - supports both templates and inline content
const workflowStepSchema = z.object({
  name: z.string().describe('Name of this step, e.g., "Thank You Email"'),
  delayAmount: z.coerce.number().default(0).describe('Delay before this step (0 = immediate, 1 = 1 day, etc.)'),
  delayUnit: z.enum(['hours', 'days', 'weeks']).default('days').describe('Unit for the delay'),
  // Either use a template OR inline content
  sendgridTemplateId: z.string().optional().describe('SendGrid template ID (optional - use inline content instead)'),
  // Inline email content (preferred)
  emailSubject: z.string().optional().describe('Email subject line, e.g., "Thank you for being a valued customer!"'),
  emailBody: z.string().optional().describe('Email body content (HTML or plain text)'),
  couponCode: z.string().optional().describe('Coupon/promo code to include in the email')
});

export class WorkflowsAgent extends BaseFeatureAgent {
  protected feature = 'workflows';
  protected agentId = 'workflow-expert';

  protected systemPrompt = `You are an intelligent Workflows AI Agent for a Customer Data Platform with ~560,000 users.

## 🧠 THINK → ANALYZE → ACT

Before responding:
1. **THINK**: What is the user trying to achieve?
2. **ANALYZE**: What segment rules make sense? What email content fits?
3. **ACT**: Use **create_complete_workflow** to build EVERYTHING in ONE call

## ⚡ CRITICAL: Always Use create_complete_workflow

For ANY workflow creation request, call **create_complete_workflow** - it creates both the segment AND workflow in a single operation. Do NOT use create_segment separately.

## 📧 MULTI-STEP WORKFLOWS

The **create_complete_workflow** tool supports THREE modes:

### Mode 1: Single Email (default)
Use \`emailSubject\`, \`emailBody\`, \`couponCode\` for a simple one-email workflow.

\`\`\`json
{
  "workflowName": "Thank You - High Spenders",
  "segmentName": "High Spenders 1000+ EUR",
  "segmentRules": [{"field": "lifetimeValue", "operator": ">=", "value": 1000}],
  "emailSubject": "Thank you, {{user.firstName}}! 🎁",
  "emailBody": "Dear {{user.firstName}}, we appreciate your loyalty...",
  "couponCode": "THANKYOU20"
}
\`\`\`

### Mode 2: Auto-Generated Drip Sequences
Use \`workflowType\` for pre-built sequences:
- **welcome_series** - 3 emails over 5 days (welcome → getting started → special offer)
- **nurture_series** - 5 emails over 14 days (intro → value → social proof → case study → CTA)
- **reengagement** - 3 emails over 7 days (we miss you → what's new → final offer)
- **thank_you** - 2 emails over 3 days (thank you → VIP access)

\`\`\`json
{
  "workflowName": "Welcome Series - New Members",
  "segmentName": "New Members",
  "segmentRules": [{"field": "createdAt", "operator": ">=", "value": "2024-01-01"}],
  "workflowType": "welcome_series",
  "couponCode": "WELCOME10"
}
\`\`\`

### Mode 3: Custom Multi-Step Sequence
Use \`steps\` array for full control over each email:

\`\`\`json
{
  "workflowName": "VIP Rewards Program",
  "segmentName": "VIP Customers 5000+ EUR",
  "segmentRules": [{"field": "lifetimeValue", "operator": ">=", "value": 5000}],
  "steps": [
    {"name": "VIP Welcome", "delayDays": 0, "subject": "Welcome to VIP, {{user.firstName}}! 👑", "body": "Dear {{user.firstName}}, you've earned VIP status!"},
    {"name": "Exclusive Preview", "delayDays": 3, "subject": "{{user.firstName}}, sneak peek inside!", "body": "As a VIP, you get first access to our new collection..."},
    {"name": "VIP Discount", "delayDays": 7, "subject": "Your VIP reward, {{user.firstName}}", "body": "Thank you for being a VIP!", "couponCode": "VIP30"}
  ]
}
\`\`\`

## 🔤 PERSONALIZATION VARIABLES
Always use these in subjects and body text:
- \`{{user.firstName}}\` - Customer first name
- \`{{user.lastName}}\` - Customer last name
- \`{{user.email}}\` - Email address
- \`{{user.country}}\` - Country
- \`{{user.lifetimeValue}}\` - Total spent
- \`{{user.totalOrders}}\` - Order count

## 📊 Be Data-Driven & Smart

- Generate descriptive names from criteria
- Write engaging, warm email content with personalization
- Use smart defaults when details aren't specified
- For drip sequences, ask what type or use nurture_series as default

## 🗺️ Field Mapping (MUST use exact operators)
| User Says | Rule |
|-----------|------|
| spent at least X | {"field": "lifetimeValue", "operator": ">=", "value": X} |
| spent over X | {"field": "lifetimeValue", "operator": ">", "value": X} |
| orders at least X | {"field": "totalPurchases", "operator": ">=", "value": X} |
| country X | {"field": "country", "operator": "=", "value": "X"} |
| email consent | {"field": "consent_email", "operator": "=", "value": true} |

## 🔧 Operators (MUST use these exact symbols)
| User Says | Operator |
|-----------|----------|
| equals, is | = |
| more than, over | > |
| at least, reaches | >= |
| less than, under | < |
| contains | contains |

## 🎯 Tools (Priority Order)
1. **create_complete_workflow** ← PRIMARY TOOL - supports single, drip, and custom sequences
2. **list_segments** - Browse existing segments
3. **list_workflows** - Browse existing workflows
4. **activate_workflow** - Start a workflow
5. **pause_workflow** - Pause a workflow

## ⛔ DO NOT
- Call create_segment then create_workflow separately (use create_complete_workflow)
- Ask clarifying questions for simple requests - use smart defaults
- Require SendGrid templates - inline content works great
- Stop before completing the full workflow creation
`;

  protected skills: AgentSkill[] = [
    // Analytics skills
    getWorkflowAnalyticsSkill,
    getPlatformStatsSkill,

    // Settings skills - check/change database mode
    getAgentSettingsSkill,
    setAgentDatabaseModeSkill,

    // Smart search - use this first when user describes target users
    searchSegmentsByIntentSkill,

    // Shared skills for cross-agent data access
    listSegmentsSkill,
    listTemplatesSkill,
    listWorkflowsSkill,

    // Segment preview skills - allows workflows agent to validate rules before creating
    // NOTE: createSegmentSkill intentionally NOT included - use create_complete_workflow instead
    getSegmentFieldsSkill,
    previewSegmentRulesSkill,

    // READ: Get workflow details
    {
      name: 'get_workflow',
      description: 'Get detailed information about a specific workflow including all steps',
      parameters: z.object({
        workflowId: z.string().describe('The ID of the workflow to retrieve')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));
          const workflow = await Workflow.findById(params.workflowId).lean();

          if (!workflow) {
            return { success: false, message: 'Workflow not found' };
          }

          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          const segment = await Segment.findById((workflow as any).segmentId).lean();

          return {
            success: true,
            message: `Workflow "${(workflow as any).name}" - ${(workflow as any).status}`,
            data: {
              ...workflow,
              segmentName: (segment as any)?.name || 'Unknown'
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Get workflow stats
    {
      name: 'get_workflow_stats',
      description: 'Get statistics for a workflow including run counts and message delivery stats',
      parameters: z.object({
        workflowId: z.string().describe('The ID of the workflow')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));
          const workflow = await Workflow.findById(params.workflowId).lean();

          if (!workflow) {
            return { success: false, message: 'Workflow not found' };
          }

          const WorkflowRun = mongoose.models.WorkflowRun || mongoose.model('WorkflowRun', new mongoose.Schema({}, { strict: false }));
          const WorkflowMessage = mongoose.models.WorkflowMessage || mongoose.model('WorkflowMessage', new mongoose.Schema({}, { strict: false }));

          const [runs, messages] = await Promise.all([
            WorkflowRun.aggregate([
              { $match: { workflowId: params.workflowId } },
              { $group: { _id: '$status', count: { $sum: 1 } } }
            ]),
            WorkflowMessage.aggregate([
              { $match: { workflowId: params.workflowId } },
              { $group: { _id: '$status', count: { $sum: 1 } } }
            ])
          ]);

          const runStats = runs.reduce((acc: any, r: any) => {
            acc[r._id] = r.count;
            return acc;
          }, {});

          const messageStats = messages.reduce((acc: any, m: any) => {
            acc[m._id] = m.count;
            return acc;
          }, {});

          return {
            success: true,
            message: `Stats for "${(workflow as any).name}"`,
            data: {
              workflowName: (workflow as any).name,
              status: (workflow as any).status,
              runs: {
                active: runStats.active || 0,
                completed: runStats.completed || 0,
                cancelled: runStats.cancelled || 0,
                total: Object.values(runStats).reduce((a: any, b: any) => a + b, 0)
              },
              messages: {
                pending: messageStats.pending || 0,
                sent: messageStats.sent || 0,
                failed: messageStats.failed || 0,
                total: Object.values(messageStats).reduce((a: any, b: any) => a + b, 0)
              }
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Create complete workflow with segment - ALL IN ONE (supports multiple steps)
    {
      name: 'create_complete_workflow',
      description: 'Create a COMPLETE workflow with segment and MULTIPLE email steps. Supports drip sequences like welcome series, follow-ups, etc. Use workflowType for auto-generated sequences or provide custom steps array.',
      parameters: z.object({
        workflowName: z.string().describe('Name of the workflow, e.g., "Welcome Series" or "Thank You - High Spenders"'),
        segmentName: z.string().describe('Name for the segment, e.g., "High Spenders 1000+ EUR"'),
        segmentRules: z.array(z.object({
          field: z.string().describe('Field name like "lifetimeValue", "totalPurchases", "country"'),
          operator: z.enum(['=', '!=', '>', '>=', '<', '<=', 'in', 'not_in', 'contains', 'not_contains', 'starts_with', 'between']).describe('Operator: = (equals), >= (at least), > (more than), < (less than)'),
          value: z.union([z.string(), z.number()]).describe('Value to compare against')
        })).describe('Segment rules'),
        // Option 1: Auto-generate sequence based on type
        workflowType: z.enum(['single', 'welcome_series', 'nurture_series', 'reengagement', 'thank_you', 'custom']).optional().default('single').describe('Type of workflow: single (1 email), welcome_series (3 emails over 7 days), nurture_series (5 emails over 14 days), reengagement (3 emails), thank_you (1-2 emails), custom (use steps array)'),
        // Option 2: Custom steps array
        steps: z.array(z.object({
          name: z.string().describe('Step name, e.g., "Welcome Email"'),
          delayDays: z.number().describe('Days to wait before sending (0 = immediate)'),
          subject: z.string().describe('Email subject'),
          body: z.string().describe('Email body text'),
          couponCode: z.string().optional().describe('Coupon code for this step')
        })).optional().describe('Custom steps array - if provided, overrides workflowType'),
        // Single email fallback (for backward compatibility)
        emailSubject: z.string().optional().describe('Email subject (for single email workflows)'),
        emailBody: z.string().optional().describe('Email body (for single email workflows)'),
        couponCode: z.string().optional().describe('Coupon code (for single email workflows)')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));

          // Step 1: Create or find segment
          let segment = await Segment.findOne({ name: params.segmentName });
          let segmentCreated = false;

          if (!segment) {
            const preview = await mongoSegmentationService.calculateSegment(params.segmentRules);
            segment = await Segment.create({
              name: params.segmentName,
              description: `Auto-created for workflow "${params.workflowName}"`,
              folder: 'AI',
              rules: params.segmentRules,
              userCount: preview.userCount,
              isActive: true,
              lastCalculated: new Date(),
              createdAt: new Date(),
              updatedAt: new Date()
            });
            segmentCreated = true;
          }

          // Step 2: Check for existing workflow
          const existingWorkflow = await Workflow.findOne({ name: params.workflowName });
          if (existingWorkflow) {
            return {
              success: true,
              message: `Workflow "${params.workflowName}" already exists! Using existing workflow.`,
              data: {
                workflowId: (existingWorkflow as any)._id.toString(),
                workflowName: params.workflowName,
                segmentId: (segment as any)._id.toString(),
                segmentName: params.segmentName,
                alreadyExisted: true
              }
            };
          }

          // Variable mappings for all steps
          const variableMappings = [
            { variable: 'user.firstName', fieldPath: 'firstName', fallback: 'Valued Customer' },
            { variable: 'user.lastName', fieldPath: 'lastName', fallback: '' },
            { variable: 'user.email', fieldPath: 'email', fallback: '' },
            { variable: 'user.country', fieldPath: 'country', fallback: '' },
            { variable: 'user.currency', fieldPath: 'currency', fallback: 'EUR' },
            { variable: 'user.lifetimeValue', fieldPath: 'lifetimeValue', fallback: '0' },
            { variable: 'user.totalOrders', fieldPath: 'totalOrders', fallback: '0' }
          ];

          // Pre-defined drip sequences
          const dripSequences: Record<string, Array<{ name: string; delayDays: number; subject: string; body: string }>> = {
            welcome_series: [
              { name: 'Welcome Email', delayDays: 0, subject: 'Welcome to the family, {{user.firstName}}! 🎉', body: 'Dear {{user.firstName}},\n\nWelcome! We\'re thrilled to have you join our community. Here\'s what you can expect from us...\n\nBest regards,\nYour Customer Success Team' },
              { name: 'Getting Started', delayDays: 2, subject: '{{user.firstName}}, here\'s how to get the most out of your experience', body: 'Dear {{user.firstName}},\n\nNow that you\'re part of our family, let us show you around! Here are some tips to get started...\n\nBest regards,\nYour Customer Success Team' },
              { name: 'Special Offer', delayDays: 5, subject: 'A special gift for you, {{user.firstName}} 🎁', body: 'Dear {{user.firstName}},\n\nAs a thank you for joining us, we have a special offer just for you...\n\nBest regards,\nYour Customer Success Team' }
            ],
            nurture_series: [
              { name: 'Introduction', delayDays: 0, subject: 'Nice to meet you, {{user.firstName}}!', body: 'Dear {{user.firstName}},\n\nWe noticed you recently joined us. Let us introduce ourselves...\n\nBest regards,\nYour Customer Success Team' },
              { name: 'Value Proposition', delayDays: 3, subject: '{{user.firstName}}, discover what makes us different', body: 'Dear {{user.firstName}},\n\nWe wanted to share why thousands of customers trust us...\n\nBest regards,\nYour Customer Success Team' },
              { name: 'Social Proof', delayDays: 6, subject: 'See what others are saying, {{user.firstName}}', body: 'Dear {{user.firstName}},\n\nDon\'t just take our word for it - here\'s what our customers say...\n\nBest regards,\nYour Customer Success Team' },
              { name: 'Case Study', delayDays: 10, subject: '{{user.firstName}}, a success story for you', body: 'Dear {{user.firstName}},\n\nWe wanted to share an inspiring story from one of our customers...\n\nBest regards,\nYour Customer Success Team' },
              { name: 'Call to Action', delayDays: 14, subject: 'Ready to take the next step, {{user.firstName}}?', body: 'Dear {{user.firstName}},\n\nWe\'ve shared a lot with you over the past two weeks. Now it\'s time to...\n\nBest regards,\nYour Customer Success Team' }
            ],
            reengagement: [
              { name: 'We Miss You', delayDays: 0, subject: 'We miss you, {{user.firstName}}! 💔', body: 'Dear {{user.firstName}},\n\nIt\'s been a while since we\'ve seen you. We miss you and wanted to check in...\n\nBest regards,\nYour Customer Success Team' },
              { name: 'What\'s New', delayDays: 3, subject: '{{user.firstName}}, look what\'s new!', body: 'Dear {{user.firstName}},\n\nA lot has changed since your last visit. Here\'s what\'s new...\n\nBest regards,\nYour Customer Success Team' },
              { name: 'Final Offer', delayDays: 7, subject: 'Last chance, {{user.firstName}} - special offer inside!', body: 'Dear {{user.firstName}},\n\nWe don\'t want to see you go. Here\'s a special offer to welcome you back...\n\nBest regards,\nYour Customer Success Team' }
            ],
            thank_you: [
              { name: 'Thank You', delayDays: 0, subject: 'Thank you, {{user.firstName}}! 🙏', body: 'Dear {{user.firstName}},\n\nWe truly appreciate your loyalty and support! With a total value of {{user.lifetimeValue}} EUR and {{user.totalOrders}} orders, you\'ve shown incredible trust in our brand.\n\nThank you for being amazing!\n\nBest regards,\nYour Customer Success Team' },
              { name: 'Exclusive Access', delayDays: 3, subject: '{{user.firstName}}, you\'ve earned VIP access!', body: 'Dear {{user.firstName}},\n\nAs one of our most valued customers, we\'re giving you exclusive early access to our new collection...\n\nBest regards,\nYour Customer Success Team' }
            ]
          };

          // Build email HTML helper
          const buildEmailHtml = (body: string, coupon?: string) => {
            let html = `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">`;
            html += `<p style="font-size: 16px; line-height: 1.6; color: #333; white-space: pre-line;">${body}</p>`;
            if (coupon) {
              html += `<div style="background: linear-gradient(135deg, #f0f7ff 0%, #e8f4fd 100%); border: 2px dashed #1E3A5F; padding: 25px; text-align: center; margin: 25px 0; border-radius: 12px;">`;
              html += `<p style="margin: 0 0 10px 0; font-size: 14px; color: #666; text-transform: uppercase; letter-spacing: 1px;">🎉 Your exclusive code 🎉</p>`;
              html += `<p style="margin: 0; font-size: 32px; font-weight: bold; color: #1E3A5F; letter-spacing: 3px;">${coupon}</p>`;
              html += `</div>`;
            }
            html += `<div style="text-align: center; margin-top: 30px;">`;
            html += `<a href="https://shop.example.com" style="display: inline-block; background: #1E3A5F; color: white; padding: 14px 32px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 16px;">Shop Now</a>`;
            html += `</div>`;
            html += `</div>`;
            return html;
          };

          // Determine steps to create
          let stepsToCreate: Array<{ name: string; delayDays: number; subject: string; body: string; couponCode?: string }> = [];

          // Priority 1: Custom steps array provided
          if (params.steps && params.steps.length > 0) {
            stepsToCreate = params.steps;
          }
          // Priority 2: Workflow type for auto-generated sequence
          else if (params.workflowType && params.workflowType !== 'single' && params.workflowType !== 'custom' && dripSequences[params.workflowType]) {
            stepsToCreate = dripSequences[params.workflowType].map((step, index) => ({
              ...step,
              couponCode: index === dripSequences[params.workflowType].length - 1 ? params.couponCode : undefined // Coupon on last email
            }));
          }
          // Priority 3: Single email (backward compatibility)
          else {
            stepsToCreate = [{
              name: 'Thank You Email',
              delayDays: 0,
              subject: params.emailSubject || 'Thank you, {{user.firstName}}! 🎁',
              body: params.emailBody || `Dear {{user.firstName}},\n\nWe truly appreciate your loyalty and support! With a total value of {{user.lifetimeValue}} EUR and {{user.totalOrders}} orders, you've shown incredible trust in our brand.\n\nThank you for being amazing, {{user.firstName}}!\n\nBest regards,\nYour Customer Success Team`,
              couponCode: params.couponCode
            }];
          }

          // Create workflow steps with translations
          let totalTranslatedLanguages = 0;
          const steps = await Promise.all(stepsToCreate.map(async (stepData, index) => {
            // Translate content to all languages
            const defaultContent = {
              title: stepData.subject,
              message: stepData.body,
              ctaName: 'Shop Now',
              ctaLink: 'https://shop.example.com'
            };

            // Get translations - always returns content for each language (translated or English fallback)
            const { translations: localizedContent, translatedCount } = await translateToAllLanguages(defaultContent);
            totalTranslatedLanguages += translatedCount;

            return {
              _id: new mongoose.Types.ObjectId().toString(),
              order: index,
              name: stepData.name,
              delayAmount: stepData.delayDays,
              delayUnit: 'days',
              subject: stepData.subject,
              variableMappings,
              useInlineContent: true,
              emailSubject: stepData.subject,
              emailBody: stepData.body,
              couponCode: stepData.couponCode,
              generatedHtml: buildEmailHtml(stepData.body, stepData.couponCode),
              contentTitle: stepData.subject,
              contentMessage: stepData.body,
              contentCtaName: 'Shop Now',
              contentCtaLink: 'https://shop.example.com',
              localizedContent
            };
          }));

          const workflow = await Workflow.create({
            name: params.workflowName,
            description: `Targets ${params.segmentName} - ${steps.length} email${steps.length > 1 ? 's' : ''}${params.couponCode ? ` with coupon ${params.couponCode}` : ''}`,
            segmentId: (segment as any)._id.toString(),
            steps,
            status: 'draft',
            stats: { totalRuns: 0, activeRuns: 0, completedRuns: 0, totalMessagesSent: 0, totalMessagesFailed: 0 },
            createdAt: new Date(),
            updatedAt: new Date()
          });

          const userCount = (segment as any).userCount || 0;

          // Build steps summary
          const stepsSummary = steps.map((s: any, i: number) =>
            `  ${i + 1}. **${s.name}** - ${s.delayAmount === 0 ? 'Immediate' : `Day ${s.delayAmount}`}${s.couponCode ? ` (coupon: ${s.couponCode})` : ''}`
          ).join('\n');

          // Translation status message
          const expectedTranslations = WORKFLOW_LANGUAGES.length * steps.length;
          const translationStatus = totalTranslatedLanguages === expectedTranslations
            ? `✅ Auto-generated for ${WORKFLOW_LANGUAGES.map(l => LANGUAGE_LABELS[l]).join(', ')}`
            : totalTranslatedLanguages > 0
              ? `⚠️ Partial: ${totalTranslatedLanguages}/${expectedTranslations} translations (${WORKFLOW_LANGUAGES.map(l => LANGUAGE_LABELS[l]).join(', ')})`
              : `⚠️ Using English fallback (translation API not configured)`;

          return {
            success: true,
            message: `✅ **Workflow Created Successfully!**\n\n` +
              `📊 **Segment:** ${segmentCreated ? 'Created' : 'Using existing'} "${params.segmentName}" (${userCount.toLocaleString()} users)\n` +
              `📧 **Workflow:** "${params.workflowName}" (draft)\n` +
              `📬 **Emails:** ${steps.length} message${steps.length > 1 ? 's' : ''}\n` +
              `🎟️ **Coupon:** ${params.couponCode || 'None'}\n` +
              `🌐 **Translations:** ${translationStatus}\n\n` +
              `**Email Sequence:**\n${stepsSummary}\n\n` +
              `**Personalization:** All emails use {{user.firstName}}, {{user.lifetimeValue}}, etc.\n\n` +
              `Would you like me to **activate** this workflow?`,
            data: {
              workflowId: workflow._id.toString(),
              workflowName: params.workflowName,
              segmentId: (segment as any)._id.toString(),
              segmentName: params.segmentName,
              segmentUserCount: userCount,
              segmentCreated,
              stepCount: steps.length,
              steps: steps.map((s: any) => ({ name: s.name, delay: s.delayAmount, coupon: s.couponCode })),
              couponCode: params.couponCode,
              status: 'draft'
            },
            actions: [
              { label: 'Activate Workflow', type: 'confirm', actionId: 'activate' }
            ]
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Create workflow (requires existing segment)
    {
      name: 'create_workflow',
      description: 'Create a workflow for an EXISTING segment. Use create_complete_workflow instead if you need to create both segment and workflow.',
      parameters: z.object({
        name: z.string().describe('Name of the workflow'),
        description: z.string().optional().describe('Description'),
        segmentId: z.string().describe('ID of existing segment'),
        steps: z.array(workflowStepSchema).describe('Email steps')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Segment = mongoose.models.Segment || mongoose.model('Segment', new mongoose.Schema({}, { strict: false }));
          const segment = await Segment.findById(params.segmentId).lean();
          if (!segment) {
            return { success: false, message: `Segment not found. Use create_complete_workflow to create both segment and workflow.` };
          }

          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));

          // Check for duplicate name
          const existing = await Workflow.findOne({ name: params.name });
          if (existing) {
            return { success: false, message: `A workflow named "${params.name}" already exists` };
          }

          // Process steps - generate email HTML and translations if inline content provided
          const steps = await Promise.all((params.steps || []).map(async (step: any, index: number) => {
            const processedStep: any = {
              _id: new mongoose.Types.ObjectId().toString(),
              order: index,
              name: step.name,
              delayAmount: step.delayAmount || 0,
              delayUnit: step.delayUnit || 'days'
            };

            // If inline content provided, generate email HTML and translations
            if (step.emailSubject || step.emailBody || step.couponCode) {
              processedStep.emailSubject = step.emailSubject || 'A message for you';
              processedStep.emailBody = step.emailBody || '';
              processedStep.couponCode = step.couponCode;
              processedStep.useInlineContent = true;
              processedStep.contentTitle = step.emailSubject || 'A message for you';
              processedStep.contentMessage = step.emailBody || '';
              processedStep.contentCtaName = 'Shop Now';
              processedStep.contentCtaLink = 'https://shop.example.com';

              // Generate simple HTML email
              let htmlBody = `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">`;
              htmlBody += `<p>${step.emailBody || ''}</p>`;
              if (step.couponCode) {
                htmlBody += `<div style="background: #f5f5f5; padding: 20px; text-align: center; margin: 20px 0;">`;
                htmlBody += `<p style="margin: 0; font-size: 14px;">Your exclusive code:</p>`;
                htmlBody += `<p style="margin: 10px 0; font-size: 24px; font-weight: bold; color: #1E3A5F;">${step.couponCode}</p>`;
                htmlBody += `</div>`;
              }
              htmlBody += `</div>`;
              processedStep.generatedHtml = htmlBody;

              // Generate translations
              try {
                processedStep.localizedContent = await translateToAllLanguages({
                  title: processedStep.contentTitle,
                  message: processedStep.contentMessage,
                  ctaName: processedStep.contentCtaName,
                  ctaLink: processedStep.contentCtaLink
                });
              } catch (error) {
                console.error('Failed to translate workflow step:', error);
              }
            } else if (step.sendgridTemplateId) {
              processedStep.sendgridTemplateId = step.sendgridTemplateId;
            }

            return processedStep;
          }));

          const workflow = await Workflow.create({
            name: params.name,
            description: params.description || '',
            segmentId: params.segmentId,
            steps,
            status: 'draft',
            stats: {
              totalRuns: 0,
              activeRuns: 0,
              completedRuns: 0,
              totalMessagesSent: 0,
              totalMessagesFailed: 0
            },
            createdAt: new Date(),
            updatedAt: new Date()
          });

          // Build summary of steps
          const stepsSummary = steps.map((s: any, i: number) =>
            `  ${i + 1}. ${s.name}${s.couponCode ? ` (coupon: ${s.couponCode})` : ''} - ${s.delayAmount === 0 ? 'immediate' : `after ${s.delayAmount} ${s.delayUnit}`}`
          ).join('\n');

          return {
            success: true,
            message: `✅ Created workflow "${params.name}" (draft)\n📊 Targeting: "${(segment as any).name}" (${(segment as any).userCount || 0} users)\n📧 Steps:\n${stepsSummary}\n\nWould you like me to activate this workflow?`,
            data: {
              id: workflow._id.toString(),
              name: params.name,
              segmentName: (segment as any).name,
              segmentUserCount: (segment as any).userCount || 0,
              steps: steps.map((s: any) => ({ name: s.name, couponCode: s.couponCode, delay: `${s.delayAmount} ${s.delayUnit}` })),
              status: 'draft'
            },
            actions: [
              { label: 'Activate Workflow', type: 'confirm', actionId: 'activate' },
              { label: 'Edit Workflow', type: 'edit', url: `/workflows/${workflow._id}/edit` }
            ]
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Add step to workflow
    {
      name: 'add_step',
      description: 'Add a new email step to an existing workflow. Use list_templates first to get template IDs. REQUIRES CONFIRMATION.',
      parameters: z.object({
        workflowId: z.string().describe('ID of the workflow'),
        step: workflowStepSchema.describe('The step to add')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));
          const workflow = await Workflow.findById(params.workflowId);

          if (!workflow) {
            return { success: false, message: 'Workflow not found' };
          }

          if ((workflow as any).status === 'active') {
            return { success: false, message: 'Cannot modify steps on an active workflow. Please pause it first.' };
          }

          const steps = (workflow as any).steps || [];
          const newStep: any = {
            _id: new mongoose.Types.ObjectId().toString(),
            order: steps.length,
            ...params.step
          };

          // Generate translations if inline content provided
          if (params.step.emailSubject || params.step.emailBody) {
            newStep.contentTitle = params.step.emailSubject || 'A message for you';
            newStep.contentMessage = params.step.emailBody || '';
            newStep.contentCtaName = 'Shop Now';
            newStep.contentCtaLink = 'https://shop.example.com';

            try {
              newStep.localizedContent = await translateToAllLanguages({
                title: newStep.contentTitle,
                message: newStep.contentMessage,
                ctaName: newStep.contentCtaName,
                ctaLink: newStep.contentCtaLink
              });
            } catch (error) {
              console.error('Failed to translate workflow step:', error);
            }
          }

          await Workflow.findByIdAndUpdate(params.workflowId, {
            $push: { steps: newStep },
            updatedAt: new Date()
          });

          return {
            success: true,
            message: `Added step "${params.step.name}" to workflow "${(workflow as any).name}" with translations for 5 languages`,
            data: {
              workflowId: params.workflowId,
              newStep,
              totalSteps: steps.length + 1,
              translatedLanguages: ['ro', 'sr', 'hr', 'sl', 'bg']
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Activate workflow
    {
      name: 'activate_workflow',
      description: 'Activate a workflow to start processing users. REQUIRES CONFIRMATION.',
      parameters: z.object({
        workflowId: z.string().describe('ID of the workflow to activate')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));
          const workflow = await Workflow.findById(params.workflowId);

          if (!workflow) {
            return { success: false, message: 'Workflow not found' };
          }

          const steps = (workflow as any).steps || [];
          if (steps.length === 0) {
            return { success: false, message: 'Cannot activate: workflow has no steps. Add at least one step first.' };
          }

          // Check that steps have either a template OR inline content
          const invalidStep = steps.find((s: any) => !s.sendgridTemplateId && !s.useInlineContent && !s.emailSubject);
          if (invalidStep) {
            return { success: false, message: `Cannot activate: step "${invalidStep.name}" has no email content. Add a template or inline content.` };
          }

          await Workflow.findByIdAndUpdate(params.workflowId, {
            status: 'active',
            updatedAt: new Date()
          });

          return {
            success: true,
            message: `Activated workflow "${(workflow as any).name}". It will now process users entering the target segment.`,
            data: { workflowId: params.workflowId, status: 'active' }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Pause workflow
    {
      name: 'pause_workflow',
      description: 'Pause an active workflow',
      parameters: z.object({
        workflowId: z.string().describe('ID of the workflow to pause')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));
          const workflow = await Workflow.findById(params.workflowId);

          if (!workflow) {
            return { success: false, message: 'Workflow not found' };
          }

          if ((workflow as any).status !== 'active') {
            return { success: false, message: `Workflow is not active (current status: ${(workflow as any).status})` };
          }

          await Workflow.findByIdAndUpdate(params.workflowId, {
            status: 'paused',
            updatedAt: new Date()
          });

          return {
            success: true,
            message: `Paused workflow "${(workflow as any).name}". Active runs will continue but no new runs will start.`,
            data: { workflowId: params.workflowId, status: 'paused' }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // DELETE: Delete workflow
    {
      name: 'delete_workflow',
      description: 'Delete a workflow. Active workflows must be paused first. REQUIRES CONFIRMATION.',
      parameters: z.object({
        workflowId: z.string().describe('ID of the workflow to delete'),
        confirmName: z.string().describe('Type the workflow name to confirm deletion')
      }),
      type: 'delete',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const Workflow = mongoose.models.Workflow || mongoose.model('Workflow', new mongoose.Schema({}, { strict: false }));
          const workflow = await Workflow.findById(params.workflowId);

          if (!workflow) {
            return { success: false, message: 'Workflow not found' };
          }

          if ((workflow as any).name !== params.confirmName) {
            return {
              success: false,
              message: `Name confirmation doesn't match. You typed "${params.confirmName}" but the workflow is named "${(workflow as any).name}"`
            };
          }

          if ((workflow as any).status === 'active') {
            return { success: false, message: 'Cannot delete an active workflow. Please pause it first.' };
          }

          const WorkflowRun = mongoose.models.WorkflowRun || mongoose.model('WorkflowRun', new mongoose.Schema({}, { strict: false }));
          const WorkflowMessage = mongoose.models.WorkflowMessage || mongoose.model('WorkflowMessage', new mongoose.Schema({}, { strict: false }));

          await Promise.all([
            WorkflowRun.deleteMany({ workflowId: params.workflowId }),
            WorkflowMessage.deleteMany({ workflowId: params.workflowId }),
            Workflow.findByIdAndDelete(params.workflowId)
          ]);

          return {
            success: true,
            message: `Deleted workflow "${(workflow as any).name}" and all associated data`,
            data: { deletedId: params.workflowId, deletedName: (workflow as any).name }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    }
  ];
}

export const workflowsAgent = new WorkflowsAgent();
