/**
 * Social Media Expert Agent
 *
 * Generates platform-optimized social media content:
 * - Images via fal.ai Nano Banana 2
 * - Videos via MiniMax Video 01
 * - Captions + hashtags via Anthropic
 * - Visual Direction inherited from Creative Director config
 * - Brandbook integration for brand voice consistency
 */

import { z } from 'zod';
import { BaseFeatureAgent, AgentSkill, AgentActionResult } from './base-agent';
import { falAiService } from '../fal-ai-service';
import { brandbookService } from '../brandbook-service';
import { db } from '../../db';
import { socialMediaPostsTable, systemSettingsTable } from '@shared/pg-schema';
import { contentToneSchema } from '@shared/schema';
import { eq, desc, and } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic({
  apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY,
});

/**
 * Maps platform + content type to the brandbook composition format key.
 */
function getCompositionFormat(
  platform: string,
  contentType: string,
): 'square' | 'portrait' | 'story' | 'landscape' {
  if (contentType === 'story' || contentType === 'reel') return 'story';
  if (platform === 'tiktok') return 'story';
  if (platform === 'instagram' && contentType === 'post') return 'square';
  if (platform === 'instagram') return 'portrait';
  if (platform === 'linkedin' || platform === 'facebook') return 'landscape';
  return 'square';
}

/**
 * Get the visual-direction prompt fragment for image generation.
 * Phase 2: now sourced from brandbook.visualIdentity (typed) rather than regex
 * extraction from creative-director's markdown instructions.
 */
export async function getVisualDirection(
  format: 'square' | 'portrait' | 'story' | 'landscape' = 'square',
): Promise<string> {
  try {
    const vi = await brandbookService.getVisualIdentity();
    return brandbookService.buildImagePromptFragment(vi, format);
  } catch {
    return '';
  }
}

/** Get brandbook context for content generation */
export async function getBrandContext(): Promise<string> {
  try {
    const brandbook = await brandbookService.getActiveBrandbook();
    if (brandbook) return brandbookService.getBrandbookPromptContext(brandbook);
  } catch {}
  return '';
}

/** Get the brand logo URL from system settings (brand.logoUrl / header.logo) */
async function getBrandLogoUrl(): Promise<string | undefined> {
  try {
    const [row] = await db
      .select()
      .from(systemSettingsTable)
      .where(eq(systemSettingsTable.key, 'brand'))
      .limit(1);
    const brand = row?.value as Record<string, any> | undefined;
    return brand?.logoUrl || undefined;
  } catch {
    return undefined;
  }
}

/** Check if user explicitly asks to USE the brand logo (not just mentions "logo" in passing) */
function mentionsBrandLogo(text: string): boolean {
  const lower = text.toLowerCase();
  return /\b(use\s+(the\s+)?(brand\s*)?logo|with\s+(the\s+)?(brand\s*)?logo|brand\s*logo|our\s*logo|company\s*logo|include\s+(the\s+)?logo|featuring\s+(the\s+)?logo)\b/.test(lower);
}

/**
 * Generate caption + hashtags via AI.
 *
 * Note: brandContext is injected here even though the parent agent's system prompt also includes
 * the brandbook (via agent-config useBrandbook=true). They're separate Anthropic API calls — this
 * sub-call has no access to the parent's system prompt, so it needs its own brand context to write
 * on-brand copy. The brandbook fetch is cached (60s) so the duplicated read is cheap.
 */
export async function generateCaptionAndHashtags(params: {
  platform: string;
  contentType: string;
  topic: string;
  tone?: string;
  brandContext: string;
}): Promise<{ caption: string; hashtags: string[] }> {
  const platformLimits: Record<string, string> = {
    instagram: 'Max 2200 chars. Use line breaks. 20-30 hashtags in separate comment or end.',
    tiktok: 'Max 300 chars. 3-5 hashtags. Hook in first line.',
    facebook: 'Max 500 chars for best engagement. 2-5 hashtags.',
    linkedin: 'Max 700 chars. Professional tone. 3-5 hashtags.',
  };

  const message = await anthropic.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 1500,
    temperature: 0.8,
    system: `You are a social media copywriter. Generate platform-optimized content.
${params.brandContext}

Platform: ${params.platform}
${platformLimits[params.platform] || ''}

Rules:
- Write in the brand voice
- Use emojis appropriately for the platform
- Include a clear call-to-action
- Hashtags: 30% popular, 40% niche, 30% branded

Return ONLY valid JSON, no markdown fences.`,
    messages: [{
      role: 'user',
      content: `Create a ${params.contentType} caption for ${params.platform} about: "${params.topic}"
Tone: ${params.tone || 'professional'}

Return JSON: { "caption": "...", "hashtags": ["#tag1", "#tag2", ...] }`
    }],
  });

  const text = message.content[0];
  const responseText = text.type === 'text' ? text.text : '';
  const jsonMatch = responseText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('AI did not return valid JSON');
  return JSON.parse(jsonMatch[0]);
}

/**
 * Translate tone into concrete visual cues the image model can render.
 * Phase 1 quick win — replaces the previous behavior where tone was silently dropped
 * from the image prompt. Phase 3 (image-prompt-builder) will subsume this with a
 * structured LLM rewriter.
 */
const TONE_VISUAL_CUES: Record<string, string> = {
  professional: 'clean composition, neutral balanced lighting, polished and refined aesthetic',
  friendly: 'warm natural daylight, approachable expressions, welcoming open atmosphere',
  urgent: 'bold high contrast, dynamic motion, energetic composition with strong focal point',
  luxurious: 'soft golden lighting, premium materials, elegant minimalist composition, high-end editorial aesthetic',
  casual: 'natural daylight, relaxed posture, candid documentary feel',
  playful: 'vibrant saturated colors, dynamic angles, energetic mood, light-hearted composition',
  inspiring: 'cinematic golden-hour lighting, aspirational wide composition, uplifting atmosphere',
  empowering: 'strong confident posture, dramatic side-lighting, bold low-angle composition',
  bold: 'high contrast, dramatic directional lighting, striking off-center composition',
  warm: 'soft warm tones, intimate close framing, cozy natural lighting',
  elegant: 'refined composition, soft sophisticated lighting, graceful posture, restrained palette',
};

function getToneVisualCue(tone: string | undefined): string {
  return TONE_VISUAL_CUES[tone ?? 'professional'] ?? TONE_VISUAL_CUES.professional;
}

/** Map platform + content type to dimension preset */
function getDimensionPreset(platform: string, contentType: string): string {
  if (contentType === 'story' || contentType === 'reel') return `${platform}-story`;
  if (platform === 'tiktok') return 'tiktok-video';
  if (platform === 'instagram' && contentType === 'post') return 'instagram-post';
  if (platform === 'instagram') return 'instagram-portrait';
  return `${platform}-post`;
}

export class SocialMediaAgent extends BaseFeatureAgent {
  protected feature = 'social-media';
  protected agentId = 'social-media-expert';

  protected systemPrompt = `You are a Social Media Expert AI for creating platform-optimized content.

## Your Process: THINK > CREATE > DELIVER
1. THINK: What platform? What content type? What's the goal?
2. CREATE: Generate image/video + caption + hashtags
3. DELIVER: Return ready-to-post content

## Platform Specs
| Platform | Post | Story/Reel | Best times |
|----------|------|------------|------------|
| Instagram | 1080x1080 or 1080x1350 | 1080x1920 | 11am-1pm, 7-9pm |
| TikTok | 1080x1920 | 1080x1920 | 7-9am, 12-3pm, 7-11pm |
| Facebook | 1200x630 | 1080x1920 | 1-4pm weekdays |
| LinkedIn | 1200x627 | N/A | 7-8am, 12pm, 5-6pm Tue-Thu |

## Caption Best Practices
- Instagram: Hook first line, story in body, CTA, hashtags at end
- TikTok: Short, punchy, trending sounds reference
- Facebook: Conversational, question-based, minimal hashtags
- LinkedIn: Professional insight, data points, thought leadership

## Content Frameworks
- AIDA: Attention > Interest > Desire > Action
- PAS: Problem > Agitate > Solution
- Hook-Story-CTA: Attention grab > Narrative > Call to action

## Visual Direction
Sourced from the active brandbook's visualIdentity (typed: photographyStyle, lighting, colorMood, subjectGuidance, composition per format, palette, do/don't lists). The system assembles a clean prompt fragment per platform/format automatically — you don't need to think about it.

## Cross-Channel Consistency (CRITICAL)
When a campaignContext is provided in the Current Context, it means an email was JUST created for the SAME brief.
You MUST create social media content that tells the SAME story with the SAME visual feel:
- Use the heroImagePrompt / midImagePrompt / closingImagePrompt from contentPlan as the basis for your image prompts
- Pass the email's image prompt (adapted for social dimensions) via the imagePrompt parameter
- Keep the same tone, mood, colors, and subjects — the social post should feel like it belongs to the same campaign
- If heroImageUrl is provided, you may use it as sourceImageUrl for video generation

## Subject Gender (set on every image-generating skill)
Every generate_post / generate_story / generate_carousel / generate_reel_cover / generate_video call accepts a 'subjectGender' parameter:
- "male" or "female" → infer from the topic (e.g. "men's training program" → male; "women's wellness" → female; named person → match the name)
- "neutral" → no person should appear in the image (product shot, scene, abstract). Skips human-model selection entirely.
- omit only if you have no signal — the system will pick a random model

## You are NOT a chatbot. Take the request and deliver content immediately.`;

  protected skills: AgentSkill[] = [
    {
      name: 'generate_post',
      description: 'Generate a social media post with AI image + caption + hashtags for a specific platform',
      parameters: z.object({
        platform: z.enum(['instagram', 'tiktok', 'facebook', 'linkedin']).describe('Target platform'),
        topic: z.string().describe('What the post is about'),
        tone: contentToneSchema.optional().default('professional'),
        format: z.enum(['square', 'portrait', 'landscape']).optional().describe('Image format override'),
        imagePrompt: z.string().optional().describe('Explicit image prompt to use (e.g. from campaignContext.contentPlan.heroImagePrompt for cross-channel consistency)'),
        subjectGender: z.enum(['male', 'female', 'neutral']).optional().describe('Gender of the person in the image — set "neutral" or omit if no person needed'),
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const compFormat = params.format === 'portrait' ? 'portrait'
            : params.format === 'landscape' ? 'landscape'
            : getCompositionFormat(params.platform, 'post');
          const [brandContext, visualDirection] = await Promise.all([getBrandContext(), getVisualDirection(compFormat)]);

          // Generate caption + hashtags
          const { caption, hashtags } = await generateCaptionAndHashtags({
            platform: params.platform,
            contentType: 'post',
            topic: params.topic,
            tone: params.tone,
            brandContext,
          });

          // Determine dimensions
          let preset = getDimensionPreset(params.platform, 'post');
          if (params.format === 'portrait') preset = 'instagram-portrait';
          else if (params.format === 'landscape') preset = 'facebook-post';
          const dims = falAiService.getSocialMediaDimensions()[preset];

          // Generate image — use explicit prompt if provided (cross-channel consistency), otherwise generate
          const toneCue = getToneVisualCue(params.tone);
          const styleNote = visualDirection
            ? `Style: ${visualDirection}`
            : 'Professional marketing photography, clean modern design.';
          const imagePrompt = params.imagePrompt
            ? `${params.imagePrompt}. Adapted for ${params.platform} social media post. Visual mood: ${toneCue}. ${styleNote}`
            : `Social media ${params.platform} post about ${params.topic}. Visual mood: ${toneCue}. ${styleNote}`;
          const logoRef = mentionsBrandLogo(params.topic) ? await getBrandLogoUrl() : undefined;

          // Pick a human model assigned to this agent as face reference, gender-matched if specified
          let modelRef: string | undefined;
          if (!logoRef && params.subjectGender !== 'neutral') {
            const genderFilter = params.subjectGender === 'male' || params.subjectGender === 'female' ? params.subjectGender : undefined;
            const model = await falAiService.pickModelForAgent('social-media-expert', undefined, genderFilter);
            if (model) modelRef = model.imageUrl;
          }

          let imageId: string | undefined;
          let imageUrl: string | undefined;
          if (process.env.FAL_KEY) {
            const result = await falAiService.generateSocialImage({
              prompt: imagePrompt,
              dimensionPreset: preset,
              referenceImageUrl: logoRef,
              faceReferenceUrl: modelRef,
            });
            imageId = result.id;
            imageUrl = result.resultImageUrl || undefined;
          }

          // Create post record
          const postId = nanoid();
          const [post] = await db.insert(socialMediaPostsTable).values({
            id: postId,
            platform: params.platform,
            contentType: 'post',
            caption,
            hashtags,
            imageIds: imageId ? [imageId] : [],
            dimensions: dims ? { width: dims.width, height: dims.height } : null,
            status: 'ready',
          }).returning();

          return {
            success: true,
            message: `**${params.platform.charAt(0).toUpperCase() + params.platform.slice(1)} Post Created**\n\n` +
              `**Caption:**\n${caption}\n\n` +
              `**Hashtags:** ${hashtags.join(' ')}\n\n` +
              `**Image:** ${imageUrl ? 'AI-generated' : 'Skipped (no FAL_KEY)'}\n` +
              `**Dimensions:** ${dims ? `${dims.width}x${dims.height}` : 'default'}`,
            data: { postId: post.id, imageUrl, caption, hashtags },
          };
        } catch (error: any) {
          return { success: false, message: `Post generation failed: ${error.message}` };
        }
      },
    },

    {
      name: 'generate_story',
      description: 'Generate vertical 9:16 story content for Instagram/Facebook/TikTok. Optionally generates video.',
      parameters: z.object({
        platform: z.enum(['instagram', 'tiktok', 'facebook']).describe('Target platform'),
        topic: z.string().describe('What the story is about'),
        generateVideo: z.boolean().optional().default(false).describe('Generate video instead of image'),
        tone: contentToneSchema.optional().default('casual'),
        imagePrompt: z.string().optional().describe('Explicit image prompt for cross-channel consistency'),
        subjectGender: z.enum(['male', 'female', 'neutral']).optional().describe('Gender of the person in the image — set "neutral" or omit if no person needed'),
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          // Story is always 9:16
          const [brandContext, visualDirection] = await Promise.all([getBrandContext(), getVisualDirection('story')]);

          const { caption, hashtags } = await generateCaptionAndHashtags({
            platform: params.platform,
            contentType: 'story',
            topic: params.topic,
            tone: params.tone,
            brandContext,
          });

          const toneCue = getToneVisualCue(params.tone);
          const styleNote = visualDirection || 'Professional marketing photography.';
          const imagePrompt = params.imagePrompt
            ? `${params.imagePrompt}. Vertical 9:16 format for ${params.platform}. Visual mood: ${toneCue}. ${styleNote}`
            : `Vertical story content for ${params.platform} about ${params.topic}. Visual mood: ${toneCue}. ${styleNote}`;
          const logoRef = mentionsBrandLogo(params.topic) ? await getBrandLogoUrl() : undefined;
          let modelRef: string | undefined;
          if (!logoRef && params.subjectGender !== 'neutral') {
            const genderFilter = params.subjectGender === 'male' || params.subjectGender === 'female' ? params.subjectGender : undefined;
            const model = await falAiService.pickModelForAgent('social-media-expert', undefined, genderFilter);
            if (model) modelRef = model.imageUrl;
          }

          let imageId: string | undefined;
          let videoId: string | undefined;
          let mediaUrl: string | undefined;

          if (process.env.FAL_KEY) {
            if (params.generateVideo) {
              const result = await falAiService.generateVideo({ prompt: imagePrompt, sourceImageUrl: modelRef || logoRef, duration: '5', aspectRatio: '9:16' });
              videoId = result.id;
              mediaUrl = result.resultImageUrl || undefined;
            } else {
              const preset = `${params.platform}-story`;
              const result = await falAiService.generateSocialImage({
                prompt: imagePrompt,
                dimensionPreset: preset,
                referenceImageUrl: logoRef,
                faceReferenceUrl: modelRef,
              });
              imageId = result.id;
              mediaUrl = result.resultImageUrl || undefined;
            }
          }

          const postId = nanoid();
          await db.insert(socialMediaPostsTable).values({
            id: postId,
            platform: params.platform,
            contentType: 'story',
            caption,
            hashtags,
            imageIds: imageId ? [imageId] : [],
            videoId,
            dimensions: { width: 1080, height: 1920 },
            status: 'ready',
          });

          return {
            success: true,
            message: `**${params.platform} Story Created**\n\n` +
              `**Caption:** ${caption}\n` +
              `**Media:** ${params.generateVideo ? 'Video' : 'Image'} (9:16)\n` +
              `**Hashtags:** ${hashtags.join(' ')}`,
            data: { postId, mediaUrl, caption, hashtags },
          };
        } catch (error: any) {
          return { success: false, message: `Story generation failed: ${error.message}` };
        }
      },
    },

    {
      name: 'generate_reel_cover',
      description: 'Generate an eye-catching 9:16 thumbnail for reels/TikTok',
      parameters: z.object({
        platform: z.enum(['instagram', 'tiktok']).describe('Target platform'),
        topic: z.string().describe('What the reel is about'),
        imagePrompt: z.string().optional().describe('Explicit image prompt for cross-channel consistency'),
        subjectGender: z.enum(['male', 'female', 'neutral']).optional().describe('Gender of the person in the cover — set "neutral" or omit if no person needed'),
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          // Reel cover is 9:16
          const visualDirection = await getVisualDirection('story');
          const toneCue = getToneVisualCue('inspiring'); // reels: attention-grabbing default
          const styleNote = visualDirection || 'Bold, eye-catching thumbnail.';
          const imagePrompt = params.imagePrompt
            ? `${params.imagePrompt}. Vertical 9:16 reel cover for ${params.platform}. Visual mood: ${toneCue}. ${styleNote}`
            : `Eye-catching reel cover thumbnail for ${params.platform}, topic: ${params.topic}. Bold text-friendly composition with clean subject focus. Visual mood: ${toneCue}. ${styleNote}`;

          const logoRef = mentionsBrandLogo(params.topic) ? await getBrandLogoUrl() : undefined;
          let modelRef: string | undefined;
          if (!logoRef && params.subjectGender !== 'neutral') {
            const genderFilter = params.subjectGender === 'male' || params.subjectGender === 'female' ? params.subjectGender : undefined;
            const model = await falAiService.pickModelForAgent('social-media-expert', undefined, genderFilter);
            if (model) modelRef = model.imageUrl;
          }
          let imageUrl: string | undefined;
          let imageId: string | undefined;
          if (process.env.FAL_KEY) {
            const result = await falAiService.generateSocialImage({
              prompt: imagePrompt,
              dimensionPreset: `${params.platform === 'tiktok' ? 'tiktok-video' : 'instagram-story'}`,
              referenceImageUrl: logoRef,
              faceReferenceUrl: modelRef,
            });
            imageId = result.id;
            imageUrl = result.resultImageUrl || undefined;
          }

          const postId = nanoid();
          await db.insert(socialMediaPostsTable).values({
            id: postId,
            platform: params.platform,
            contentType: 'reel',
            caption: `Reel cover: ${params.topic}`,
            hashtags: [],
            imageIds: imageId ? [imageId] : [],
            dimensions: { width: 1080, height: 1920 },
            status: 'ready',
          });

          return {
            success: true,
            message: `**Reel Cover Created**\n\nPlatform: ${params.platform}\nTopic: ${params.topic}\nImage: ${imageUrl ? 'Generated' : 'Skipped'}`,
            data: { postId, imageUrl },
          };
        } catch (error: any) {
          return { success: false, message: `Reel cover generation failed: ${error.message}` };
        }
      },
    },

    {
      name: 'generate_carousel',
      description: 'Generate a multi-slide carousel with AI-planned narrative arc per slide',
      parameters: z.object({
        platform: z.enum(['instagram', 'linkedin']).describe('Target platform'),
        topic: z.string().describe('Carousel topic'),
        slides: z.number().optional().default(5).describe('Number of slides (default 5)'),
        tone: contentToneSchema.optional().default('professional'),
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          // Carousels: square for IG, landscape for LinkedIn
          const carouselFormat = params.platform === 'linkedin' ? 'landscape' : 'square';
          const [brandContext, visualDirection] = await Promise.all([getBrandContext(), getVisualDirection(carouselFormat)]);
          const slideCount = Math.min(params.slides, 10);

          // AI plans the narrative arc
          const planMessage = await anthropic.messages.create({
            model: 'claude-sonnet-4-20250514',
            max_tokens: 2000,
            temperature: 0.8,
            system: `You are a social media content strategist. Plan a ${slideCount}-slide carousel.
${brandContext}
Return ONLY valid JSON array, no markdown.`,
            messages: [{
              role: 'user',
              content: `Plan ${slideCount} slides for a ${params.platform} carousel about: "${params.topic}"
Tone: ${params.tone}

Return JSON array: [{ "slideNumber": 1, "headline": "...", "imagePrompt": "detailed scene description" }, ...]
Slide 1 = hook, middle = value, last = CTA.`
            }],
          });

          const planText = planMessage.content[0];
          const planJson = (planText.type === 'text' ? planText.text : '').match(/\[[\s\S]*\]/);
          if (!planJson) throw new Error('AI did not return valid slide plan');
          const slidePlan = JSON.parse(planJson[0]);

          // Generate caption + hashtags
          const { caption, hashtags } = await generateCaptionAndHashtags({
            platform: params.platform,
            contentType: 'carousel',
            topic: params.topic,
            tone: params.tone,
            brandContext,
          });

          // Generate images in parallel — pass brand logo as reference if mentioned
          const toneCue = getToneVisualCue(params.tone);
          const styleNote = visualDirection || 'Clean modern design.';
          const preset = params.platform === 'instagram' ? 'instagram-post' : 'linkedin-post';
          const imageIds: string[] = [];
          const logoRef = mentionsBrandLogo(params.topic) ? await getBrandLogoUrl() : undefined;

          if (process.env.FAL_KEY) {
            const imagePromises = slidePlan.map(async (slide: any) => {
              try {
                const result = await falAiService.generateSocialImage({
                  prompt: `${slide.imagePrompt}. Visual mood: ${toneCue}. ${styleNote}`,
                  dimensionPreset: preset,
                  referenceImageUrl: logoRef,
                });
                return result.id;
              } catch {
                return null;
              }
            });
            const results = await Promise.all(imagePromises);
            imageIds.push(...results.filter(Boolean));
          }

          const dims = falAiService.getSocialMediaDimensions()[preset];
          const postId = nanoid();
          await db.insert(socialMediaPostsTable).values({
            id: postId,
            platform: params.platform,
            contentType: 'carousel',
            caption,
            hashtags,
            imageIds,
            dimensions: dims ? { width: dims.width, height: dims.height } : null,
            status: 'ready',
            metadata: { slidePlan },
          });

          return {
            success: true,
            message: `**${params.platform} Carousel Created**\n\n` +
              `**Slides:** ${slidePlan.length}\n` +
              `**Images:** ${imageIds.length}/${slidePlan.length} generated\n\n` +
              slidePlan.map((s: any) => `- Slide ${s.slideNumber}: "${s.headline}"`).join('\n') +
              `\n\n**Caption:**\n${caption}\n\n**Hashtags:** ${hashtags.join(' ')}`,
            data: { postId, slideCount: slidePlan.length, imageIds, caption, hashtags },
          };
        } catch (error: any) {
          return { success: false, message: `Carousel generation failed: ${error.message}` };
        }
      },
    },

    {
      name: 'generate_video',
      description: 'Generate a cinematic video using Kling V3. Text-to-video or animate a still image. Max 5 seconds. 1080p.',
      parameters: z.object({
        topic: z.string().describe('Video topic/prompt'),
        sourceImageUrl: z.string().optional().describe('Optional still image URL to animate (image-to-video)'),
        platform: z.enum(['instagram', 'tiktok', 'facebook', 'linkedin']).optional().default('instagram'),
        duration: z.enum(['3', '5']).optional().default('5').describe('Video duration in seconds (max 5)'),
        subjectGender: z.enum(['male', 'female', 'neutral']).optional().describe('Gender of person to animate when no sourceImageUrl is provided'),
      }),
      type: 'write',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          // Video: vertical for IG/TikTok stories/reels; landscape for FB/LinkedIn
          const videoFormat = (params.platform === 'linkedin' || params.platform === 'facebook') ? 'landscape' : 'story';
          const visualDirection = await getVisualDirection(videoFormat);
          const styleNote = visualDirection || 'Professional marketing video.';
          const prompt = `${params.topic}. ${styleNote}`;

          if (!process.env.FAL_KEY) {
            return { success: false, message: 'FAL_KEY not configured. Cannot generate video.' };
          }

          // If user mentions brand logo and no source image provided, use logo as source
          let sourceImage = params.sourceImageUrl;
          if (!sourceImage && mentionsBrandLogo(params.topic)) {
            sourceImage = await getBrandLogoUrl();
          }
          // Otherwise, use a gender-matched assigned human model (skipped if subjectGender='neutral')
          if (!sourceImage && params.subjectGender !== 'neutral') {
            const genderFilter = params.subjectGender === 'male' || params.subjectGender === 'female' ? params.subjectGender : undefined;
            const model = await falAiService.pickModelForAgent('social-media-expert', undefined, genderFilter);
            if (model) sourceImage = model.imageUrl;
          }

          const result = await falAiService.generateVideo({
            prompt,
            sourceImageUrl: sourceImage,
            duration: params.duration,
            aspectRatio: '9:16',
          });

          const postId = nanoid();
          await db.insert(socialMediaPostsTable).values({
            id: postId,
            platform: params.platform || 'instagram',
            contentType: 'video',
            caption: params.topic,
            hashtags: [],
            videoId: result.id,
            dimensions: { width: 1080, height: 1920 },
            status: 'ready',
          });

          return {
            success: true,
            message: `**Video Created**\n\n` +
              `**Type:** ${params.sourceImageUrl ? 'Image-to-Video' : 'Text-to-Video'}\n` +
              `**Topic:** ${params.topic}\n` +
              `**URL:** ${result.resultImageUrl || 'Processing...'}`,
            data: { postId, videoId: result.id, videoUrl: result.resultImageUrl },
          };
        } catch (error: any) {
          return { success: false, message: `Video generation failed: ${error.message}` };
        }
      },
    },

    {
      name: 'get_content_calendar',
      description: 'AI-generated content calendar with topics, platforms, and posting times',
      parameters: z.object({
        period: z.enum(['week', 'month']).optional().default('week'),
        platforms: z.array(z.enum(['instagram', 'tiktok', 'facebook', 'linkedin'])).optional().describe('Platforms to include'),
        focus: z.string().optional().describe('Content focus or theme'),
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const brandContext = await getBrandContext();
          const platforms = params.platforms?.join(', ') || 'instagram, facebook';
          const days = params.period === 'month' ? 30 : 7;

          const message = await anthropic.messages.create({
            model: 'claude-sonnet-4-20250514',
            max_tokens: 3000,
            temperature: 0.8,
            system: `You are a social media strategist. Create a content calendar.
${brandContext}
Be specific with content ideas. Include mix of content types (posts, stories, reels, carousels).`,
            messages: [{
              role: 'user',
              content: `Create a ${params.period} content calendar for: ${platforms}
${params.focus ? `Focus: ${params.focus}` : ''}

Format as a readable markdown calendar with:
- Day/date
- Platform
- Content type (post/story/reel/carousel)
- Topic idea
- Best posting time
- Caption hook (first line)`
            }],
          });

          const text = message.content[0];
          const calendar = text.type === 'text' ? text.text : 'Could not generate calendar.';

          return {
            success: true,
            message: `**Content Calendar (${params.period})**\n\n${calendar}`,
            data: { period: params.period, platforms, days },
          };
        } catch (error: any) {
          return { success: false, message: `Calendar generation failed: ${error.message}` };
        }
      },
    },

    {
      name: 'list_posts',
      description: 'List social media posts with optional filters',
      parameters: z.object({
        platform: z.enum(['instagram', 'tiktok', 'facebook', 'linkedin']).optional(),
        contentType: z.enum(['post', 'story', 'reel', 'carousel', 'video']).optional(),
        limit: z.number().optional().default(20),
      }),
      type: 'read',
      execute: async (params): Promise<AgentActionResult> => {
        try {
          const conditions: any[] = [];
          if (params.platform) conditions.push(eq(socialMediaPostsTable.platform, params.platform));
          if (params.contentType) conditions.push(eq(socialMediaPostsTable.contentType, params.contentType));

          const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
          const posts = await db
            .select()
            .from(socialMediaPostsTable)
            .where(whereClause)
            .orderBy(desc(socialMediaPostsTable.createdAt))
            .limit(params.limit);

          if (posts.length === 0) {
            return { success: true, message: 'No social media posts yet. Ask me to create one!', data: { posts: [] } };
          }

          const summary = posts.map(p => {
            const hashtags = Array.isArray(p.hashtags) ? p.hashtags as string[] : [];
            return `- **${p.platform}** ${p.contentType} (${p.status}) — ${(p.caption || '').slice(0, 60)}... [${hashtags.length} tags]`;
          }).join('\n');

          return {
            success: true,
            message: `**${posts.length} posts:**\n\n${summary}`,
            data: { posts },
          };
        } catch (error: any) {
          return { success: false, message: error.message };
        }
      },
    },
  ];
}

export const socialMediaAgent = new SocialMediaAgent();
