import { Router, Request, Response } from "express";
import { emailBuilderService } from "../services/email-builder-service.js";
import { insertEmailModuleSchema, insertEmailTemplateSchema, SupportedLanguage, supportedLanguages } from "../../shared/email-builder-schema.js";
import { db } from "../db.js";
import { libraryImagesTable, generatedImagesTable, socialMediaPostsTable, emailModulesTable } from "../../shared/pg-schema.js";
import { eq, desc, inArray } from "drizzle-orm";
import { nanoid } from "nanoid";
import { pimService } from "../services/pim-service.js";
import { translateHtmlTemplate, translateToMultipleLanguages } from "../services/translation-service.js";
import { getNecigBaseUrl, isNecigConfigured } from "../services/countdown-service.js";
import { sendGridService } from "../services/sendgrid-service.js";
import { emailTemplatesTable } from "../../shared/pg-schema.js";
import { generateCaptionAndHashtags, getBrandContext } from "../services/feature-agents/social-media-agent.js";
import { buildImagePrompt } from "../services/image-prompt-builder.js";
import { falAiService } from "../services/fal-ai-service.js";

const router = Router();

/**
 * Sync a CDP email template to SendGrid as a Dynamic Template.
 * Creates the SG template on first save, then updates the version on subsequent edits.
 * Runs in background (fire-and-forget) so it doesn't slow down the UI.
 */
async function syncTemplateToSendGrid(template: any, req: Request) {
  if (!sendGridService.isConfigured()) return;

  try {
    let sgTemplateId = template.sendgridTemplateId;
    let sgVersionId = template.sendgridVersionId;

    // 1. Create SendGrid template if doesn't exist yet
    if (!sgTemplateId) {
      const created = await sendGridService.createDynamicTemplate(`CDP: ${template.name}`);
      if (!created) return;
      sgTemplateId = created.templateId;
    }

    // 2. Render the HTML
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.headers['x-forwarded-host'] || req.headers.host || '';
    const baseUrl = `${protocol}://${host}`;

    const htmlContent = await emailBuilderService.renderTemplateData({
      modules: template.modules || [],
      globalConfig: template.globalConfig || { fontFamily: 'Arial, sans-serif', backgroundColor: '#ffffff', contentWidth: '600px' },
      preheader: template.preheader,
      utmConfig: template.utmConfig,
      name: template.name,
    }, undefined, baseUrl);

    // 3. Create or update the version
    const version = await sendGridService.upsertTemplateVersion(sgTemplateId, sgVersionId || null, {
      name: template.name,
      subject: template.subject || '{{subject}}',
      htmlContent,
    });

    if (!version) return;
    sgVersionId = version.versionId;

    // 4. Save the SendGrid IDs back to our DB
    await db.update(emailTemplatesTable)
      .set({
        sendgridTemplateId: sgTemplateId,
        sendgridVersionId: sgVersionId,
      })
      .where(eq(emailTemplatesTable.id, template.id));

    console.log(`[SendGrid Sync] Template "${template.name}" synced → ${sgTemplateId}`);
  } catch (error) {
    console.error('[SendGrid Sync] Failed:', error);
  }
}

router.get("/countdown-config", (_req: Request, res: Response) => {
  res.json({
    configured: isNecigConfigured(),
    baseUrl: getNecigBaseUrl(),
  });
});

router.get("/modules", async (_req: Request, res: Response) => {
  try {
    const modules = await emailBuilderService.getModules();
    res.json(modules);
  } catch (error: any) {
    console.error("Error fetching modules:", error);
    res.status(500).json({ error: error.message });
  }
});

router.get("/modules/:id", async (req: Request, res: Response) => {
  try {
    const module = await emailBuilderService.getModuleById(req.params.id);
    if (!module) {
      return res.status(404).json({ error: "Module not found" });
    }
    res.json(module);
  } catch (error: any) {
    console.error("Error fetching module:", error);
    res.status(500).json({ error: error.message });
  }
});

router.post("/modules", async (req: Request, res: Response) => {
  try {
    const validated = insertEmailModuleSchema.parse(req.body);
    const module = await emailBuilderService.createModule(validated);
    res.status(201).json(module);
  } catch (error: any) {
    console.error("Error creating module:", error);
    res.status(400).json({ error: error.message });
  }
});

router.patch("/modules/:id", async (req: Request, res: Response) => {
  try {
    const module = await emailBuilderService.updateModule(req.params.id, req.body);
    if (!module) {
      return res.status(404).json({ error: "Module not found" });
    }
    res.json(module);
  } catch (error: any) {
    console.error("Error updating module:", error);
    res.status(400).json({ error: error.message });
  }
});

router.delete("/modules/:id", async (req: Request, res: Response) => {
  try {
    const deleted = await emailBuilderService.deleteModule(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: "Module not found" });
    }
    res.json({ success: true });
  } catch (error: any) {
    console.error("Error deleting module:", error);
    res.status(500).json({ error: error.message });
  }
});

router.post("/modules/:id/set-default", async (req: Request, res: Response) => {
  try {
    const module = await emailBuilderService.setModuleAsDefault(req.params.id);
    if (!module) {
      return res.status(404).json({ error: "Module not found" });
    }
    res.json(module);
  } catch (error: any) {
    console.error("Error setting module as default:", error);
    res.status(500).json({ error: error.message });
  }
});

router.get("/templates", async (_req: Request, res: Response) => {
  try {
    const templates = await emailBuilderService.getTemplates();
    res.json(templates);
  } catch (error: any) {
    console.error("Error fetching templates:", error);
    res.status(500).json({ error: error.message });
  }
});

router.get("/templates/:id", async (req: Request, res: Response) => {
  try {
    const template = await emailBuilderService.getTemplateById(req.params.id);
    if (!template) {
      return res.status(404).json({ error: "Template not found" });
    }
    res.json(template);
  } catch (error: any) {
    console.error("Error fetching template:", error);
    res.status(500).json({ error: error.message });
  }
});

router.post("/templates", async (req: Request, res: Response) => {
  try {
    const validated = insertEmailTemplateSchema.parse(req.body);
    const template = await emailBuilderService.createTemplate(validated);

    // Sync to SendGrid in background
    syncTemplateToSendGrid(template, req).catch((err) =>
      console.error("[SendGrid Sync] Error on create:", err)
    );

    res.status(201).json(template);
  } catch (error: any) {
    console.error("Error creating template:", error);
    res.status(400).json({ error: error.message });
  }
});

router.patch("/templates/:id", async (req: Request, res: Response) => {
  try {
    const template = await emailBuilderService.updateTemplate(req.params.id, req.body);
    if (!template) {
      return res.status(404).json({ error: "Template not found" });
    }

    // Sync to SendGrid in background
    syncTemplateToSendGrid(template, req).catch((err) =>
      console.error("[SendGrid Sync] Error on update:", err)
    );

    res.json(template);
  } catch (error: any) {
    console.error("Error updating template:", error);
    res.status(400).json({ error: error.message });
  }
});

router.delete("/templates/:id", async (req: Request, res: Response) => {
  try {
    // Get template first to check for SendGrid ID
    const template = await emailBuilderService.getTemplateById(req.params.id);
    const deleted = await emailBuilderService.deleteTemplate(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: "Template not found" });
    }

    // Delete from SendGrid in background
    if (template?.sendgridTemplateId) {
      sendGridService.deleteDynamicTemplate(template.sendgridTemplateId).catch((err) =>
        console.error("[SendGrid Sync] Error on delete:", err)
      );
    }

    res.json({ success: true });
  } catch (error: any) {
    console.error("Error deleting template:", error);
    res.status(500).json({ error: error.message });
  }
});

router.post("/templates/:id/duplicate", async (req: Request, res: Response) => {
  try {
    const template = await emailBuilderService.duplicateTemplate(req.params.id);
    if (!template) {
      return res.status(404).json({ error: "Template not found" });
    }
    res.status(201).json(template);
  } catch (error: any) {
    console.error("Error duplicating template:", error);
    res.status(500).json({ error: error.message });
  }
});

// Create an Instagram social media post from an email template
router.post("/templates/:id/to-social", async (req: Request, res: Response) => {
  try {
    const template = await emailBuilderService.getTemplateById(req.params.id);
    if (!template) {
      return res.status(404).json({ error: "Template not found" });
    }

    const contentType: "post" | "story" = req.body?.contentType === "story" ? "story" : "post";
    const dimensionPreset = contentType === "story" ? "instagram-story" : "instagram-post";
    const dimensions = contentType === "story" ? { width: 1080, height: 1920 } : { width: 1080, height: 1080 };

    // Resolve modules (same pattern as renderTemplate in email-builder-service.ts)
    const templateModules = template.modules || [];
    const moduleIds = Array.from(new Set(templateModules.map((m: any) => m.moduleId)));
    const modules = moduleIds.length > 0
      ? await db.select().from(emailModulesTable).where(inArray(emailModulesTable.id, moduleIds))
      : [];
    const moduleMap = new Map(modules.map(m => [m.id, m]));

    const sortedModules = [...templateModules].sort((a: any, b: any) => a.order - b.order);

    // Extract primary image by priority
    let primaryImageUrl: string | null = null;
    for (const tm of sortedModules) {
      const mod = moduleMap.get((tm as any).moduleId);
      if (!mod) continue;
      const config: any = { ...(mod.config as any || {}), ...((tm as any).config || {}) };

      if (mod.type === "hero" && config.backgroundMode === "image" && config.heroImage) {
        primaryImageUrl = config.heroImage;
        break;
      }
      if (mod.type === "image" && config.imageUrl) {
        primaryImageUrl = config.imageUrl;
        break;
      }
      if (mod.type === "two-column" && (config.leftImageUrl || config.rightImageUrl)) {
        primaryImageUrl = config.leftImageUrl || config.rightImageUrl;
        break;
      }
      if (mod.type === "products" && Array.isArray(config.pimProducts) && config.pimProducts[0]?.primaryImageUrl) {
        primaryImageUrl = config.pimProducts[0].primaryImageUrl;
        break;
      }
    }

    // Extract text content from all modules
    const textParts: string[] = [];
    if (template.name) textParts.push(template.name);
    if (template.subject) textParts.push(template.subject);
    if (template.description) textParts.push(template.description);

    for (const tm of sortedModules) {
      const mod = moduleMap.get((tm as any).moduleId);
      if (!mod) continue;
      const config: any = { ...(mod.config as any || {}), ...((tm as any).config || {}) };

      if (mod.type === "hero") {
        if (config.titleText) textParts.push(config.titleText);
        if (config.subtitleText) textParts.push(config.subtitleText);
      } else if (mod.type === "text" && config.content) {
        textParts.push(config.content.replace(/<[^>]+>/g, " ").trim());
      } else if (mod.type === "two-column") {
        if (config.leftContent) textParts.push(config.leftContent.replace(/<[^>]+>/g, " ").trim());
        if (config.rightContent) textParts.push(config.rightContent.replace(/<[^>]+>/g, " ").trim());
      } else if (mod.type === "products" && Array.isArray(config.pimProducts)) {
        for (const p of config.pimProducts) {
          if (p.name) textParts.push(p.name);
        }
      } else if (mod.type === "button" && (config.text || config.buttonText)) {
        textParts.push(config.text || config.buttonText);
      }
    }

    const combinedText = textParts.filter(Boolean).join(". ");

    // Resolve relative image URLs to absolute
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.headers['x-forwarded-host'] || req.headers.host || '';
    const baseUrl = `${protocol}://${host}`;
    if (primaryImageUrl && primaryImageUrl.startsWith("/")) {
      primaryImageUrl = `${baseUrl}${primaryImageUrl}`;
    }

    // Create image record in generatedImagesTable if we found an image
    let imageId: string | null = null;
    if (primaryImageUrl && (primaryImageUrl.startsWith("http") || primaryImageUrl.startsWith("/"))) {
      const [imageRecord] = await db.insert(generatedImagesTable).values({
        type: "email-template-extract",
        status: "completed",
        sourceImageUrl: primaryImageUrl,
        resultImageUrl: primaryImageUrl,
        prompt: `Extracted from email template: ${template.name}`,
        parameters: { templateId: template.id },
      }).returning();
      imageId = imageRecord.id;
    }

    // AI image generation fallback when no image in template
    if (!primaryImageUrl && process.env.FAL_KEY) {
      try {
        let faceRef: string | undefined;
        const model = await falAiService.pickModelForAgent('social-media-expert');
        if (model) faceRef = model.imageUrl;

        const built = await buildImagePrompt({
          intent: combinedText.slice(0, 300),
          platform: 'instagram',
          format: 'square',
          contentType: contentType === 'story' ? 'story' : 'post',
          faceReferenceUrl: faceRef,
        });

        const result = await falAiService.generateSocialImage({
          prompt: built.prompt,
          dimensionPreset,
          faceReferenceUrl: built.faceReferenceUrl,
          negativePrompt: built.negatives,
          plan: built.plan,
        });

        imageId = result.id;
        primaryImageUrl = result.resultImageUrl;
      } catch (err) {
        console.error("[Social] AI image generation failed, proceeding without image:", err);
      }
    }

    // Generate AI caption or fall back to template subject
    let caption = template.subject || template.name;
    let hashtags: string[] = [];
    try {
      const brandContext = await getBrandContext();
      const result = await generateCaptionAndHashtags({
        platform: "instagram",
        contentType,
        topic: combinedText,
        tone: "professional",
        brandContext,
      });
      caption = result.caption;
      hashtags = result.hashtags;
    } catch (err) {
      console.error("[Social] AI caption generation failed, using template subject:", err);
    }

    // Create social media post
    const [post] = await db.insert(socialMediaPostsTable).values({
      platform: "instagram",
      contentType,
      caption,
      hashtags,
      imageIds: imageId ? [imageId] : [],
      dimensions,
      status: "ready",
      metadata: { sourceType: "email-template", sourceTemplateId: template.id, sourceTemplateName: template.name },
    }).returning();

    res.status(201).json({ success: true, post, imageUrl: primaryImageUrl });
  } catch (error: any) {
    console.error("Error creating social post from template:", error);
    res.status(500).json({ error: error.message });
  }
});

// Detach a language version - creates independent copy of modules for that language
router.post("/templates/:id/detach-language", async (req: Request, res: Response) => {
  try {
    const { language } = req.body;
    if (!language) {
      return res.status(400).json({ error: "Language is required" });
    }
    const template = await emailBuilderService.detachLanguageVersion(req.params.id, language);
    if (!template) {
      return res.status(404).json({ error: "Template not found" });
    }
    res.json(template);
  } catch (error: any) {
    console.error("Error detaching language:", error);
    res.status(500).json({ error: error.message });
  }
});

// Attach a language version back - removes independent copy, uses default modules
router.post("/templates/:id/attach-language", async (req: Request, res: Response) => {
  try {
    const { language } = req.body;
    if (!language) {
      return res.status(400).json({ error: "Language is required" });
    }
    const template = await emailBuilderService.attachLanguageVersion(req.params.id, language);
    if (!template) {
      return res.status(404).json({ error: "Template not found" });
    }
    res.json(template);
  } catch (error: any) {
    console.error("Error attaching language:", error);
    res.status(500).json({ error: error.message });
  }
});

// Update modules for a specific language version
router.patch("/templates/:id/language/:lang/modules", async (req: Request, res: Response) => {
  try {
    const { id, lang } = req.params;
    const { modules, subject, preheader } = req.body;
    console.log(`[SAVE-API] Saving ${modules?.length} modules for language ${lang}`);
    const template = await emailBuilderService.updateLanguageModules(id, lang, modules, subject, preheader);
    if (!template) {
      return res.status(404).json({ error: "Template not found" });
    }
    // Log what's in the returned template
    const langVersion = (template.languageVersions as any)?.get?.(lang) || (template.languageVersions as any)?.[lang];
    console.log(`[SAVE-API] Saved. langVersion has ${langVersion?.modules?.length} modules`);
    res.json(template);
  } catch (error: any) {
    console.error("Error updating language modules:", error);
    res.status(500).json({ error: error.message });
  }
});

router.get("/templates/:id/render", async (req: Request, res: Response) => {
  try {
    const html = await emailBuilderService.renderTemplate(req.params.id);
    res.type('html').send(html);
  } catch (error: any) {
    console.error("Error rendering template:", error);
    res.status(500).json({ error: error.message });
  }
});

router.post("/templates/preview", async (req: Request, res: Response) => {
  try {
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const host = req.headers['x-forwarded-host'] || req.headers.host || '';
    const baseUrl = `${protocol}://${host}`;
    const html = await emailBuilderService.renderTemplateData(req.body, undefined, baseUrl);
    res.type('html').send(html);
  } catch (error: any) {
    console.error("Error rendering preview:", error);
    res.status(500).json({ error: error.message });
  }
});

router.get("/templates/:id/links", async (req: Request, res: Response) => {
  try {
    const links = await emailBuilderService.getTemplateLinks(req.params.id);
    res.json(links);
  } catch (error: any) {
    console.error("Error extracting links:", error);
    res.status(500).json({ error: error.message });
  }
});

router.get("/products", async (_req: Request, res: Response) => {
  try {
    const products = emailBuilderService.getDummyProducts();
    res.json(products);
  } catch (error: any) {
    console.error("Error fetching products:", error);
    res.status(500).json({ error: error.message });
  }
});

router.post("/seed-defaults", async (_req: Request, res: Response) => {
  try {
    await emailBuilderService.seedDefaultModules();
    res.json({ success: true, message: "Default modules seeded" });
  } catch (error: any) {
    console.error("Error seeding defaults:", error);
    res.status(500).json({ error: error.message });
  }
});

router.post("/images/upload", async (req: Request, res: Response) => {
  try {
    const { filename, data, mimeType } = req.body;
    
    if (!data || !mimeType) {
      return res.status(400).json({ error: "Missing image data or mimeType" });
    }

    const base64Data = data.replace(/^data:image\/\w+;base64,/, '');
    const size = Buffer.from(base64Data, 'base64').length;
    
    if (size > 5 * 1024 * 1024) {
      return res.status(400).json({ error: "Image size exceeds 5MB limit" });
    }

    const imageId = nanoid();
    const [image] = await db.insert(libraryImagesTable).values({
      id: imageId,
      fileName: filename || `image-${imageId}`,
      mimeType,
      fileSize: size,
      cdnUrl: data, // Store base64 data URI in cdnUrl
    }).returning();

    res.status(201).json({
      id: image.id,
      url: `/api/email-builder/images/${image.id}`,
      filename: image.fileName,
      size: image.fileSize
    });
  } catch (error: any) {
    console.error("Error uploading image:", error);
    res.status(500).json({ error: error.message });
  }
});

router.get("/images/:id", async (req: Request, res: Response) => {
  try {
    const [image] = await db.select().from(libraryImagesTable).where(eq(libraryImagesTable.id, req.params.id)).limit(1);
    if (!image) {
      return res.status(404).json({ error: "Image not found" });
    }

    const base64Data = (image.cdnUrl || '').replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(base64Data, 'base64');

    res.set({
      'Content-Type': image.mimeType,
      'Content-Length': buffer.length,
      'Cache-Control': 'public, max-age=31536000'
    });
    res.send(buffer);
  } catch (error: any) {
    console.error("Error retrieving image:", error);
    res.status(500).json({ error: error.message });
  }
});

router.get("/images", async (_req: Request, res: Response) => {
  try {
    const images = await db.select({
      id: libraryImagesTable.id,
      fileName: libraryImagesTable.fileName,
      fileSize: libraryImagesTable.fileSize,
      createdAt: libraryImagesTable.createdAt,
    }).from(libraryImagesTable)
      .orderBy(desc(libraryImagesTable.createdAt))
      .limit(50);

    res.json(images.map(img => ({
      id: img.id,
      url: `/api/email-builder/images/${img.id}`,
      filename: img.fileName,
      size: img.fileSize,
      createdAt: img.createdAt
    })));
  } catch (error: any) {
    console.error("Error fetching images:", error);
    res.status(500).json({ error: error.message });
  }
});

router.delete("/images/:id", async (req: Request, res: Response) => {
  try {
    const [result] = await db.delete(libraryImagesTable).where(eq(libraryImagesTable.id, req.params.id)).returning();
    if (!result) {
      return res.status(404).json({ error: "Image not found" });
    }
    res.json({ success: true });
  } catch (error: any) {
    console.error("Error deleting image:", error);
    res.status(500).json({ error: error.message });
  }
});

router.get("/pim/health", async (_req: Request, res: Response) => {
  try {
    const result = await pimService.healthCheck();
    res.json(result);
  } catch (error: any) {
    console.error("PIM health check error:", error);
    res.status(500).json({ error: error.message });
  }
});

router.get("/pim/categories", async (_req: Request, res: Response) => {
  try {
    const categories = await pimService.getCategories();
    res.json(categories);
  } catch (error: any) {
    console.error("Error fetching PIM categories:", error);
    res.status(500).json({ error: error.message });
  }
});

router.get("/pim/search", async (req: Request, res: Response) => {
  try {
    const { query, category, gender, limit } = req.query;
    const products = await pimService.searchProducts({
      query: query as string,
      category: category as string,
      gender: gender as string,
      limit: limit ? parseInt(limit as string) : 20,
    });
    res.json(products);
  } catch (error: any) {
    console.error("Error searching PIM products:", error);
    res.status(500).json({ error: error.message });
  }
});

router.get("/pim/product/:sku", async (req: Request, res: Response) => {
  try {
    const { sku } = req.params;
    const { country } = req.query;
    const product = await pimService.getProductWithStock(sku, (country as string) || "SI");
    res.json(product);
  } catch (error: any) {
    console.error("Error fetching PIM product:", error);
    res.status(500).json({ error: error.message });
  }
});

router.post("/pim/products", async (req: Request, res: Response) => {
  try {
    const { skus, country } = req.body;
    if (!skus || !Array.isArray(skus)) {
      return res.status(400).json({ error: "skus array is required" });
    }
    console.log(`🔍 PIM lookup: ${skus.length} SKUs requested:`, skus);
    const products = await pimService.getMultipleProductsWithStock(skus, country || "SI");
    console.log(`✅ PIM returned ${products.length} products for ${skus.length} SKUs`);
    res.json(products);
  } catch (error: any) {
    console.error("Error fetching multiple PIM products:", error);
    res.status(500).json({ error: error.message });
  }
});

router.post("/translate-template", async (req: Request, res: Response) => {
  try {
    const { modules, targetLanguages, sourceLanguage = "sl" } = req.body;
    
    if (!modules || !Array.isArray(modules) || modules.length === 0) {
      return res.status(400).json({ error: "modules array is required" });
    }
    if (!targetLanguages || !Array.isArray(targetLanguages) || targetLanguages.length === 0) {
      return res.status(400).json({ error: "targetLanguages array is required" });
    }

    const results: Record<string, Record<string, { htmlTemplate: string }>> = {};
    
    for (const moduleData of modules) {
      const { moduleId, type, config } = moduleData;
      
      const renderedHtml = emailBuilderService.renderModuleHtml(type, config || {});
      
      if (!renderedHtml || renderedHtml.trim() === "") {
        continue;
      }

      results[moduleId] = {};
      
      for (const targetLang of targetLanguages) {
        if (!supportedLanguages.includes(targetLang)) continue;
        
        try {
          const translatedHtml = await translateHtmlTemplate(
            renderedHtml,
            sourceLanguage as SupportedLanguage,
            targetLang as SupportedLanguage
          );
          results[moduleId][targetLang] = { htmlTemplate: translatedHtml };
        } catch (err) {
          console.error(`Failed to translate module ${moduleId} to ${targetLang}:`, err);
          results[moduleId][targetLang] = { htmlTemplate: renderedHtml };
        }
      }
    }
    
    res.json({ translations: results });
  } catch (error: any) {
    console.error("Error translating template:", error);
    res.status(500).json({ error: error.message });
  }
});

router.post("/translate", async (req: Request, res: Response) => {
  try {
    const { htmlContent, sourceLanguage, targetLanguage } = req.body;
    
    if (!htmlContent) {
      return res.status(400).json({ error: "htmlContent is required" });
    }
    if (!sourceLanguage || !supportedLanguages.includes(sourceLanguage)) {
      return res.status(400).json({ error: "Valid sourceLanguage is required" });
    }
    if (!targetLanguage || !supportedLanguages.includes(targetLanguage)) {
      return res.status(400).json({ error: "Valid targetLanguage is required" });
    }
    
    console.log(`🌐 Translating from ${sourceLanguage} to ${targetLanguage}`);
    const translated = await translateHtmlTemplate(
      htmlContent,
      sourceLanguage as SupportedLanguage,
      targetLanguage as SupportedLanguage
    );
    
    res.json({ translated });
  } catch (error: any) {
    console.error("Error translating content:", error);
    res.status(500).json({ error: error.message });
  }
});

router.post("/translate-all", async (req: Request, res: Response) => {
  try {
    const { htmlContent, sourceLanguage } = req.body;
    
    if (!htmlContent) {
      return res.status(400).json({ error: "htmlContent is required" });
    }
    if (!sourceLanguage || !supportedLanguages.includes(sourceLanguage)) {
      return res.status(400).json({ error: "Valid sourceLanguage is required" });
    }
    
    const targetLanguages = supportedLanguages.filter(lang => lang !== sourceLanguage);
    
    console.log(`🌐 Translating from ${sourceLanguage} to ${targetLanguages.length} languages`);
    const translations = await translateToMultipleLanguages(
      htmlContent,
      sourceLanguage as SupportedLanguage,
      targetLanguages as SupportedLanguage[]
    );
    
    res.json({ translations });
  } catch (error: any) {
    console.error("Error translating to all languages:", error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
