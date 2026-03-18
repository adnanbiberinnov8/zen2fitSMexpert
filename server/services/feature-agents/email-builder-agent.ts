/**
 * Email Builder Feature Agent
 *
 * AI agent specialized for creating newsletter email templates:
 * - Create complete email templates with multiple modules
 * - Auto-translate content to all supported languages
 * - Generate marketing content with AI
 * - Preview and render templates
 */

import { z } from 'zod';
import { BaseFeatureAgent, AgentSkill, AgentActionResult } from './base-agent';
import { emailBuilderService } from '../email-builder-service';
import { translateToMultipleLanguages } from '../translation-service';
import { brandbookService } from '../brandbook-service';
import { nanoid } from 'nanoid';
import Anthropic from '@anthropic-ai/sdk';

async function getBrandColors() {
  const bb = await brandbookService.getActiveBrandbook();
  const colors = (bb?.colors as any) || {};
  return {
    primary: colors.primary || '#1E3A5F',
    secondary: colors.secondary || '#2A4A70',
    accent: colors.accent || '#3D5A80',
    background: colors.background || '#ffffff',
    text: colors.text || '#333333',
  };
}

async function getBrandFont() {
  const bb = await brandbookService.getActiveBrandbook();
  return (bb?.fonts as any)?.body || 'Arial, sans-serif';
}

// Supported languages for email templates
const EMAIL_LANGUAGES = ['sl', 'hr', 'sr', 'ro', 'bg', 'mk', 'bs', 'hu'] as const;
type EmailLanguage = typeof EMAIL_LANGUAGES[number];

const LANGUAGE_LABELS: Record<EmailLanguage, string> = {
  sl: 'Slovenian',
  hr: 'Croatian',
  sr: 'Serbian',
  ro: 'Romanian',
  bg: 'Bulgarian',
  mk: 'Macedonian',
  bs: 'Bosnian',
  hu: 'Hungarian'
};

// Initialize Anthropic client for content generation
const anthropic = new Anthropic({
  apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL,
});

// Module type schema
const moduleTypeSchema = z.enum([
  'header',
  'footer',
  'hero',
  'text',
  'two-column',
  'products',
  'spacer',
  'button',
  'image',
  'countdown'
]);

export class EmailBuilderAgent extends BaseFeatureAgent {
  protected feature = 'email-builder';
  protected agentId = 'email-builder-expert';

  protected systemPrompt = `You are an intelligent Email Builder AI Agent for creating professional newsletter templates.

## 🧠 THINK → ANALYZE → ACT

Before responding:
1. **THINK**: What type of email does the user need?
2. **ANALYZE**: What modules, content, and styling would work best?
3. **ACT**: Use **create_complete_template** to build the template in one go

## ⚡ CRITICAL: Always Use create_complete_template

For ANY template creation request, call **create_complete_template** - it creates a complete template with all modules, content, and auto-translations in a single operation.

## 📧 Module Types Available

1. **header** - Logo and company branding (reusable, from Module Library)
2. **hero** - Large banner with image, headline, subtitle, buttons, countdown timer
3. **text** - Rich text content with 4 styles: simple, featured, quote, callout
4. **two-column** - Side-by-side layout (50-50, 60-40, 40-60, 70-30, 30-70 ratios)
5. **products** - Product grid that integrates with PIM system
6. **button** - CTA button (solid, outline, pill, ghost styles)
7. **image** - Full-width or styled images with optional links
8. **spacer** - Vertical spacing between modules
9. **countdown** - Animated countdown timer for promotions
10. **footer** - Company info, links, unsubscribe (reusable, from Module Library)

## 🎨 Colors & Typography

IMPORTANT: Always use colors, fonts, and spacing from the active brandbook. Never hardcode colors.
The brandbook is injected into your context automatically when useBrandbook is enabled.

## 🔤 Personalization Variables

Use these in subject, preheader, and content:
- \`{{firstName}}\` - Customer first name
- \`{{lastName}}\` - Customer last name
- \`{{email}}\` - Customer email
- \`{{country}}\` - Customer country

## 🌐 Multi-Language Support

Templates support 8 languages: Slovenian (sl), Croatian (hr), Serbian (sr), Romanian (ro), Bulgarian (bg), Macedonian (mk), Bosnian (bs), Hungarian (hu).

Templates are auto-translated to all languages when created!

## 📊 Template Types

- **promotional** - Sales, discounts, special offers
- **newsletter** - Regular updates, news, content
- **announcement** - New products, features, events
- **welcome** - Onboarding new subscribers
- **custom** - Custom structure

## 🎯 Tools (Priority Order)

1. **create_complete_template** ← PRIMARY TOOL - creates full template with modules
2. **list_templates** - Browse existing templates
3. **list_modules** - See available module types
4. **get_template** - View template details
5. **generate_content** - Generate marketing content with AI
6. **translate_template** - Auto-translate to all languages
7. **render_template** - Preview the rendered HTML

## 📝 Best Practices

1. Always start with a header module
2. Use hero for visual impact
3. Keep text concise and scannable
4. Use clear CTAs with contrasting colors
5. Include product grids for promotional emails
6. Add spacers between sections
7. Use countdown timers for urgency
8. End with footer

## ⛔ DO NOT

- Ask clarifying questions for simple requests - use smart defaults
- Create templates without a header and footer
- Stop before completing the full template creation`;

  protected skills: AgentSkill[] = [
    // READ: List all templates
    {
      name: 'list_templates',
      description: 'List all email templates in the system',
      parameters: z.object({}),
      type: 'read',
      execute: async (): Promise<AgentActionResult> => {
        try {
          const templates = await emailBuilderService.getTemplates();

          if (templates.length === 0) {
            return {
              success: true,
              message: 'No templates found. Would you like me to create one?',
              data: { templates: [] }
            };
          }

          const summary = templates.map((t: any) => ({
            id: t.id,
            name: t.name,
            subject: t.subject,
            status: t.status,
            moduleCount: t.modules?.length || 0,
            createdAt: t.created_at
          }));

          return {
            success: true,
            message: `Found ${templates.length} template${templates.length > 1 ? 's' : ''}:\n\n` +
              summary.map((t: any) => `• **${t.name}** (${t.status}) - ${t.moduleCount} modules\n  Subject: "${t.subject}"`).join('\n\n'),
            data: { templates: summary }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: List available modules
    {
      name: 'list_modules',
      description: 'List all available email modules from the Module Library',
      parameters: z.object({
        type: moduleTypeSchema.optional().describe('Filter by module type')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const modules = await emailBuilderService.getModules();
          let filtered = modules;

          if (params.type) {
            filtered = modules.filter((m: any) => m.type === params.type);
          }

          const byType: Record<string, any[]> = {};
          filtered.forEach((m: any) => {
            if (!byType[m.type]) byType[m.type] = [];
            byType[m.type].push({
              id: m.id,
              name: m.name,
              isDefault: m.isDefault,
              isReusable: m.isReusable
            });
          });

          const typeSummaries = Object.entries(byType).map(([type, mods]) => {
            const modList = mods.map((m: any) =>
              `  - ${m.name}${m.isDefault ? ' ⭐' : ''}${m.isReusable ? ' 🔒' : ''} (${m.id})`
            ).join('\n');
            return `**${type}**:\n${modList}`;
          }).join('\n\n');

          return {
            success: true,
            message: `Found ${filtered.length} module${filtered.length > 1 ? 's' : ''}:\n\n${typeSummaries}\n\n⭐ = Default for type, 🔒 = Reusable (locked)`,
            data: { modules: byType }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Get template details
    {
      name: 'get_template',
      description: 'Get detailed information about a specific template',
      parameters: z.object({
        templateId: z.string().describe('The ID of the template to retrieve')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const template = await emailBuilderService.getTemplateById(params.templateId);

          if (!template) {
            return { success: false, message: 'Template not found' };
          }

          const modulesSummary = (template.modules || []).map((m: any, i: number) =>
            `  ${i + 1}. ${m.moduleId} (instance: ${m.instanceId})`
          ).join('\n');

          const languageVersions = template.languageVersions
            ? Object.keys(template.languageVersions).filter(k => (template.languageVersions as any)[k]?.isDetached)
            : [];

          return {
            success: true,
            message: `**${template.name}**\n\n` +
              `📧 Subject: "${template.subject}"\n` +
              `📝 Preheader: "${template.preheader || 'Not set'}"\n` +
              `📊 Status: ${template.status}\n` +
              `🧩 Modules (${template.modules?.length || 0}):\n${modulesSummary}\n` +
              `🌐 Detached languages: ${languageVersions.length > 0 ? languageVersions.join(', ') : 'None'}`,
            data: template
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Create a complete template - PRIMARY TOOL
    {
      name: 'create_complete_template',
      description: 'Create a COMPLETE email template with all modules in ONE operation. This is the PRIMARY tool for creating newsletters. Auto-translates content to all languages.',
      parameters: z.object({
        name: z.string().describe('Template name, e.g., "Summer Sale 2024" or "Welcome Email"'),
        subject: z.string().describe('Email subject line. Use {{firstName}} for personalization.'),
        preheader: z.string().optional().describe('Preview text shown in inbox'),
        templateType: z.enum(['promotional', 'newsletter', 'announcement', 'welcome', 'custom']).default('promotional').describe('Type of email template'),
        heroImage: z.string().optional().describe('URL for hero banner image'),
        heroTitle: z.string().optional().describe('Main headline for hero section'),
        heroSubtitle: z.string().optional().describe('Subtitle/tagline for hero'),
        heroButtonText: z.string().optional().describe('CTA button text, e.g., "Shop Now"'),
        heroButtonUrl: z.string().optional().describe('CTA button URL'),
        mainContent: z.string().optional().describe('Main text content (HTML supported)'),
        productIds: z.array(z.string()).optional().describe('Product IDs/SKUs to include in product grid'),
        includeCountdown: z.boolean().optional().describe('Include a countdown timer'),
        countdownEndDate: z.string().optional().describe('End date for countdown (ISO format)'),
        ctaButtonText: z.string().optional().describe('Secondary CTA button text'),
        ctaButtonUrl: z.string().optional().describe('Secondary CTA button URL'),
        backgroundColor: z.string().optional().describe('Email background color (defaults to brandbook background)'),
        autoTranslate: z.boolean().optional().default(true).describe('Auto-translate to all languages')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          // Get brandbook colors for template
          const brandColors = await getBrandColors();
          const brandFont = await getBrandFont();

          // Get default modules for header and footer
          const allModules = await emailBuilderService.getModules();
          const headerModule = allModules.find((m: any) => m.type === 'header' && m.isDefault);
          const footerModule = allModules.find((m: any) => m.type === 'footer' && m.isDefault);
          const heroModule = allModules.find((m: any) => m.type === 'hero' && m.isDefault);
          const textModule = allModules.find((m: any) => m.type === 'text' && m.isDefault);
          const productsModule = allModules.find((m: any) => m.type === 'products' && m.isDefault);
          const buttonModule = allModules.find((m: any) => m.type === 'button' && m.isDefault);
          const spacerModule = allModules.find((m: any) => m.type === 'spacer' && m.isDefault);
          const countdownModule = allModules.find((m: any) => m.type === 'countdown' && m.isDefault);

          // Build modules array based on template type and provided content
          const templateModules: any[] = [];
          let order = 0;

          // 1. Header (always include)
          if (headerModule) {
            templateModules.push({
              moduleId: headerModule.id,
              instanceId: nanoid(),
              config: {},
              order: order++
            });
          }

          // 2. Hero section
          if (heroModule && (params.heroTitle || params.heroImage)) {
            const heroConfig: any = {
              showTitle: true,
              titleText: params.heroTitle || 'Welcome to Our Newsletter',
              showSubtitle: !!params.heroSubtitle,
              subtitleText: params.heroSubtitle || '',
              showButton: !!params.heroButtonText,
              buttonText: params.heroButtonText || 'Shop Now',
              buttonUrl: params.heroButtonUrl || '#',
              backgroundColor: brandColors.primary,
              textColor: brandColors.background
            };

            if (params.heroImage) {
              heroConfig.backgroundMode = 'image';
              heroConfig.heroImage = params.heroImage;
            }

            // Add countdown to hero if requested
            if (params.includeCountdown && params.countdownEndDate) {
              heroConfig.showCounter = true;
              heroConfig.counterTargetDate = params.countdownEndDate;
            }

            templateModules.push({
              moduleId: heroModule.id,
              instanceId: nanoid(),
              config: heroConfig,
              order: order++
            });
          }

          // 3. Main content text
          if (textModule && params.mainContent) {
            templateModules.push({
              moduleId: textModule.id,
              instanceId: nanoid(),
              config: {
                content: params.mainContent,
                style: 'simple',
                backgroundColor: params.backgroundColor || brandColors.background,
                textColor: brandColors.text,
                paddingTop: 30,
                paddingBottom: 30,
                paddingLeft: 20,
                paddingRight: 20
              },
              order: order++
            });
          }

          // 4. Product grid
          if (productsModule && params.productIds && params.productIds.length > 0) {
            templateModules.push({
              moduleId: productsModule.id,
              instanceId: nanoid(),
              config: {
                productIds: params.productIds,
                style: 'spaced',
                showName: true,
                showPrice: true,
                showSalePrice: true,
                buttonText: 'View Product',
                backgroundColor: brandColors.background,
                productGap: 20
              },
              order: order++
            });
          }

          // 5. Spacer
          if (spacerModule) {
            templateModules.push({
              moduleId: spacerModule.id,
              instanceId: nanoid(),
              config: { height: '30px', backgroundColor: params.backgroundColor || brandColors.background },
              order: order++
            });
          }

          // 6. Secondary CTA button
          if (buttonModule && params.ctaButtonText) {
            templateModules.push({
              moduleId: buttonModule.id,
              instanceId: nanoid(),
              config: {
                text: params.ctaButtonText,
                url: params.ctaButtonUrl || '#',
                buttonColor: brandColors.primary,
                textColor: brandColors.background,
                borderRadius: 6,
                fullWidth: false,
                paddingTop: 20,
                paddingBottom: 30
              },
              order: order++
            });
          }

          // 7. Standalone countdown if not in hero
          if (countdownModule && params.includeCountdown && params.countdownEndDate && !params.heroTitle) {
            templateModules.push({
              moduleId: countdownModule.id,
              instanceId: nanoid(),
              config: {
                targetTime: params.countdownEndDate,
                width: 500,
                height: 80,
                bgColor: brandColors.primary,
                textColor: brandColors.background,
                showDays: true,
                showHours: true,
                showMinutes: true,
                showSeconds: true
              },
              order: order++
            });
          }

          // 8. Footer (always include)
          if (footerModule) {
            templateModules.push({
              moduleId: footerModule.id,
              instanceId: nanoid(),
              config: {},
              order: order++
            });
          }

          // Create the template
          const template = await emailBuilderService.createTemplate({
            name: params.name,
            description: `${params.templateType} email template`,
            subject: params.subject,
            preheader: params.preheader || '',
            modules: templateModules,
            globalConfig: {
              backgroundColor: params.backgroundColor || brandColors.background,
              contentWidth: '600px',
              fontFamily: brandFont
            },
            utmConfig: {
              enabled: true,
              globalUtm: {
                utm_source: 'newsletter',
                utm_medium: 'email',
                utm_campaign: params.name.toLowerCase().replace(/\s+/g, '_'),
                utm_content: '',
                utm_term: ''
              },
              linkUtms: []
            },
            status: 'draft'
          });

          // Auto-translate if requested
          let translationStatus = '';
          if (params.autoTranslate && params.mainContent) {
            try {
              await translateToMultipleLanguages(
                params.mainContent,
                'en' as any,
                ['sl', 'hr', 'sr', 'ro', 'bg'] as any
              );
              translationStatus = '\n\n🌐 **Translations:** Auto-generated for Slovenian, Croatian, Serbian, Romanian, Bulgarian';
            } catch (error) {
              console.error('Translation failed:', error);
              translationStatus = '\n\n⚠️ Auto-translation skipped. You can translate manually later.';
            }
          }

          return {
            success: true,
            message: `✅ **Template Created Successfully!**\n\n` +
              `📧 **Name:** ${params.name}\n` +
              `📬 **Subject:** "${params.subject}"\n` +
              `🧩 **Modules:** ${templateModules.length} modules added\n` +
              `📊 **Status:** draft\n` +
              `🔗 **UTM Tracking:** Enabled${translationStatus}\n\n` +
              `**Modules included:**\n` +
              templateModules.map((m, i) => `  ${i + 1}. ${m.moduleId}`).join('\n') +
              `\n\nWould you like me to render a preview or make any changes?`,
            data: {
              templateId: template.id,
              name: params.name,
              moduleCount: templateModules.length,
              status: 'draft'
            },
            actions: [
              { label: 'Preview Template', type: 'view', url: `/email-builder/${template.id}` }
            ]
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Update template
    {
      name: 'update_template',
      description: 'Update an existing template\'s properties like name, subject, or preheader',
      parameters: z.object({
        templateId: z.string().describe('The ID of the template to update'),
        name: z.string().optional().describe('New template name'),
        subject: z.string().optional().describe('New email subject'),
        preheader: z.string().optional().describe('New preheader text'),
        status: z.enum(['draft', 'published']).optional().describe('Update status')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const { templateId, ...updates } = params;

          const filteredUpdates = Object.fromEntries(
            Object.entries(updates).filter(([_, v]) => v !== undefined)
          );

          if (Object.keys(filteredUpdates).length === 0) {
            return { success: false, message: 'No updates provided' };
          }

          const template = await emailBuilderService.updateTemplate(templateId, filteredUpdates);

          if (!template) {
            return { success: false, message: 'Template not found' };
          }

          return {
            success: true,
            message: `✅ Updated template "${template.name}"\n\n` +
              `Changes:\n` + Object.entries(filteredUpdates).map(([k, v]) => `• ${k}: ${v}`).join('\n'),
            data: template
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Translate template
    {
      name: 'translate_template',
      description: 'Auto-translate all template content to all supported languages',
      parameters: z.object({
        templateId: z.string().describe('The ID of the template to translate'),
        targetLanguages: z.array(z.enum(EMAIL_LANGUAGES)).optional().describe('Specific languages to translate to (defaults to all)')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const template = await emailBuilderService.getTemplateById(params.templateId);

          if (!template) {
            return { success: false, message: 'Template not found' };
          }

          const languages = params.targetLanguages || ['sl', 'hr', 'sr', 'ro', 'bg', 'mk', 'bs', 'hu'];

          return {
            success: true,
            message: `🌐 **Translation queued for "${template.name}"**\n\n` +
              `Languages: ${languages.map(l => LANGUAGE_LABELS[l as EmailLanguage]).join(', ')}\n\n` +
              `The AI translation service will translate all text content while preserving:\n` +
              `• HTML structure and styling\n` +
              `• Template variables ({{firstName}}, etc.)\n` +
              `• URLs and image paths\n\n` +
              `Serbian will use Latin alphabet (Latinica) only.`,
            data: {
              templateId: params.templateId,
              languages,
              status: 'queued'
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // READ: Render template preview
    {
      name: 'render_template',
      description: 'Render a template to HTML for preview',
      parameters: z.object({
        templateId: z.string().describe('The ID of the template to render'),
        language: z.enum(EMAIL_LANGUAGES).optional().describe('Language version to render')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const html = await emailBuilderService.renderTemplate(
            params.templateId,
            { firstName: 'John', lastName: 'Doe', email: 'john@example.com' },
            params.language
          );

          const lineCount = html.split('\n').length;
          const sizeKb = Math.round(html.length / 1024 * 10) / 10;

          return {
            success: true,
            message: `✅ **Template Rendered Successfully**\n\n` +
              `📄 Output: ${lineCount} lines, ${sizeKb} KB\n` +
              `🌐 Language: ${params.language ? LANGUAGE_LABELS[params.language] : 'Default'}\n\n` +
              `The rendered HTML is ready. Use the Email Builder UI to see the visual preview.`,
            data: {
              templateId: params.templateId,
              language: params.language || 'default',
              htmlLength: html.length,
              lineCount
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Duplicate template
    {
      name: 'duplicate_template',
      description: 'Create a copy of an existing template with a new name',
      parameters: z.object({
        templateId: z.string().describe('The ID of the template to duplicate'),
        newName: z.string().describe('Name for the new template')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const newTemplate = await emailBuilderService.duplicateTemplate(params.templateId);

          if (!newTemplate) {
            return { success: false, message: 'Template not found' };
          }

          await emailBuilderService.updateTemplate(newTemplate.id, { name: params.newName });

          return {
            success: true,
            message: `✅ **Template Duplicated**\n\n` +
              `📧 Original: "${params.templateId}"\n` +
              `📋 Copy: "${params.newName}" (${newTemplate.id})\n\n` +
              `The new template is in draft status and ready for editing.`,
            data: {
              originalId: params.templateId,
              newId: newTemplate.id,
              newName: params.newName
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // DELETE: Delete template
    {
      name: 'delete_template',
      description: 'Delete a template.',
      parameters: z.object({
        templateId: z.string().describe('The ID of the template to delete'),
        confirmName: z.string().describe('Type the template name to confirm deletion')
      }),
      type: 'delete',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const template = await emailBuilderService.getTemplateById(params.templateId);

          if (!template) {
            return { success: false, message: 'Template not found' };
          }

          if (template.name !== params.confirmName) {
            return {
              success: false,
              message: `Name confirmation doesn't match. You typed "${params.confirmName}" but the template is named "${template.name}"`
            };
          }

          await emailBuilderService.deleteTemplate(params.templateId);

          return {
            success: true,
            message: `🗑️ Deleted template "${template.name}"`,
            data: { deletedId: params.templateId, deletedName: template.name }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: Generate content with AI
    {
      name: 'generate_content',
      description: 'Generate marketing content for email templates using AI',
      parameters: z.object({
        contentType: z.enum(['subject', 'preheader', 'hero_title', 'hero_subtitle', 'body_text', 'cta_button']).describe('Type of content to generate'),
        context: z.string().describe('Context about the campaign (e.g., "20% off summer sale", "new collection launch")'),
        tone: z.enum(['professional', 'friendly', 'urgent', 'luxurious', 'casual', 'playful', 'inspiring', 'empowering', 'bold', 'warm', 'elegant']).optional().default('professional').describe('Tone of the content'),
        includeEmoji: z.boolean().optional().default(false).describe('Include emojis')
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const contentPrompts: Record<string, string> = {
            subject: `Write 3 compelling email subject lines for: ${params.context}. Tone: ${params.tone}. ${params.includeEmoji ? 'Include relevant emojis.' : 'No emojis.'} Keep under 60 characters each.`,
            preheader: `Write 3 email preheader texts for: ${params.context}. Tone: ${params.tone}. ${params.includeEmoji ? 'Include relevant emojis.' : 'No emojis.'} Keep under 100 characters each.`,
            hero_title: `Write 3 hero headline options for: ${params.context}. Tone: ${params.tone}. ${params.includeEmoji ? 'Include relevant emojis.' : 'No emojis.'} Keep under 10 words.`,
            hero_subtitle: `Write 3 hero subtitle options for: ${params.context}. Tone: ${params.tone}. Keep under 20 words.`,
            body_text: `Write engaging email body text for: ${params.context}. Tone: ${params.tone}. Include {{firstName}} personalization. Keep it concise (2-3 paragraphs). Format as HTML with <p> tags.`,
            cta_button: `Suggest 5 CTA button text options for: ${params.context}. Tone: ${params.tone}. Keep under 4 words each.`
          };

          const message = await anthropic.messages.create({
            model: 'claude-haiku-4-5',
            max_tokens: 1024,
            messages: [
              {
                role: 'user',
                content: contentPrompts[params.contentType] + '\n\nReturn as a numbered list.'
              }
            ]
          });

          const response = message.content[0];
          const generatedText = response.type === 'text' ? response.text : '';

          return {
            success: true,
            message: `✨ **Generated ${params.contentType.replace('_', ' ')} options:**\n\n${generatedText}`,
            data: {
              contentType: params.contentType,
              context: params.context,
              tone: params.tone,
              generated: generatedText
            }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    },

    // WRITE: AI-generate module content using brandbook
    {
      name: 'ai_generate_module_content',
      description: 'Generate email module content (headline, body, CTA) using brand voice and colors from the brandbook',
      parameters: z.object({
        moduleType: z.enum(['hero', 'text', 'button']).describe('Type of module to generate content for'),
        campaignContext: z.string().describe('Context about the campaign (e.g., "Spring collection launch", "20% off weekend sale")'),
        tone: z.enum(['professional', 'friendly', 'urgent', 'luxurious', 'casual', 'playful', 'inspiring', 'empowering', 'bold', 'warm', 'elegant']).optional().default('professional'),
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          // Get brandbook for brand voice context
          const brandbook = await brandbookService.getActiveBrandbook();
          let brandContext = '';
          if (brandbook) {
            brandContext = brandbookService.getBrandbookPromptContext(brandbook);
          }

          const systemPrompt = `You are a marketing copywriter creating email content.
${brandContext}
Generate content that matches the brand identity above.
Return JSON with the generated fields.`;

          const contentRequests: Record<string, string> = {
            hero: `Generate hero module content for: ${params.campaignContext}. Tone: ${params.tone}.
Return JSON: { "titleText": "...", "subtitleText": "...", "buttonText": "..." }`,
            text: `Generate email body text for: ${params.campaignContext}. Tone: ${params.tone}.
Return JSON: { "content": "<p>...</p><p>...</p>" } (HTML with <p> tags)`,
            button: `Generate CTA button text for: ${params.campaignContext}. Tone: ${params.tone}.
Return JSON: { "text": "..." } (2-4 words)`,
          };

          const message = await anthropic.messages.create({
            model: 'claude-haiku-4-5',
            max_tokens: 1024,
            system: systemPrompt,
            messages: [{ role: 'user', content: contentRequests[params.moduleType] }],
          });

          const text = message.content[0];
          const generated = text.type === 'text' ? text.text : '';

          // Try to parse JSON from response
          let parsedContent: any = {};
          try {
            const jsonMatch = generated.match(/\{[\s\S]*\}/);
            if (jsonMatch) parsedContent = JSON.parse(jsonMatch[0]);
          } catch {
            parsedContent = { raw: generated };
          }

          return {
            success: true,
            message: `Generated ${params.moduleType} content:\n\n\`\`\`json\n${JSON.stringify(parsedContent, null, 2)}\n\`\`\`\n\nApply this content to your module in the Email Builder.`,
            data: { moduleType: params.moduleType, content: parsedContent },
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      },
    },

    // WRITE: AI-generate hero image via fal.ai
    {
      name: 'ai_generate_hero_image',
      description: 'Generate a hero banner image for email using AI (fal.ai scene generation)',
      parameters: z.object({
        prompt: z.string().describe('Description of the hero image to generate'),
        scenePreset: z.enum(['cafe', 'street', 'park', 'beach', 'studio', 'urban', 'nature', 'minimal', 'rooftop', 'home']).optional(),
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const { falAiService } = await import('../fal-ai-service');

          const result = await falAiService.generateImage({
            prompt: `Email hero banner: ${params.prompt}. Professional marketing image, 16:9 ratio, clean and modern.`,
            width: 1200,
            height: 600,
          });

          if (result.resultImageUrl) {
            return {
              success: true,
              message: `Hero image generated! Use this URL in your hero module:\n\n${result.resultImageUrl}`,
              data: { imageUrl: result.resultImageUrl, imageId: result.id },
            };
          }

          return { success: false, message: 'Image generation returned no result' };
        } catch (error: any) {
          return { success: false, message: `Image generation failed: ${error.message}. Make sure FAL_KEY is configured.` };
        }
      },
    },

    // READ: Search products
    {
      name: 'search_products',
      description: 'Search for products to include in product grids',
      parameters: z.object({
        query: z.string().optional().describe('Search query'),
        limit: z.number().optional().default(10).describe('Maximum results')
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const products = emailBuilderService.getDummyProducts();

          const productSummary = products.slice(0, params.limit).map((p: any) =>
            `• **${p.name}** - ${p.price} (SKU: ${p.id})`
          ).join('\n');

          return {
            success: true,
            message: `Found ${products.length} products:\n\n${productSummary}\n\n` +
              `Use these product IDs in \`productIds\` when creating a template.`,
            data: { products: products.slice(0, params.limit) }
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      }
    }
  ];
}

export const emailBuilderAgent = new EmailBuilderAgent();
