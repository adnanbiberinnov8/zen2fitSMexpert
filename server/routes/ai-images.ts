import { Router } from "express";
import { falAiService } from "../services/fal-ai-service";
import { humanModelService } from "../services/human-model-service";

const router = Router();

// POST virtual try-on
router.post("/virtual-tryon", async (req, res) => {
  try {
    const { humanModelId, garmentImageUrl, garmentType } = req.body;

    if (!humanModelId || !garmentImageUrl) {
      return res.status(400).json({ error: "humanModelId and garmentImageUrl are required" });
    }

    const humanModel = await humanModelService.getModel(humanModelId);
    if (!humanModel) {
      return res.status(404).json({ error: "Human model not found" });
    }

    const result = await falAiService.virtualTryOn({
      humanImageUrl: humanModel.imageUrl,
      garmentImageUrl,
      garmentType: garmentType || humanModel.garmentType as any,
    });

    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST scene generation
router.post("/scene-generation", async (req, res) => {
  try {
    const { productImageUrl, scenePreset, prompt } = req.body;

    if (!productImageUrl) {
      return res.status(400).json({ error: "productImageUrl is required" });
    }

    const result = await falAiService.generateScene({
      productImageUrl,
      scenePreset,
      prompt,
    });

    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST generate image
router.post("/generate-image", async (req, res) => {
  try {
    const { prompt, referenceImageUrl, width, height } = req.body;

    if (!prompt) {
      return res.status(400).json({ error: "prompt is required" });
    }

    const result = await falAiService.generateImage({
      prompt,
      referenceImageUrl,
      width,
      height,
    });

    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET generated image by ID
router.get("/generated/:id", async (req, res) => {
  try {
    const image = await falAiService.getGeneratedImage(req.params.id);
    if (!image) return res.status(404).json({ error: "Generated image not found" });
    res.json({ success: true, data: image });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET list generated images
router.get("/generated", async (req, res) => {
  try {
    const filters: any = {};
    if (req.query.type) filters.type = req.query.type as string;
    if (req.query.status) filters.status = req.query.status as string;
    if (req.query.limit) filters.limit = parseInt(req.query.limit as string);
    const images = await falAiService.listGeneratedImages(filters);
    res.json({ success: true, data: images });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET scene presets
router.get("/scene-presets", (_req, res) => {
  res.json({ success: true, data: falAiService.getScenePresets() });
});

export default router;
