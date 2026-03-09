import { Router } from "express";
import { db } from "../db";
import { socialMediaPostsTable, generatedImagesTable } from "@shared/pg-schema";
import { eq, desc, and } from "drizzle-orm";
import { falAiService } from "../services/fal-ai-service";
import { emailBuilderService } from "../services/email-builder-service";
import { getBrandContext } from "../services/feature-agents/social-media-agent";
import { brandbookService } from "../services/brandbook-service";
import { nanoid } from "nanoid";
import Anthropic from "@anthropic-ai/sdk";

const router = Router();

// GET /api/social-media/posts - list posts with filters
router.get("/posts", async (req, res) => {
  try {
    const { platform, contentType, limit } = req.query;
    const conditions: any[] = [];

    if (platform && typeof platform === "string") {
      conditions.push(eq(socialMediaPostsTable.platform, platform));
    }
    if (contentType && typeof contentType === "string") {
      conditions.push(eq(socialMediaPostsTable.contentType, contentType));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const posts = await db
      .select()
      .from(socialMediaPostsTable)
      .where(whereClause)
      .orderBy(desc(socialMediaPostsTable.createdAt))
      .limit(Number(limit) || 50);

    // Enrich with image URLs
    const enriched = await Promise.all(
      posts.map(async (post) => {
        const imageIds = Array.isArray(post.imageIds) ? (post.imageIds as string[]) : [];
        let images: any[] = [];
        if (imageIds.length > 0) {
          images = await Promise.all(
            imageIds.map(async (id) => {
              const [img] = await db
                .select()
                .from(generatedImagesTable)
                .where(eq(generatedImagesTable.id, id))
                .limit(1);
              return img || null;
            })
          );
        }

        let video: any = null;
        if (post.videoId) {
          const [v] = await db
            .select()
            .from(generatedImagesTable)
            .where(eq(generatedImagesTable.id, post.videoId))
            .limit(1);
          video = v || null;
        }

        return { ...post, images: images.filter(Boolean), video };
      })
    );

    res.json({ posts: enriched });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/social-media/posts/:id - single post
router.get("/posts/:id", async (req, res) => {
  try {
    const [post] = await db
      .select()
      .from(socialMediaPostsTable)
      .where(eq(socialMediaPostsTable.id, req.params.id))
      .limit(1);

    if (!post) return res.status(404).json({ error: "Post not found" });
    res.json(post);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/social-media/dimensions - dimension presets
router.get("/dimensions", (_req, res) => {
  res.json(falAiService.getSocialMediaDimensions());
});

// DELETE /api/social-media/posts/:id
router.delete("/posts/:id", async (req, res) => {
  try {
    const [post] = await db
      .select()
      .from(socialMediaPostsTable)
      .where(eq(socialMediaPostsTable.id, req.params.id))
      .limit(1);

    if (!post) return res.status(404).json({ error: "Post not found" });

    await db.delete(socialMediaPostsTable).where(eq(socialMediaPostsTable.id, req.params.id));
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/social-media/posts/:id/to-email - create email template from social post
router.post("/posts/:id/to-email", async (req, res) => {
  try {
    const [post] = await db
      .select()
      .from(socialMediaPostsTable)
      .where(eq(socialMediaPostsTable.id, req.params.id))
      .limit(1);

    if (!post) return res.status(404).json({ error: "Post not found" });

    // Get image URL from the post
    let imageUrl: string | null = null;
    const imageIds = Array.isArray(post.imageIds) ? (post.imageIds as string[]) : [];
    if (imageIds.length > 0) {
      const [img] = await db
        .select()
        .from(generatedImagesTable)
        .where(eq(generatedImagesTable.id, imageIds[0]))
        .limit(1);
      if (img?.resultImageUrl) imageUrl = img.resultImageUrl;
    }

    // Use caption + hashtags as context for email content
    const caption = post.caption || "";
    const hashtags = Array.isArray(post.hashtags) ? (post.hashtags as string[]).join(" ") : "";
    const socialContext = `${caption}\n${hashtags}`.trim();

    // Get brand context
    const brandbook = await brandbookService.getActiveBrandbook().catch(() => null);
    const brandColors = {
      primary: '#1E3A5F',
      secondary: '#2A4A70',
      background: '#FFFFFF',
      text: '#333333',
    };
    let brandContext = '';
    if (brandbook) {
      brandContext = brandbookService.getBrandbookPromptContext(brandbook);
      const colors = brandbook.colors as any;
      if (colors?.primary) brandColors.primary = colors.primary;
      if (colors?.secondary) brandColors.secondary = colors.secondary;
      if (colors?.background) brandColors.background = colors.background;
      if (colors?.text) brandColors.text = colors.text;
    }

    // AI: generate email content plan from the social post context
    const anthropic = new Anthropic({
      apiKey: process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY,
    });

    const message = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 3000,
      temperature: 0.7,
      system: `You are an email marketing copywriter. Convert social media post content into a professional email template.
${brandContext}

Given a social media post caption, produce email content that expands on the same message.
The email should be more detailed and structured than the social post while keeping the same topic and tone.

Return ONLY valid JSON, no markdown fences.`,
      messages: [{
        role: 'user',
        content: `Convert this social media post into email content:

"${socialContext}"

Return JSON:
{
  "campaignName": "short template name",
  "subject": "email subject line with {{firstName}} personalization",
  "preheader": "preview text for inbox",
  "heroTitle": "3-8 word headline",
  "heroSubtitle": "supporting subtitle",
  "mainContentHtml": "<p>main email body content expanded from the social post, 2-3 paragraphs with <strong>, <em>, <ul>, <li> tags</p>",
  "ctaText": "call to action button text",
  "ctaUrl": "#"
}`
      }],
    });

    const text = message.content[0];
    const responseText = text.type === 'text' ? text.text : '';
    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('AI did not return valid JSON');
    const plan = JSON.parse(jsonMatch[0]);

    // Get default modules
    const allModules = await emailBuilderService.getModules();
    const findModule = (type: string) => allModules.find((m: any) => m.type === type && m.isDefault);

    const headerModule = findModule('header');
    const heroModule = findModule('hero');
    const textModule = findModule('text');
    const imageModule = findModule('image');
    const buttonModule = findModule('button');
    const spacerModule = findModule('spacer');
    const footerModule = findModule('footer');

    // Assemble template modules
    const templateModules: any[] = [];
    let order = 0;

    // Header
    if (headerModule) {
      templateModules.push({ moduleId: headerModule.id, instanceId: nanoid(), config: {}, order: order++ });
    }

    // Hero with social post image or color fallback
    if (heroModule) {
      const heroConfig: any = {
        showTitle: true,
        titleText: plan.heroTitle,
        showSubtitle: true,
        subtitleText: plan.heroSubtitle,
        showButton: true,
        buttonText: plan.ctaText,
        buttonUrl: plan.ctaUrl || '#',
        backgroundColor: brandColors.primary,
        textColor: brandColors.background,
      };
      if (imageUrl) {
        heroConfig.backgroundMode = 'image';
        heroConfig.heroImage = imageUrl;
      }
      templateModules.push({ moduleId: heroModule.id, instanceId: nanoid(), config: heroConfig, order: order++ });
    }

    // Spacer
    if (spacerModule) {
      templateModules.push({ moduleId: spacerModule.id, instanceId: nanoid(), config: { height: '20px', backgroundColor: brandColors.background }, order: order++ });
    }

    // Main content
    if (textModule && plan.mainContentHtml) {
      templateModules.push({
        moduleId: textModule.id,
        instanceId: nanoid(),
        config: {
          content: plan.mainContentHtml,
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

    // CTA button
    if (buttonModule) {
      templateModules.push({
        moduleId: buttonModule.id,
        instanceId: nanoid(),
        config: {
          text: plan.ctaText,
          url: plan.ctaUrl || '#',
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

    // Spacer + Footer
    if (spacerModule) {
      templateModules.push({ moduleId: spacerModule.id, instanceId: nanoid(), config: { height: '20px', backgroundColor: brandColors.background }, order: order++ });
    }
    if (footerModule) {
      templateModules.push({ moduleId: footerModule.id, instanceId: nanoid(), config: {}, order: order++ });
    }

    // Create the template
    const template = await emailBuilderService.createTemplate({
      name: plan.campaignName || 'From Social Post',
      description: `Created from ${post.platform} ${post.contentType}`,
      subject: plan.subject,
      preheader: plan.preheader,
      modules: templateModules,
      globalConfig: {
        backgroundColor: brandColors.background,
        contentWidth: '600px',
        fontFamily: (brandbook?.fonts as any)?.body || 'Arial, sans-serif',
      },
      status: 'draft',
    });

    res.status(201).json({ success: true, template, templateId: template.id });
  } catch (error: any) {
    console.error("Error creating email from social post:", error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
