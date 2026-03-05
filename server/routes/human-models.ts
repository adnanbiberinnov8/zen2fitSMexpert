import { Router } from "express";
import multer from "multer";
import { humanModelService } from "../services/human-model-service";
import sizeOf from "image-size";

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Invalid file type. Allowed: JPEG, PNG, WebP"));
    }
  },
});

// GET list models
router.get("/", async (req, res) => {
  try {
    const filters: any = {};
    if (req.query.gender) filters.gender = req.query.gender as string;
    if (req.query.active !== undefined) filters.isActive = req.query.active === "true";
    const models = await humanModelService.listModels(filters);
    res.json({ success: true, data: models });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST upload model
router.post("/upload", upload.single("image"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No image file provided" });

    let width: number | undefined;
    let height: number | undefined;
    try {
      const dims = sizeOf(req.file.buffer);
      width = dims.width;
      height = dims.height;
    } catch (e) {}

    const model = await humanModelService.uploadModel(
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype,
      {
        name: req.body.name || req.file.originalname,
        gender: req.body.gender || "unisex",
        garmentType: req.body.garmentType || "upper",
        tags: req.body.tags ? JSON.parse(req.body.tags) : [],
      }
    );

    // Update dimensions if available
    if (width && height) {
      await humanModelService.updateModel(model.id, { width, height });
    }

    res.status(201).json({ success: true, data: model });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// PATCH update model
router.patch("/:id", async (req, res) => {
  try {
    const allowed = ["name", "gender", "garmentType", "isActive", "tags"];
    const updates: Record<string, any> = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }
    const model = await humanModelService.updateModel(req.params.id, updates);
    if (!model) return res.status(404).json({ error: "Model not found" });
    res.json({ success: true, data: model });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE soft delete model
router.delete("/:id", async (req, res) => {
  try {
    const model = await humanModelService.deleteModel(req.params.id);
    if (!model) return res.status(404).json({ error: "Model not found" });
    res.json({ success: true, data: model });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
