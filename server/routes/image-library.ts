import { Router, Request, Response } from "express";
import multer from "multer";
import { imageLibraryService } from "../services/image-library-service.js";
import { insertImageFolderSchema, allowedImageTypes, maxImageSizeBytes } from "../../shared/email-builder-schema.js";
import sizeOf from "image-size";
import { objectStorageClient } from "../replit_integrations/object_storage/objectStorage.js";
import { isExternalS3Configured, getFromExternalS3 } from "../services/external-s3-storage.js";

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxImageSizeBytes },
  fileFilter: (_req, file, cb) => {
    if (allowedImageTypes.includes(file.mimetype as any)) {
      cb(null, true);
    } else {
      cb(new Error(`Invalid file type. Allowed: ${allowedImageTypes.join(", ")}`));
    }
  }
});

router.post("/upload", upload.single("image"), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No image file provided" });
    }

    let width: number | undefined;
    let height: number | undefined;

    try {
      const dimensions = sizeOf(req.file.buffer);
      width = dimensions.width;
      height = dimensions.height;
    } catch (e) {
      console.warn("Could not read image dimensions:", e);
    }

    const image = await imageLibraryService.uploadImage(
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype,
      {
        folderId: req.body.folderId || null,
        altText: req.body.altText || "",
        width,
        height
      }
    );

    res.status(201).json(image);
  } catch (error: any) {
    console.error("Error uploading image:", error);
    res.status(400).json({ error: error.message });
  }
});

router.get("/images", async (req: Request, res: Response) => {
  try {
    const folderId = req.query.folderId as string | undefined;
    const search = req.query.search as string | undefined;
    const limit = req.query.limit ? parseInt(req.query.limit as string) : undefined;
    const offset = req.query.offset ? parseInt(req.query.offset as string) : undefined;
    const includeDeleted = req.query.includeDeleted === "true";

    const result = await imageLibraryService.getImages({
      folderId: folderId === "null" ? null : folderId,
      search,
      limit,
      offset,
      includeDeleted
    });

    res.json(result);
  } catch (error: any) {
    console.error("Error fetching images:", error);
    res.status(500).json({ error: error.message });
  }
});

router.get("/images/:id", async (req: Request, res: Response) => {
  try {
    const image = await imageLibraryService.getImageById(req.params.id);
    if (!image) {
      return res.status(404).json({ error: "Image not found" });
    }
    res.json(image);
  } catch (error: any) {
    console.error("Error fetching image:", error);
    res.status(500).json({ error: error.message });
  }
});

router.patch("/images/:id", async (req: Request, res: Response) => {
  try {
    const updates: { fileName?: string; altText?: string; folderId?: string | null } = {};
    
    if (req.body.fileName !== undefined) updates.fileName = req.body.fileName;
    if (req.body.altText !== undefined) updates.altText = req.body.altText;
    if (req.body.folderId !== undefined) updates.folderId = req.body.folderId;

    const image = await imageLibraryService.updateImage(req.params.id, updates);
    if (!image) {
      return res.status(404).json({ error: "Image not found" });
    }
    res.json(image);
  } catch (error: any) {
    console.error("Error updating image:", error);
    res.status(400).json({ error: error.message });
  }
});

router.delete("/images/:id", async (req: Request, res: Response) => {
  try {
    const force = req.query.force === "true";

    if (force) {
      const deleted = await imageLibraryService.forceDeleteImage(req.params.id);
      if (!deleted) {
        return res.status(404).json({ error: "Image not found" });
      }
      return res.json({ success: true });
    }

    const result = await imageLibraryService.softDeleteImage(req.params.id);
    if (!result.success) {
      return res.status(409).json({ 
        error: "Image is in use", 
        usageCount: result.usageCount,
        message: `This image is used in ${result.usageCount} place(s). Use force=true to delete anyway.`
      });
    }

    res.json({ success: true });
  } catch (error: any) {
    console.error("Error deleting image:", error);
    res.status(500).json({ error: error.message });
  }
});

router.get("/images/:id/usage", async (req: Request, res: Response) => {
  try {
    const usage = await imageLibraryService.getImageUsage(req.params.id);
    res.json(usage);
  } catch (error: any) {
    console.error("Error fetching image usage:", error);
    res.status(500).json({ error: error.message });
  }
});

router.get("/folders", async (req: Request, res: Response) => {
  try {
    const parentId = req.query.parentId as string | undefined;
    const folders = await imageLibraryService.getFolders(
      parentId === "null" ? null : parentId
    );
    res.json(folders);
  } catch (error: any) {
    console.error("Error fetching folders:", error);
    res.status(500).json({ error: error.message });
  }
});

router.post("/folders", async (req: Request, res: Response) => {
  try {
    const validated = insertImageFolderSchema.parse(req.body);
    const folder = await imageLibraryService.createFolder(validated);
    res.status(201).json(folder);
  } catch (error: any) {
    console.error("Error creating folder:", error);
    res.status(400).json({ error: error.message });
  }
});

router.patch("/folders/:id", async (req: Request, res: Response) => {
  try {
    const updates: { name?: string; parentId?: string | null } = {};
    
    if (req.body.name !== undefined) updates.name = req.body.name;
    if (req.body.parentId !== undefined) updates.parentId = req.body.parentId;

    const folder = await imageLibraryService.updateFolder(req.params.id, updates);
    if (!folder) {
      return res.status(404).json({ error: "Folder not found" });
    }
    res.json(folder);
  } catch (error: any) {
    console.error("Error updating folder:", error);
    res.status(400).json({ error: error.message });
  }
});

router.delete("/folders/:id", async (req: Request, res: Response) => {
  try {
    const result = await imageLibraryService.deleteFolder(req.params.id);
    if (!result.success) {
      return res.status(409).json({ error: result.reason });
    }
    res.json({ success: true });
  } catch (error: any) {
    console.error("Error deleting folder:", error);
    res.status(500).json({ error: error.message });
  }
});

router.get("/serve/:objectKey(*)", async (req: Request, res: Response) => {
  try {
    const objectKey = decodeURIComponent(req.params.objectKey);

    // Try external S3 first (Tigris/R2/etc.)
    if (isExternalS3Configured()) {
      const result = await getFromExternalS3(objectKey);
      if (!result) {
        return res.status(404).json({ error: "Image not found" });
      }

      res.set({
        "Content-Type": result.contentType,
        ...(result.contentLength ? { "Content-Length": result.contentLength.toString() } : {}),
        "Cache-Control": "public, max-age=31536000",
      });

      const stream = result.stream as NodeJS.ReadableStream;
      stream.pipe(res);
      return;
    }

    // Fallback to Replit object storage
    const bucketId = process.env.DEFAULT_OBJECT_STORAGE_BUCKET_ID;
    if (!bucketId) {
      return res.status(500).json({ error: "Object storage not configured" });
    }

    const bucket = objectStorageClient.bucket(bucketId);
    const file = bucket.file(objectKey);

    const [exists] = await file.exists();
    if (!exists) {
      return res.status(404).json({ error: "Image not found" });
    }

    const [metadata] = await file.getMetadata();

    res.set({
      "Content-Type": metadata.contentType || "image/png",
      "Content-Length": metadata.size?.toString() || "0",
      "Cache-Control": "public, max-age=31536000",
    });

    const stream = file.createReadStream();
    stream.on("error", (err) => {
      console.error("Stream error:", err);
      if (!res.headersSent) {
        res.status(500).json({ error: "Error streaming image" });
      }
    });
    stream.pipe(res);
  } catch (error: any) {
    console.error("Error serving image:", error);
    if (!res.headersSent) {
      res.status(500).json({ error: error.message });
    }
  }
});

router.get("/storage-config", (_req: Request, res: Response) => {
  res.json({
    provider: isExternalS3Configured() ? "external-s3" : "replit-object-storage",
    hasPublicCdn: isExternalS3Configured(),
    warning: isExternalS3Configured() 
      ? null 
      : "Using Replit object storage with API proxy. Configure S3_ACCESS_KEY, S3_SECRET_KEY, S3_BUCKET, and CDN_BASE_URL for direct public CDN URLs."
  });
});

router.post("/validate-urls", async (req: Request, res: Response) => {
  try {
    const { urls } = req.body as { urls: string[] };
    
    if (!Array.isArray(urls)) {
      return res.status(400).json({ error: "urls must be an array" });
    }

    const issues: { url: string; issue: string }[] = [];
    
    for (const url of urls) {
      if (!url) continue;
      
      if (url.includes("/api/image-library/serve") || url.includes("/api/")) {
        if (!isExternalS3Configured()) {
          issues.push({ 
            url, 
            issue: "API proxy URL detected. This will work but may have reliability issues in emails. Configure external S3/CDN for production use." 
          });
        } else {
          issues.push({ 
            url, 
            issue: "API proxy URL should not be used when external S3/CDN is configured. Re-upload or re-select the image." 
          });
        }
      }
    }

    res.json({ 
      valid: issues.length === 0,
      issues,
      hasExternalCdn: isExternalS3Configured()
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
