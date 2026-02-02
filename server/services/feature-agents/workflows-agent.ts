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
  createSegmentSkill,
  previewSegmentRulesSkill,
  getSegmentFieldsSkill,
  searchSegmentsByIntentSkill,
  getAgentSettingsSkill,
  setAgentDatabaseModeSkill
} from './shared-skills';
import { mongoSegmentationService } from '../mongo-segmentation-service';
import mongoose from 'mongoose';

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

### Example Request:
"Create a workflow for customers who spent 1000 EUR with coupon THANKYOU20"

### Your ONE Tool Call:
\`\`\`json
{
  "workflowName": "Thank You - High Spenders",
  "segmentName": "High Spenders 1000+ EUR",
  "segmentRules": [{"field": "lifetimeValue", "operator": ">=", "value": 1000}],
  "emailSubject": "Thank you for being a valued customer! 🎁",
  "emailBody": "We truly appreciate your loyalty and support. As a special thank you for being one of our most valued customers, here's an exclusive gift just for you.",
  "couponCode": "THANKYOU20"
}
\`\`\`

## 📊 Be Data-Driven & Smart

- Generate descriptive names from criteria
- Write engaging, warm email content
- Use smart defaults when details aren't specified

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
1. **create_complete_workflow** ← PRIMARY TOOL for workflow requests
2. **list_segments** - Browse existing segments
3. **list_workflows** - Browse existing workflows
4. **activate_workflow** - Start a workflow
5. **pause_workflow** - Pause a workflow

## ⛔ DO NOT
- Call create_segment then create_workflow separately (use create_complete_workflow)
- Ask clarifying questions - use smart defaults
- Require SendGrid templates - inline content works great
- Stop before completing the full workflow creation
`;

  protected skills: AgentSkill[] = [
    // Settings skills - check/change database mode
    getAgentSettingsSkill,
    setAgentDatabaseModeSkill,

    // Smart search - use this first when user describes target users
    searchSegmentsByIntentSkill,

    // Shared skills for cross-agent data access
    listSegmentsSkill,
    listTemplatesSkill,
    listWorkflowsSkill,

    // Segment creation skills - allows workflows agent to create segments when needed
    getSegmentFieldsSkill,
    previewSegmentRulesSkill,
    createSegmentSkill,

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

    // WRITE: Create complete workflow with segment - ALL IN ONE
    {
      name: 'create_complete_workflow',
      description: 'Create a COMPLETE workflow including the segment - does everything in one call. Use this for requests like "workflow for customers who spent X with coupon Y".',
      parameters: z.object({
        workflowName: z.string().describe('Name of the workflow, e.g., "Thank You - High Spenders"'),
        segmentName: z.string().describe('Name for the segment, e.g., "High Spenders 1000+ EUR"'),
        segmentRules: z.array(z.object({
          field: z.string().describe('Field name like "lifetimeValue", "totalPurchases", "country"'),
          operator: z.enum(['=', '!=', '>', '>=', '<', '<=', 'in', 'not_in', 'contains', 'not_contains', 'starts_with', 'between']).describe('Operator: = (equals), >= (at least), > (more than), < (less than)'),
          value: z.union([z.string(), z.number()]).describe('Value to compare against')
        })).describe('Segment rules'),
        emailSubject: z.string().describe('Email subject line'),
        emailBody: z.string().describe('Email body text'),
        couponCode: z.string().optional().describe('Coupon code to include')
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

          // Step 3: Generate FULL translations with PERSONALIZATION VARIABLES
          // Variables: {{user.firstName}}, {{user.lastName}}, {{email}}, {{user.lifetimeValue}}, {{user.totalOrders}}
          const translations: Record<string, { title: string; message: string; ctaName: string; ctaLink: string }> = {
            ro: {
              title: params.emailSubject.includes('Thank') ? 'Vă mulțumim, {{user.firstName}}! Sunteți un client valoros!' : params.emailSubject,
              message: params.couponCode
                ? `Dragă {{user.firstName}},\n\nApreciem cu adevărat loialitatea și sprijinul dumneavoastră! Cu o valoare totală de {{user.lifetimeValue}} EUR și {{user.totalOrders}} comenzi, ați demonstrat o încredere incredibilă în brandul nostru.\n\nCa un mulțumire specială pentru că sunteți o parte atât de importantă a comunității noastre, suntem încântați să vă oferim un cadou exclusiv:\n\n🎉 **Folosiți codul de cupon: ${params.couponCode}** 🎉\n\nAceastă ofertă specială este modul nostru de a vă mulțumi pentru sprijinul și loialitatea dumneavoastră continuă.\n\nVă mulțumim că sunteți extraordinar(ă), {{user.firstName}}!\n\nCu cele mai bune urări,\nEchipa de Succes Clienți`
                : `Dragă {{user.firstName}},\n\nApreciem cu adevărat loialitatea și sprijinul dumneavoastră! Cu o valoare totală de {{user.lifetimeValue}} EUR, ați demonstrat o încredere incredibilă în brandul nostru.\n\nSuntem onorați să avem clienți ca dumneavoastră care cred în ceea ce facem.\n\nVă mulțumim că sunteți extraordinar(ă), {{user.firstName}}!\n\nCu cele mai bune urări,\nEchipa de Succes Clienți`,
              ctaName: 'Cumpărați Acum',
              ctaLink: 'https://shop.example.com/ro'
            },
            sr: {
              title: params.emailSubject.includes('Thank') ? 'Hvala vam, {{user.firstName}}! Vi ste naš dragoceni kupac!' : params.emailSubject,
              message: params.couponCode
                ? `Dragi/Draga {{user.firstName}},\n\nIskreno cenimo vašu lojalnost i podršku! Sa ukupnom vrednošću od {{user.lifetimeValue}} EUR i {{user.totalOrders}} porudžbina, pokazali ste neverovatno poverenje u naš brend.\n\nKao posebnu zahvalnost što ste tako važan deo naše zajednice, uzbuđeni smo da vam ponudimo ekskluzivni poklon:\n\n🎉 **Koristite kupon kod: ${params.couponCode}** 🎉\n\nOva posebna ponuda je naš način da vam zahvalimo na kontinuiranoj podršci i lojalnosti.\n\nHvala vam što ste neverovatni, {{user.firstName}}!\n\nSrdačan pozdrav,\nTim za Uspeh Kupaca`
                : `Dragi/Draga {{user.firstName}},\n\nIskreno cenimo vašu lojalnost i podršku! Sa ukupnom vrednošću od {{user.lifetimeValue}} EUR, pokazali ste neverovatno poverenje u naš brend.\n\nPočastvovani smo što imamo kupce poput vas.\n\nHvala vam, {{user.firstName}}!\n\nSrdačan pozdrav,\nTim za Uspeh Kupaca`,
              ctaName: 'Kupite Sada',
              ctaLink: 'https://shop.example.com/sr'
            },
            hr: {
              title: params.emailSubject.includes('Thank') ? 'Hvala vam, {{user.firstName}}! Vi ste naš vrijedni kupac!' : params.emailSubject,
              message: params.couponCode
                ? `Dragi/Draga {{user.firstName}},\n\nIskreno cijenimo vašu lojalnost i podršku! S ukupnom vrijednošću od {{user.lifetimeValue}} EUR i {{user.totalOrders}} narudžbi, pokazali ste nevjerojatno povjerenje u naš brend.\n\nKao posebnu zahvalu što ste tako važan dio naše zajednice, uzbuđeni smo ponuditi vam ekskluzivni poklon:\n\n🎉 **Koristite kupon kod: ${params.couponCode}** 🎉\n\nOva posebna ponuda je naš način da vam zahvalimo na kontinuiranoj podršci i lojalnosti.\n\nHvala vam što ste nevjerojatni, {{user.firstName}}!\n\nSrdačan pozdrav,\nTim za Uspjeh Kupaca`
                : `Dragi/Draga {{user.firstName}},\n\nIskreno cijenimo vašu lojalnost i podršku! S ukupnom vrijednošću od {{user.lifetimeValue}} EUR, pokazali ste nevjerojatno povjerenje u naš brend.\n\nPočašćeni smo što imamo kupce poput vas.\n\nHvala vam, {{user.firstName}}!\n\nSrdačan pozdrav,\nTim za Uspjeh Kupaca`,
              ctaName: 'Kupite Sada',
              ctaLink: 'https://shop.example.com/hr'
            },
            sl: {
              title: params.emailSubject.includes('Thank') ? 'Hvala, {{user.firstName}}! Ste naša cenjena stranka!' : params.emailSubject,
              message: params.couponCode
                ? `Spoštovani/Spoštovana {{user.firstName}},\n\nResnično cenimo vašo zvestobo in podporo! S skupno vrednostjo {{user.lifetimeValue}} EUR in {{user.totalOrders}} naročili ste pokazali neverjetno zaupanje v našo blagovno znamko.\n\nKot posebno zahvalo, ker ste tako pomemben del naše skupnosti, vam z veseljem ponujamo ekskluzivno darilo:\n\n🎉 **Uporabite kodo kupona: ${params.couponCode}** 🎉\n\nTa posebna ponudba je naš način, da se vam zahvalimo za nadaljnjo podporo in zvestobo.\n\nHvala, da ste neverjetni, {{user.firstName}}!\n\nLepo pozdravljeni,\nEkipa za Uspeh Strank`
                : `Spoštovani/Spoštovana {{user.firstName}},\n\nResnično cenimo vašo zvestobo in podporo! S skupno vrednostjo {{user.lifetimeValue}} EUR ste pokazali neverjetno zaupanje v našo blagovno znamko.\n\nPočaščeni smo, da imamo stranke, kot ste vi.\n\nHvala, {{user.firstName}}!\n\nLepo pozdravljeni,\nEkipa za Uspeh Strank`,
              ctaName: 'Nakupujte Zdaj',
              ctaLink: 'https://shop.example.com/sl'
            },
            bg: {
              title: params.emailSubject.includes('Thank') ? 'Благодарим ви, {{user.firstName}}! Вие сте наш ценен клиент!' : params.emailSubject,
              message: params.couponCode
                ? `Скъпи/Скъпа {{user.firstName}},\n\nИскрено ценим вашата лоялност и подкрепа! С обща стойност от {{user.lifetimeValue}} EUR и {{user.totalOrders}} поръчки, вие показахте невероятно доверие в нашата марка.\n\nКато специална благодарност, че сте толкова важна част от нашата общност, с вълнение ви предлагаме ексклузивен подарък:\n\n🎉 **Използвайте код за отстъпка: ${params.couponCode}** 🎉\n\nТази специална оферта е нашият начин да ви благодарим за продължителната подкрепа и лоялност.\n\nБлагодарим ви, че сте невероятни, {{user.firstName}}!\n\nС най-добри пожелания,\nЕкипът за Успех на Клиентите`
                : `Скъпи/Скъпа {{user.firstName}},\n\nИскрено ценим вашата лоялност и подкрепа! С обща стойност от {{user.lifetimeValue}} EUR, вие показахте невероятно доверие в нашата марка.\n\nЗа нас е чест да имаме клиенти като вас.\n\nБлагодарим ви, {{user.firstName}}!\n\nС най-добри пожелания,\nЕкипът за Успех на Клиентите`,
              ctaName: 'Пазарувайте Сега',
              ctaLink: 'https://shop.example.com/bg'
            }
          };

          // Build email HTML with personalization variables and coupon styling
          const buildEmailHtml = (coupon?: string) => {
            let html = `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">`;
            html += `<h2 style="color: #1E3A5F; margin-bottom: 20px;">Dear {{user.firstName}},</h2>`;
            html += `<p style="font-size: 16px; line-height: 1.6; color: #333;">We truly appreciate your loyalty and support! With a total value of <strong>{{user.lifetimeValue}} EUR</strong> and <strong>{{user.totalOrders}} orders</strong>, you've shown incredible trust in our brand.</p>`;
            if (coupon) {
              html += `<p style="font-size: 16px; line-height: 1.6; color: #333;">As a special thank you for being such an important part of our community, we're excited to offer you an exclusive gift:</p>`;
              html += `<div style="background: linear-gradient(135deg, #f0f7ff 0%, #e8f4fd 100%); border: 2px dashed #1E3A5F; padding: 25px; text-align: center; margin: 25px 0; border-radius: 12px;">`;
              html += `<p style="margin: 0 0 10px 0; font-size: 14px; color: #666; text-transform: uppercase; letter-spacing: 1px;">🎉 Your exclusive code 🎉</p>`;
              html += `<p style="margin: 0; font-size: 32px; font-weight: bold; color: #1E3A5F; letter-spacing: 3px;">${coupon}</p>`;
              html += `</div>`;
            }
            html += `<p style="font-size: 16px; line-height: 1.6; color: #333;">Thank you for being amazing, {{user.firstName}}!</p>`;
            html += `<p style="font-size: 16px; line-height: 1.6; color: #333;">Best regards,<br><strong>Your Customer Success Team</strong></p>`;
            html += `<div style="text-align: center; margin-top: 30px;">`;
            html += `<a href="https://shop.example.com" style="display: inline-block; background: #1E3A5F; color: white; padding: 14px 32px; text-decoration: none; border-radius: 6px; font-weight: bold; font-size: 16px;">Shop Now</a>`;
            html += `</div>`;
            html += `</div>`;
            return html;
          };

          // Variable mappings - map template variables to user profile fields
          // Format: {{user.fieldName}} for user data, {{cart.fieldName}} for cart data
          const variableMappings = [
            { variable: 'user.firstName', fieldPath: 'firstName', fallback: 'Valued Customer' },
            { variable: 'user.lastName', fieldPath: 'lastName', fallback: '' },
            { variable: 'user.email', fieldPath: 'email', fallback: '' },
            { variable: 'user.country', fieldPath: 'country', fallback: '' },
            { variable: 'user.currency', fieldPath: 'currency', fallback: 'EUR' },
            { variable: 'user.lifetimeValue', fieldPath: 'lifetimeValue', fallback: '0' },
            { variable: 'user.totalOrders', fieldPath: 'totalOrders', fallback: '0' }
          ];

          // Default English content with variables
          const defaultContentWithVariables = params.couponCode
            ? `Dear {{user.firstName}},\n\nWe truly appreciate your loyalty and support! With a total value of {{user.lifetimeValue}} EUR and {{user.totalOrders}} orders, you've shown incredible trust in our brand.\n\nAs a special thank you for being such an important part of our community, we're excited to offer you an exclusive gift:\n\n🎉 **Use coupon code: ${params.couponCode}** 🎉\n\nThis special offer is our way of saying thank you for your continued support and loyalty.\n\nThank you for being amazing, {{user.firstName}}!\n\nBest regards,\nYour Customer Success Team`
            : `Dear {{user.firstName}},\n\nWe truly appreciate your loyalty and support! With a total value of {{user.lifetimeValue}} EUR, you've shown incredible trust in our brand.\n\nWe're honored to have customers like you who believe in what we do.\n\nThank you for being amazing, {{user.firstName}}!\n\nBest regards,\nYour Customer Success Team`;

          // Create step with full content, variables, and translations
          const steps = [{
            _id: new mongoose.Types.ObjectId().toString(),
            order: 0,
            name: 'Thank You Email',
            delayAmount: 0,
            delayUnit: 'days',
            subject: params.emailSubject.includes('{{') ? params.emailSubject : `Thank you, {{user.firstName}}! ${params.emailSubject}`,
            // Variable mappings for personalization
            variableMappings,
            // Inline content
            useInlineContent: true,
            emailSubject: params.emailSubject.includes('{{') ? params.emailSubject : `Thank you, {{user.firstName}}! 🎁`,
            emailBody: defaultContentWithVariables,
            couponCode: params.couponCode,
            generatedHtml: buildEmailHtml(params.couponCode),
            // Default content (English fallback) with variables
            contentTitle: params.emailSubject.includes('{{') ? params.emailSubject : `Thank you, {{user.firstName}}!`,
            contentMessage: defaultContentWithVariables,
            contentCtaName: 'Shop Now',
            contentCtaLink: 'https://shop.example.com',
            // Localized content for all languages (also with variables)
            localizedContent: translations
          }];

          const workflow = await Workflow.create({
            name: params.workflowName,
            description: `Targets ${params.segmentName}${params.couponCode ? ` with coupon ${params.couponCode}` : ''}`,
            segmentId: (segment as any)._id.toString(),
            steps,
            status: 'draft',
            stats: { totalRuns: 0, activeRuns: 0, completedRuns: 0, totalMessagesSent: 0, totalMessagesFailed: 0 },
            createdAt: new Date(),
            updatedAt: new Date()
          });

          const userCount = (segment as any).userCount || 0;

          return {
            success: true,
            message: `✅ **Workflow Created Successfully!**\n\n` +
              `📊 **Segment:** ${segmentCreated ? 'Created' : 'Using existing'} "${params.segmentName}" (${userCount.toLocaleString()} users)\n` +
              `📧 **Workflow:** "${params.workflowName}" (draft)\n` +
              `🎟️ **Coupon:** ${params.couponCode || 'None'}\n` +
              `🌍 **Languages:** EN, RO, SR, HR, SL, BG (auto-translated)\n\n` +
              `**Personalization Variables:**\n` +
              `- \`{{user.firstName}}\` - Customer's first name\n` +
              `- \`{{user.lifetimeValue}}\` - Total spend in EUR\n` +
              `- \`{{user.totalOrders}}\` - Number of orders\n` +
              `- \`{{user.country}}\` - Country code (RO, SR, HR, SL, BG)\n\n` +
              `**Email Preview:**\n` +
              `> Dear {{user.firstName}},\n` +
              `> With {{user.lifetimeValue}} EUR and {{user.totalOrders}} orders...\n` +
              `> ${params.couponCode ? `Use coupon: **${params.couponCode}**` : ''}\n\n` +
              `The workflow will send **personalized, localized** emails based on user data and country.\n` +
              `Would you like me to **activate** it?`,
            data: {
              workflowId: workflow._id.toString(),
              workflowName: params.workflowName,
              segmentId: (segment as any)._id.toString(),
              segmentName: params.segmentName,
              segmentUserCount: userCount,
              segmentCreated,
              couponCode: params.couponCode,
              languages: ['en', 'ro', 'sr', 'hr', 'sl', 'bg'],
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

          // Process steps - generate email HTML if inline content provided
          const steps = (params.steps || []).map((step: any, index: number) => {
            const processedStep: any = {
              _id: new mongoose.Types.ObjectId().toString(),
              order: index,
              name: step.name,
              delayAmount: step.delayAmount || 0,
              delayUnit: step.delayUnit || 'days'
            };

            // If inline content provided, generate email HTML
            if (step.emailSubject || step.emailBody || step.couponCode) {
              processedStep.emailSubject = step.emailSubject || 'A message for you';
              processedStep.emailBody = step.emailBody || '';
              processedStep.couponCode = step.couponCode;
              processedStep.useInlineContent = true;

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
            } else if (step.sendgridTemplateId) {
              processedStep.sendgridTemplateId = step.sendgridTemplateId;
            }

            return processedStep;
          });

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
          const newStep = {
            _id: new mongoose.Types.ObjectId().toString(),
            order: steps.length,
            ...params.step
          };

          await Workflow.findByIdAndUpdate(params.workflowId, {
            $push: { steps: newStep },
            updatedAt: new Date()
          });

          return {
            success: true,
            message: `Added step "${params.step.name}" to workflow "${(workflow as any).name}"`,
            data: {
              workflowId: params.workflowId,
              newStep,
              totalSteps: steps.length + 1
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
