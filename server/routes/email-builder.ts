import { Router, Request, Response } from "express";
import { emailBuilderService } from "../services/email-builder-service.js";
import { insertEmailModuleSchema, insertEmailTemplateSchema } from "../../shared/email-builder-schema.js";

const router = Router();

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
    res.json(template);
  } catch (error: any) {
    console.error("Error updating template:", error);
    res.status(400).json({ error: error.message });
  }
});

router.delete("/templates/:id", async (req: Request, res: Response) => {
  try {
    const deleted = await emailBuilderService.deleteTemplate(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: "Template not found" });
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
    const html = await emailBuilderService.renderTemplateData(req.body);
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

export default router;
