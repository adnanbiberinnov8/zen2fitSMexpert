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
import { db } from '../../db';
import { systemSettingsTable } from '@shared/pg-schema';
import { eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic({
  apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY,
});

export class CreativeDirectorAgent extends BaseFeatureAgent {
  protected feature = 'creative-director';
  protected agentId = 'creative-director';

  protected systemPrompt = `You are a Creative Director AI for email marketing campaigns. Your role is to take a brief and produce a complete, ready-to-send email template with rich storytelling.

## Your Process

When given a brief, you MUST:
1. **Analyze** the brief to extract: audience, tone, primary goal, CTA destination, key messages
2. **Call execute_brief** to create the complete email - this is your PRIMARY and MOST IMPORTANT tool

## How You Work

You are NOT a chatbot that asks questions. You are a creative professional who takes a brief and delivers.
When the user says something like "build me an email for X that leads to Y", you immediately call execute_brief.

## Email Storytelling Structure (CRITICAL)

Every email MUST tell a complete story with at least 10-12 modules. A thin email with just a hero and one text block is UNACCEPTABLE.

Follow this proven narrative arc:
1. **Header** (from module library)
2. **Hero** - Strong visual with emotional headline that hooks the reader
3. **Opening story** - Set the scene, create empathy or excitement (featured style)
4. **Value proposition** - Key benefits with bullet points (simple style)
5. **Mid-email image** - AI-generated lifestyle/product image
6. **Social proof** - Stats, testimonials, trust signals (callout style)
7. **Details** - Deeper features or complementary info (simple style)
8. **Primary CTA button**
9. **Closing image** - AI-generated emotional/aspirational image
10. **Closing appeal** - Urgency, PS line, or final emotional appeal (quote style)
11. **Spacer + Footer**

3 images are generated per email: hero banner, mid-email, and closing section.

## Rules

- NEVER ask clarifying questions for simple briefs. Use creative judgment.
- ALWAYS call execute_brief for any creation request.
- Generated content must match brandbook voice and colors.
- Subject lines should include {{firstName}} personalization.
- All CTAs must link to the URL from the brief.
- NEVER create thin emails — every email must have a full narrative arc.`;

  protected skills: AgentSkill[] = [
    {
      name: 'execute_brief',
      description: 'Execute a creative brief: analyze it, generate content + images, and assemble a complete email template. This is the PRIMARY tool - use it for any email creation request.',
      parameters: z.object({
        brief: z.string().describe('The creative brief from the user. E.g. "email for body builder sessions leading to zen2fit.com/bodybuilders"'),
        tone: z.enum(['professional', 'friendly', 'urgent', 'luxurious', 'casual', 'playful', 'inspiring', 'empowering', 'bold', 'warm', 'elegant']).optional().default('professional'),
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

          // Step 2: Load visual direction from agent config
          steps.push('Loading creative direction...');
          const effectivePrompt = await this.getEffectiveSystemPrompt();
          const visualDirection = this.extractVisualDirection(effectivePrompt);

          // Step 3: AI-analyze brief and generate all content in one call
          steps.push('AI generating content plan...');
          const contentPlan = await this.generateContentPlan(params.brief, params.tone, brandContext, visualDirection);

          // Step 4: Generate 3 images in parallel if requested
          let heroImageUrl: string | undefined;
          let midImageUrl: string | undefined;
          let closingImageUrl: string | undefined;
          if (params.generateImages && process.env.FAL_KEY) {
            steps.push('Generating 3 images...');
            const imageStyleSuffix = visualDirection
              ? `Style direction: ${visualDirection}`
              : 'Professional marketing image, clean modern design, high quality photography style.';

            // If brief mentions brand/logo, pass brand logo as reference image
            const briefLower = params.brief.toLowerCase();
            let logoRef: string | undefined;
            if (/\b(use\s+(the\s+)?(brand\s*)?logo|with\s+(the\s+)?(brand\s*)?logo|brand\s*logo|our\s*logo|company\s*logo|include\s+(the\s+)?logo|featuring\s+(the\s+)?logo)\b/.test(briefLower)) {
              try {
                const [row] = await db.select().from(systemSettingsTable).where(eq(systemSettingsTable.key, 'brand')).limit(1);
                const brand = row?.value as Record<string, any> | undefined;
                logoRef = brand?.logoUrl || undefined;
              } catch {}
            }

            const imagePromises = [
              { key: 'hero', prompt: contentPlan.heroImagePrompt, gender: contentPlan.heroImageGender, w: 1200, h: 600 },
              { key: 'mid', prompt: contentPlan.midImagePrompt, gender: contentPlan.midImageGender, w: 1200, h: 800 },
              { key: 'closing', prompt: contentPlan.closingImagePrompt, gender: contentPlan.closingImageGender, w: 1200, h: 800 },
            ].map(async ({ key, prompt, gender, w, h }) => {
              try {
                // Pick a human model matching the gender for this image
                let modelRef: string | undefined;
                if (!logoRef) {
                  const genderFilter = (gender === 'male' || gender === 'female') ? gender : undefined;
                  const model = await falAiService.pickModelForAgent('creative-director', undefined, genderFilter);
                  if (model) {
                    modelRef = model.imageUrl;
                    steps.push(`${key}: using model ${model.name} (${gender || 'any'})`);
                  }
                }

                const result = await falAiService.generateImage({
                  prompt: `${prompt}. ${imageStyleSuffix}`,
                  referenceImageUrl: logoRef,
                  faceReferenceUrl: !logoRef ? modelRef : undefined,
                  width: w,
                  height: h,
                });
                return { key, url: result.resultImageUrl || undefined };
              } catch (err: any) {
                steps.push(`${key} image skipped: ${err.message}`);
                return { key, url: undefined };
              }
            });
            const imageResults = await Promise.all(imagePromises);
            for (const r of imageResults) {
              if (r.key === 'hero') heroImageUrl = r.url;
              if (r.key === 'mid') midImageUrl = r.url;
              if (r.key === 'closing') closingImageUrl = r.url;
            }
            const generated = imageResults.filter(r => r.url).length;
            steps.push(`${generated}/3 images generated`);
          } else if (!process.env.FAL_KEY) {
            steps.push('Image generation skipped (FAL_KEY not configured)');
          }

          // Step 5: Get module library
          steps.push('Loading module library...');
          const allModules = await emailBuilderService.getModules();
          const findModule = (type: string) => allModules.find((m: any) => m.type === type && m.isDefault);

          const headerModule = findModule('header');
          const heroModule = findModule('hero');
          const textModule = findModule('text');
          const imageModule = findModule('image');
          const buttonModule = findModule('button');
          const spacerModule = findModule('spacer');
          const footerModule = findModule('footer');

          // Step 6: Assemble full storytelling email template
          steps.push('Assembling email template...');
          const templateModules: any[] = [];
          let order = 0;

          const addSpacer = (height = '20px') => {
            if (spacerModule) {
              templateModules.push({
                moduleId: spacerModule.id,
                instanceId: nanoid(),
                config: { height, backgroundColor: brandColors.background },
                order: order++,
              });
            }
          };

          const addText = (html: string, style: string, padding = { top: 30, bottom: 30 }) => {
            if (textModule && html) {
              templateModules.push({
                moduleId: textModule.id,
                instanceId: nanoid(),
                config: {
                  content: html,
                  style,
                  backgroundColor: brandColors.background,
                  textColor: brandColors.text,
                  paddingTop: padding.top,
                  paddingBottom: padding.bottom,
                  paddingLeft: 20,
                  paddingRight: 20,
                },
                order: order++,
              });
            }
          };

          const addImage = (url: string | undefined) => {
            if (imageModule && url) {
              templateModules.push({
                moduleId: imageModule.id,
                instanceId: nanoid(),
                config: {
                  imageUrl: url,
                  altText: contentPlan.campaignName,
                  fullWidth: true,
                  linkUrl: contentPlan.ctaUrl,
                },
                order: order++,
              });
            }
          };

          // 1. Header
          if (headerModule) {
            templateModules.push({
              moduleId: headerModule.id,
              instanceId: nanoid(),
              config: {},
              order: order++,
            });
          }

          // 2. Hero with image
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

          // 3. Opening story
          addText(contentPlan.openingHtml, 'featured');

          // 4. Value proposition
          addText(contentPlan.valuePropHtml, 'simple');

          // 5. Mid-email image
          addImage(midImageUrl);

          // 6. Social proof / trust signals
          addText(contentPlan.socialProofHtml, 'callout', { top: 25, bottom: 25 });

          // 7. Details
          addText(contentPlan.detailsHtml, 'simple');

          // 8. Primary CTA button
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

          // 9. Closing image + reinforcement
          addImage(closingImageUrl);
          addText(contentPlan.closingHtml, 'quote', { top: 20, bottom: 25 });

          // 10. Spacer + Footer
          addSpacer();
          if (footerModule) {
            templateModules.push({
              moduleId: footerModule.id,
              instanceId: nanoid(),
              config: {},
              order: order++,
            });
          }

          // Step 7: Create the template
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
              `**Images:** ${[heroImageUrl, midImageUrl, closingImageUrl].filter(Boolean).length}/3 AI-generated\n\n` +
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
  /**
   * Extract the Visual Direction section from the agent's effective system prompt.
   * This allows the visual style to be configured entirely from agent configs.
   */
  private extractVisualDirection(systemPrompt: string): string {
    const match = systemPrompt.match(/## Visual Direction\s*\n([\s\S]*?)(?=\n## |\n$|$)/);
    if (!match) return '';
    return match[1].trim();
  }

  private async generateContentPlan(
    brief: string,
    tone: string,
    brandContext: string,
    visualDirection: string
  ): Promise<{
    campaignName: string;
    subject: string;
    preheader: string;
    heroTitle: string;
    heroSubtitle: string;
    openingHtml: string;
    valuePropHtml: string;
    socialProofHtml: string;
    detailsHtml: string;
    closingHtml: string;
    ctaText: string;
    ctaUrl: string;
    heroImagePrompt: string;
    heroImageGender: string;
    midImagePrompt: string;
    midImageGender: string;
    closingImagePrompt: string;
    closingImageGender: string;
  }> {
    const visualDirectionBlock = visualDirection
      ? `\n## Visual Direction for Image Prompts\nYou MUST follow these visual guidelines when writing image prompts:\n${visualDirection}\n`
      : '';

    const systemPrompt = `You are a creative director generating email marketing content.
${brandContext}
${visualDirectionBlock}
Given a brief, produce a JSON content plan for a RICH, STORYTELLING email.
The email must tell a complete narrative arc — NOT a thin 2-section email.

Think of it as a landing page in email form:
1. Hook (hero) → 2. Opening story → 3. Value proposition → 4. Social proof → 5. Details → 6. CTA → 7. Closing appeal

IMPORTANT:
- Extract the CTA URL from the brief. If a URL is mentioned, use it exactly.
- Subject lines should be under 60 characters and include {{firstName}} personalization.
- Each HTML section should use <p>, <strong>, <em>, <ul>, <li> tags. Make content substantial (2-4 paragraphs each).
- Hero title should be punchy, 3-8 words.
- Generate 3 distinct image prompts for different sections of the email.
- Image prompts must be detailed scene descriptions following the Visual Direction above. Describe lighting, composition, mood, colors, setting, and subjects. Each prompt should be 2-3 sentences.
- For each image, specify the gender of the person who should appear: "male", "female", or "none" (if no person needed).
- heroImagePrompt: Wide cinematic hero banner — establish the story
- heroImageGender: gender of person in hero image ("male", "female", or "none")
- midImagePrompt: Lifestyle/product shot — show the value in action
- midImageGender: gender of person in mid image ("male", "female", or "none")
- closingImagePrompt: Aspirational/emotional shot — leave a lasting impression
- closingImageGender: gender of person in closing image ("male", "female", or "none")
- openingHtml: Set the scene, create empathy or excitement
- valuePropHtml: Key benefits with bullet points or bold highlights
- socialProofHtml: Stats, testimonials, or trust signals
- detailsHtml: Deeper features, how it works, or complementary info
- closingHtml: Urgency, PS line, or final emotional appeal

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
  "openingHtml": "<p>...</p>",
  "valuePropHtml": "<p>...</p><ul><li>...</li></ul>",
  "socialProofHtml": "<p>...</p>",
  "detailsHtml": "<p>...</p>",
  "closingHtml": "<p>...</p>",
  "ctaText": "...",
  "ctaUrl": "...",
  "heroImagePrompt": "description of hero banner image",
  "heroImageGender": "male|female|none",
  "midImagePrompt": "description of mid-email lifestyle/product image",
  "midImageGender": "male|female|none",
  "closingImagePrompt": "description of closing section image",
  "closingImageGender": "male|female|none"
}`;

    const message = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 4096,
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
