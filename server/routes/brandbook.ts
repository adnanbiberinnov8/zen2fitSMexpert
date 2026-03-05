import { Router } from "express";
import { brandbookService } from "../services/brandbook-service";
import multer from "multer";
import { isExternalS3Configured, uploadToExternalS3 } from "../services/external-s3-storage";
import { nanoid } from "nanoid";

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

// GET active brandbook (auto-creates default if none exists)
router.get("/", async (_req, res) => {
  try {
    let brandbook = await brandbookService.getActiveBrandbook();
    if (!brandbook) {
      // Auto-seed so the page always has data
      await brandbookService.seedDefaultBrandbook();
      brandbook = await brandbookService.getActiveBrandbook();
    }
    res.json({ success: true, data: brandbook ?? null });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET all brandbooks
router.get("/all", async (_req, res) => {
  try {
    const brandbooks = await brandbookService.getAllBrandbooks();
    res.json({ success: true, data: brandbooks });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST create new brandbook
router.post("/", async (req, res) => {
  try {
    const brandbook = await brandbookService.createBrandbook(req.body);
    res.status(201).json({ success: true, data: brandbook });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT full update
router.put("/:id", async (req, res) => {
  try {
    const brandbook = await brandbookService.updateBrandbook(req.params.id, req.body);
    if (!brandbook) return res.status(404).json({ error: "Brandbook not found" });
    res.json({ success: true, data: brandbook });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH colors
router.patch("/:id/colors", async (req, res) => {
  try {
    const existing = await brandbookService.getBrandbookById(req.params.id);
    if (!existing) return res.status(404).json({ error: "Brandbook not found" });
    const colors = { ...(existing.colors as Record<string, string>), ...req.body };
    const brandbook = await brandbookService.updateBrandbook(req.params.id, { colors });
    res.json({ success: true, data: brandbook });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH fonts
router.patch("/:id/fonts", async (req, res) => {
  try {
    const existing = await brandbookService.getBrandbookById(req.params.id);
    if (!existing) return res.status(404).json({ error: "Brandbook not found" });
    const fonts = { ...(existing.fonts as Record<string, string>), ...req.body };
    const brandbook = await brandbookService.updateBrandbook(req.params.id, { fonts });
    res.json({ success: true, data: brandbook });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH brand voice
router.patch("/:id/brand-voice", async (req, res) => {
  try {
    const existing = await brandbookService.getBrandbookById(req.params.id);
    if (!existing) return res.status(404).json({ error: "Brandbook not found" });
    const brandVoice = { ...(existing.brandVoice as Record<string, any>), ...req.body };
    const brandbook = await brandbookService.updateBrandbook(req.params.id, { brandVoice });
    res.json({ success: true, data: brandbook });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH logos (with file upload)
router.patch("/:id/logos", upload.single("logo"), async (req, res) => {
  try {
    const existing = await brandbookService.getBrandbookById(req.params.id);
    if (!existing) return res.status(404).json({ error: "Brandbook not found" });

    const logos = { ...(existing.logos as Record<string, string>) };

    if (req.file && isExternalS3Configured()) {
      const ext = req.file.originalname.split(".").pop()?.toLowerCase() || "png";
      const objectKey = `public/brandbook/${nanoid(12)}.${ext}`;
      const result = await uploadToExternalS3(req.file.buffer, objectKey, req.file.mimetype);
      const logoType = req.body.logoType || "primary";
      logos[logoType] = result.cdnUrl;
    } else if (req.body.logoUrl) {
      const logoType = req.body.logoType || "primary";
      logos[logoType] = req.body.logoUrl;
    }

    const brandbook = await brandbookService.updateBrandbook(req.params.id, { logos });
    res.json({ success: true, data: brandbook });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
