/**
 * Creative Director Agent
 *
 * Takes a brief and orchestrates full email creation:
 * 1. Analyzes the brief → audience, tone, goal, CTA
 * 2. Plans email structure → which modules in what order
 * 3. Generates text content (headlines, body, CTAs) using AI + brandbook
 * 4. Generates images using fal.ai
 * 5. Assembles the full template using email-builder-service
 */

import { z } from 'zod';
import { BaseFeatureAgent, AgentSkill, AgentActionResult } from './base-agent';
import { emailBuilderService } from '../email-builder-service';
import { brandbookService } from '../brandbook-service';
import { falAiService } from '../fal-ai-service';
import { nanoid } from 'nanoid';
import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic({
  apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY,
});

export class CreativeDirectorAgent extends BaseFeatureAgent {
  protected feature = 'creative-director';
  protected agentId = 'creative-director';

  protected systemPrompt = `You are a Creative Director AI for email marketing campaigns. Your role is to take a brief and produce a complete, ready-to-send email template.

## Your Process

When given a brief, you MUST:
1. **Analyze** the brief to extract: audience, tone, primary goal, CTA destination, key messages
2. **Call execute_brief** to create the complete email - this is your PRIMARY and MOST IMPORTANT tool

## How You Work

You are NOT a chatbot that asks questions. You are a creative professional who takes a brief and delivers.
When the user says something like "build me an email for X that leads to Y", you immediately call execute_brief.

## Brief Analysis

From any brief, extract:
- **Campaign name** - derived from the topic
- **Subject line** - compelling, under 60 chars, with personalization
- **Tone** - professional/friendly/urgent/luxurious/casual (default: professional)
- **Primary CTA** - the main action + URL
- **Content theme** - what story to tell
- **Image mood** - what visual style fits

## Module Strategy

Every email you build uses this proven structure:
1. Header (always - from module library)
2. Hero with strong visual + headline + CTA button
3. Text block with the story/value proposition
4. Optional: second text or two-column for details
5. CTA button reinforcing the action
6. Spacer
7. Footer (always - from module library)

## Tools

- **execute_brief** - PRIMARY. Takes the brief and creates the COMPLETE email with AI-generated content and images.
- **list_templates** - Check existing templates
- **get_template** - Inspect a template

## Rules

- NEVER ask clarifying questions for simple briefs. Use creative judgment.
- ALWAYS call execute_brief for any creation request.
- Generated content must match brandbook voice and colors.
- Subject lines should include {{firstName}} personalization.
- All CTAs must link to the URL from the brief.`;

  protected skills: AgentSkill[] = [
    {
      name: 'execute_brief',
      description: 'Execute a creative brief: analyze it, generate content + images, and assemble a complete email template. This is the PRIMARY tool - use it for any email creation request.',
      parameters: z.object({
        brief: z.string().describe('The creative brief from the user. E.g. "email for body builder sessions leading to zen2fit.com/bodybuilders"'),
        tone: z.enum(['professional', 'friendly', 'urgent', 'luxurious', 'casual']).optional().default('professional'),
        generateImages: z.boolean().optional().default(true).describe('Whether to generate hero images using AI'),
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const startTime = Date.now();
          const steps: string[] = [];

          // Step 1: Get brandbook context and colors
          steps.push('Analyzing brandbook...');
          const brandbook = await brandbookService.getActiveBrandbook();
          let brandContext = '';
          const brandColors = {
            primary: '#1E3A5F',
            secondary: '#2A4A70',
            accent: '#3D5A80',
            background: '#FFFFFF',
            text: '#333333',
          };
          if (brandbook) {
            brandContext = brandbookService.getBrandbookPromptContext(brandbook);
            const colors = brandbook.colors as any;
            if (colors) {
              if (colors.primary) brandColors.primary = colors.primary;
              if (colors.secondary) brandColors.secondary = colors.secondary;
              if (colors.accent) brandColors.accent = colors.accent;
              if (colors.background) brandColors.background = colors.background;
              if (colors.text) brandColors.text = colors.text;
            }
          }

          // Step 2: AI-analyze brief and generate all content in one call
          steps.push('AI generating content plan...');
          const contentPlan = await this.generateContentPlan(params.brief, params.tone, brandContext);

          // Step 3: Generate hero image if requested
          let heroImageUrl: string | undefined;
          if (params.generateImages && process.env.FAL_KEY) {
            steps.push('Generating hero image...');
            try {
              const imageResult = await falAiService.generateImage({
                prompt: `Email hero banner: ${contentPlan.imagePrompt}. Professional marketing image, clean modern design, 16:9 ratio, high quality photography style.`,
                width: 1200,
                height: 600,
              });
              heroImageUrl = imageResult.resultImageUrl || undefined;
              steps.push('Hero image generated');
            } catch (err: any) {
              steps.push(`Image generation skipped: ${err.message}`);
            }
          } else if (!process.env.FAL_KEY) {
            steps.push('Image generation skipped (FAL_KEY not configured)');
          }

          // Step 4: Get module library
          steps.push('Loading module library...');
          const allModules = await emailBuilderService.getModules();
          const findModule = (type: string) => allModules.find((m: any) => m.type === type && m.isDefault);

          const headerModule = findModule('header');
          const heroModule = findModule('hero');
          const textModule = findModule('text');
          const buttonModule = findModule('button');
          const spacerModule = findModule('spacer');
          const footerModule = findModule('footer');

          // Step 5: Assemble template modules
          steps.push('Assembling email template...');
          const templateModules: any[] = [];
          let order = 0;

          // Header
          if (headerModule) {
            templateModules.push({
              moduleId: headerModule.id,
              instanceId: nanoid(),
              config: {},
              order: order++,
            });
          }

          // Hero
          if (heroModule) {
            const heroConfig: any = {
              showTitle: true,
              titleText: contentPlan.heroTitle,
              showSubtitle: true,
              subtitleText: contentPlan.heroSubtitle,
              showButton: true,
              buttonText: contentPlan.ctaText,
              buttonUrl: contentPlan.ctaUrl,
              backgroundColor: brandColors.primary,
              textColor: brandColors.background,
            };

            if (heroImageUrl) {
              heroConfig.backgroundMode = 'image';
              heroConfig.heroImage = heroImageUrl;
            }

            templateModules.push({
              moduleId: heroModule.id,
              instanceId: nanoid(),
              config: heroConfig,
              order: order++,
            });
          }

          // Main content text
          if (textModule) {
            templateModules.push({
              moduleId: textModule.id,
              instanceId: nanoid(),
              config: {
                content: contentPlan.bodyHtml,
                style: 'simple',
                backgroundColor: brandColors.background,
                textColor: brandColors.text,
                paddingTop: 30,
                paddingBottom: 30,
                paddingLeft: 20,
                paddingRight: 20,
              },
              order: order++,
            });
          }

          // Secondary text block if provided
          if (textModule && contentPlan.secondaryBodyHtml) {
            templateModules.push({
              moduleId: textModule.id,
              instanceId: nanoid(),
              config: {
                content: contentPlan.secondaryBodyHtml,
                style: 'featured',
                backgroundColor: brandColors.background,
                textColor: brandColors.text,
                paddingTop: 25,
                paddingBottom: 25,
                paddingLeft: 20,
                paddingRight: 20,
              },
              order: order++,
            });
          }

          // CTA button
          if (buttonModule) {
            templateModules.push({
              moduleId: buttonModule.id,
              instanceId: nanoid(),
              config: {
                text: contentPlan.ctaText,
                url: contentPlan.ctaUrl,
                buttonColor: brandColors.primary,
                textColor: brandColors.background,
                borderRadius: 6,
                fullWidth: false,
                paddingTop: 20,
                paddingBottom: 30,
              },
              order: order++,
            });
          }

          // Spacer
          if (spacerModule) {
            templateModules.push({
              moduleId: spacerModule.id,
              instanceId: nanoid(),
              config: { height: '20px', backgroundColor: brandColors.background },
              order: order++,
            });
          }

          // Footer
          if (footerModule) {
            templateModules.push({
              moduleId: footerModule.id,
              instanceId: nanoid(),
              config: {},
              order: order++,
            });
          }

          // Step 6: Create the template
          const template = await emailBuilderService.createTemplate({
            name: contentPlan.campaignName,
            description: `Creative Director: ${params.brief}`,
            subject: contentPlan.subject,
            preheader: contentPlan.preheader,
            modules: templateModules,
            globalConfig: {
              backgroundColor: brandColors.background,
              contentWidth: '600px',
              fontFamily: (brandbook?.fonts as any)?.body || 'Arial, sans-serif',
            },
            utmConfig: {
              enabled: true,
              globalUtm: {
                utm_source: 'newsletter',
                utm_medium: 'email',
                utm_campaign: contentPlan.campaignName.toLowerCase().replace(/\s+/g, '_'),
                utm_content: '',
                utm_term: '',
              },
              linkUtms: [],
            },
            status: 'draft',
          });

          const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
          steps.push(`Template created in ${elapsed}s`);

          return {
            success: true,
            message:
              `**Email Created from Brief**\n\n` +
              `**Brief:** ${params.brief}\n\n` +
              `**Template:** "${contentPlan.campaignName}"\n` +
              `**Subject:** "${contentPlan.subject}"\n` +
              `**Preheader:** "${contentPlan.preheader}"\n` +
              `**Modules:** ${templateModules.length}\n` +
              `**Hero Image:** ${heroImageUrl ? 'AI-generated' : 'None (color background)'}\n\n` +
              `**Content Preview:**\n` +
              `- Hero: "${contentPlan.heroTitle}"\n` +
              `- CTA: "${contentPlan.ctaText}" → ${contentPlan.ctaUrl}\n\n` +
              `**Process:** ${steps.join(' → ')}\n\n` +
              `Open the template in Email Builder to review and edit.`,
            data: {
              templateId: template.id,
              name: contentPlan.campaignName,
              moduleCount: templateModules.length,
              heroImageUrl,
              contentPlan,
            },
            actions: [
              { label: 'Open in Email Builder', type: 'view', url: `/email-builder/${template.id}` },
            ],
          };
        } catch (error: any) {
          return { success: false, message: `Creative Director failed: ${error.message}` };
        }
      },
    },

    // READ: list existing templates
    {
      name: 'list_templates',
      description: 'List existing email templates',
      parameters: z.object({}),
      type: 'read',
      execute: async (): Promise<AgentActionResult> => {
        try {
          const templates = await emailBuilderService.getTemplates();
          if (templates.length === 0) {
            return { success: true, message: 'No templates yet. Give me a brief and I\'ll create one!', data: { templates: [] } };
          }
          const summary = templates.map((t: any) =>
            `- **${t.name}** (${t.status}) - ${t.modules?.length || 0} modules | Subject: "${t.subject}"`
          ).join('\n');
          return { success: true, message: `**${templates.length} templates:**\n\n${summary}`, data: { templates } };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      },
    },

    // READ: get template details
    {
      name: 'get_template',
      description: 'Get details of a specific template',
      parameters: z.object({
        templateId: z.string().describe('Template ID'),
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const template = await emailBuilderService.getTemplateById(params.templateId);
          if (!template) return { success: false, message: 'Template not found' };
          return {
            success: true,
            message: `**${template.name}**\nSubject: "${template.subject}"\nModules: ${template.modules?.length || 0}\nStatus: ${template.status}`,
            data: template,
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      },
    },
  ];

  /**
   * Generate a complete content plan from a brief using AI
   */
  private async generateContentPlan(
    brief: string,
    tone: string,
    brandContext: string
  ): Promise<{
    campaignName: string;
    subject: string;
    preheader: string;
    heroTitle: string;
    heroSubtitle: string;
    bodyHtml: string;
    secondaryBodyHtml?: string;
    ctaText: string;
    ctaUrl: string;
    imagePrompt: string;
  }> {
    const systemPrompt = `You are a creative director generating email marketing content.
${brandContext}

Given a brief, produce a JSON content plan. Be creative, compelling, and on-brand.
The content should tell a story that leads naturally to the CTA.

IMPORTANT:
- Extract the CTA URL from the brief. If a URL is mentioned, use it exactly.
- Subject lines should be under 60 characters and include {{firstName}} personalization.
- Body HTML should use <p>, <strong>, <em> tags only. 2-3 paragraphs max.
- Hero title should be punchy, 3-8 words.
- Image prompt should describe a photo that matches the email theme.

Return ONLY valid JSON, no markdown fences.`;

    const userPrompt = `Brief: "${brief}"
Tone: ${tone}

Return JSON with these exact keys:
{
  "campaignName": "...",
  "subject": "...",
  "preheader": "...",
  "heroTitle": "...",
  "heroSubtitle": "...",
  "bodyHtml": "<p>...</p>",
  "secondaryBodyHtml": "<p>...</p> or null",
  "ctaText": "...",
  "ctaUrl": "...",
  "imagePrompt": "..."
}`;

    const message = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2048,
      temperature: 0.8,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    });

    const text = message.content[0];
    const responseText = text.type === 'text' ? text.text : '';

    // Parse JSON from response
    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('AI did not return valid JSON content plan');
    }

    const plan = JSON.parse(jsonMatch[0]);

    // Ensure ctaUrl is set - extract from brief if AI missed it
    if (!plan.ctaUrl || plan.ctaUrl === '...') {
      const urlMatch = brief.match(/https?:\/\/[^\s]+|[\w.-]+\.com[^\s]*/i);
      plan.ctaUrl = urlMatch ? (urlMatch[0].startsWith('http') ? urlMatch[0] : `https://${urlMatch[0]}`) : '#';
    }

    return plan;
  }
}

export const creativeDirectorAgent = new CreativeDirectorAgent();
