import { Router, Request, Response } from "express";
import multer from "multer";
import { excelImportService } from "../services/excel-import-service.js";
import { excelImportConfigSchema } from "../../shared/schema.js";

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
        file.mimetype === 'application/vnd.ms-excel' ||
        file.originalname.endsWith('.xlsx') || file.originalname.endsWith('.xls')) {
      cb(null, true);
    } else {
      cb(new Error('Only Excel files (.xlsx, .xls) are allowed'));
    }
  }
});

// POST /parse - Upload and parse Excel headers
router.post("/parse", upload.single("file"), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No Excel file provided" });
    }

    const result = await excelImportService.parseFile(req.file.buffer);
    res.json(result);
  } catch (error: any) {
    console.error("Error parsing Excel file:", error);
    res.status(400).json({ error: error.message });
  }
});

// POST /start - Start import job
router.post("/start", upload.single("file"), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No Excel file provided" });
    }

    const rawConfig = JSON.parse(req.body.config);
    const config = excelImportConfigSchema.parse(rawConfig);

    const { jobId } = await excelImportService.startImport(config, req.file.buffer);
    res.json({ jobId });
  } catch (error: any) {
    console.error("Error starting Excel import:", error);
    res.status(400).json({ error: error.message });
  }
});

// GET /jobs/:id - Get job status
router.get("/jobs/:id", async (req: Request, res: Response) => {
  try {
    const job = await excelImportService.getJob(req.params.id);
    if (!job) {
      return res.status(404).json({ error: "Import job not found" });
    }
    res.json(job);
  } catch (error: any) {
    console.error("Error fetching import job:", error);
    res.status(500).json({ error: error.message });
  }
});

// POST /jobs/:id/cancel - Cancel import job
router.post("/jobs/:id/cancel", async (req: Request, res: Response) => {
  try {
    await excelImportService.cancelJob(req.params.id);
    res.json({ success: true });
  } catch (error: any) {
    console.error("Error cancelling import job:", error);
    res.status(400).json({ error: error.message });
  }
});

// GET /fields - Get available user fields for mapping
router.get("/fields", async (_req: Request, res: Response) => {
  try {
    const fields = await excelImportService.getAvailableUserFields();
    res.json(fields);
  } catch (error: any) {
    console.error("Error fetching available fields:", error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
