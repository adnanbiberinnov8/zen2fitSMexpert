import { objectStorageClient } from "../replit_integrations/object_storage/objectStorage.js";
import { nanoid } from "nanoid";
import { db } from "../db";
import {
  libraryImagesTable,
  imageFoldersTable,
  imageUsageTable,
} from "@shared/pg-schema";
import { eq, and, desc, sql, count, isNull, ilike } from "drizzle-orm";
import type { LibraryImage, ImageFolder, ImageUsage, InsertLibraryImage, InsertImageFolder, InsertImageUsage, ImageUsageEntityType } from "../../shared/email-builder-schema.js";
import { allowedImageTypes, maxImageSizeBytes } from "../../shared/email-builder-schema.js";
import { isExternalS3Configured, uploadToExternalS3 } from "./external-s3-storage.js";

function getBucketName(): string {
  const bucketId = process.env.DEFAULT_OBJECT_STORAGE_BUCKET_ID;
  if (!bucketId) {
    throw new Error("DEFAULT_OBJECT_STORAGE_BUCKET_ID not set. Create a bucket in 'Object Storage' tool.");
  }
  return bucketId;
}

function getBaseUrl(): string {
  if (process.env.APP_URL) {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  if (process.env.RAILWAY_PUBLIC_DOMAIN) {
    return `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`;
  }
  if (process.env.REPLIT_DEV_DOMAIN) {
    return `https://${process.env.REPLIT_DEV_DOMAIN}`;
  }
  if (process.env.REPL_SLUG && process.env.REPL_OWNER) {
    return `https://${process.env.REPL_SLUG}.${process.env.REPL_OWNER}.repl.co`;
  }
  return '';
}

function getFallbackUrl(objectKey: string): string {
  const baseUrl = getBaseUrl();
  return `${baseUrl}/api/image-library/serve/${objectKey}`;
}

function generateStoragePath(originalFileName: string): { objectKey: string; fileName: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const fileId = nanoid(12);
  const ext = originalFileName.split(".").pop()?.toLowerCase() || "png";
  const nameWithoutExt = originalFileName.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9.-]/g, "_").substring(0, 50);
  const fileName = `${fileId}_${nameWithoutExt}.${ext}`;
  const objectKey = `public/email-builder/${year}/${month}/${fileName}`;
  return { objectKey, fileName };
}

function rowToLibraryImage(row: typeof libraryImagesTable.$inferSelect): LibraryImage {
  return {
    id: row.id,
    fileName: row.fileName,
    originalFileName: row.originalFileName || '',
    mimeType: row.mimeType as typeof allowedImageTypes[number],
    fileSize: row.fileSize,
    width: row.width ?? undefined,
    height: row.height ?? undefined,
    altText: row.altText || '',
    folderId: row.folderId,
    storageProvider: row.storageProvider || 's3',
    bucket: row.bucket || '',
    objectKey: row.objectKey || '',
    cdnUrl: row.cdnUrl,
    isDeleted: row.isDeleted ?? false,
    deletedAt: row.deletedAt ?? undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  } as LibraryImage;
}

function rowToImageFolder(row: typeof imageFoldersTable.$inferSelect): ImageFolder {
  return {
    id: row.id,
    name: row.name,
    parentId: row.parentId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  } as ImageFolder;
}

function rowToImageUsage(row: typeof imageUsageTable.$inferSelect): ImageUsage {
  return {
    id: row.id,
    imageId: row.imageId,
    entityType: row.entityType as ImageUsageEntityType,
    entityId: row.entityId,
    fieldPath: row.fieldPath,
    createdAt: row.createdAt,
  } as ImageUsage;
}

export const imageLibraryService = {
  async uploadImage(
    buffer: Buffer,
    originalFileName: string,
    mimeType: string,
    options?: {
      folderId?: string | null;
      altText?: string;
      width?: number;
      height?: number;
    }
  ): Promise<LibraryImage> {
    if (!allowedImageTypes.includes(mimeType as any)) {
      throw new Error(`Invalid file type. Allowed types: ${allowedImageTypes.join(", ")}`);
    }

    if (buffer.length > maxImageSizeBytes) {
      throw new Error(`File too large. Maximum size: ${maxImageSizeBytes / 1024 / 1024}MB`);
    }

    const { objectKey, fileName } = generateStoragePath(originalFileName);

    let cdnUrl: string;
    let storageProvider: string;
    let bucket: string;

    if (isExternalS3Configured()) {
      await uploadToExternalS3(buffer, objectKey, mimeType);
      cdnUrl = getFallbackUrl(objectKey);
      storageProvider = "external-s3";
      bucket = process.env.S3_BUCKET || process.env.AWS_S3_BUCKET_NAME || "";
    } else {
      const bucketName = getBucketName();
      const bucketClient = objectStorageClient.bucket(bucketName);
      const file = bucketClient.file(objectKey);
      await file.save(buffer, {
        contentType: mimeType,
      });
      cdnUrl = getFallbackUrl(objectKey);
      storageProvider = "replit-object-storage";
      bucket = bucketName;
    }

    const id = nanoid();
    const [image] = await db
      .insert(libraryImagesTable)
      .values({
        id,
        fileName,
        originalFileName,
        mimeType: mimeType as typeof allowedImageTypes[number],
        fileSize: buffer.length,
        width: options?.width,
        height: options?.height,
        altText: options?.altText || "",
        folderId: options?.folderId || null,
        storageProvider,
        bucket,
        objectKey,
        cdnUrl,
      })
      .returning();

    return rowToLibraryImage(image);
  },

  async getImages(options?: {
    folderId?: string | null;
    search?: string;
    includeDeleted?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<{ images: LibraryImage[]; total: number }> {
    const conditions = [];

    if (!options?.includeDeleted) {
      conditions.push(eq(libraryImagesTable.isDeleted, false));
    }

    if (options?.folderId !== undefined) {
      if (options.folderId === null) {
        conditions.push(isNull(libraryImagesTable.folderId));
      } else {
        conditions.push(eq(libraryImagesTable.folderId, options.folderId));
      }
    }

    if (options?.search) {
      conditions.push(
        ilike(libraryImagesTable.originalFileName, `%${options.search}%`)
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const [totalResult] = await db
      .select({ count: count() })
      .from(libraryImagesTable)
      .where(whereClause);

    const total = totalResult?.count || 0;

    let query = db
      .select()
      .from(libraryImagesTable)
      .where(whereClause)
      .orderBy(desc(libraryImagesTable.createdAt));

    if (options?.offset) {
      query = query.offset(options.offset) as any;
    }
    if (options?.limit) {
      query = query.limit(options.limit) as any;
    }

    const docs = await query;

    const images = docs.map(rowToLibraryImage);

    return { images, total };
  },

  async getImageById(id: string): Promise<LibraryImage | null> {
    const [doc] = await db
      .select()
      .from(libraryImagesTable)
      .where(eq(libraryImagesTable.id, id))
      .limit(1);

    if (!doc) return null;
    return rowToLibraryImage(doc);
  },

  async updateImage(id: string, updates: { fileName?: string; altText?: string; folderId?: string | null }): Promise<LibraryImage | null> {
    const [doc] = await db
      .update(libraryImagesTable)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(libraryImagesTable.id, id))
      .returning();

    if (!doc) return null;
    return rowToLibraryImage(doc);
  },

  async softDeleteImage(id: string): Promise<{ success: boolean; usageCount: number }> {
    const [usageResult] = await db
      .select({ count: count() })
      .from(imageUsageTable)
      .where(eq(imageUsageTable.imageId, id));

    const usageCount = usageResult?.count || 0;

    if (usageCount > 0) {
      return { success: false, usageCount };
    }

    await db
      .update(libraryImagesTable)
      .set({ isDeleted: true, deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(libraryImagesTable.id, id));

    return { success: true, usageCount: 0 };
  },

  async forceDeleteImage(id: string): Promise<boolean> {
    const [doc] = await db
      .select()
      .from(libraryImagesTable)
      .where(eq(libraryImagesTable.id, id))
      .limit(1);

    if (!doc) return false;

    try {
      const bucketName = getBucketName();
      const bucketObj = objectStorageClient.bucket(bucketName);
      const file = bucketObj.file(doc.objectKey || '');
      await file.delete();
    } catch (error) {
      console.error("Failed to delete from object storage:", error);
    }

    await db.delete(imageUsageTable).where(eq(imageUsageTable.imageId, id));
    await db.delete(libraryImagesTable).where(eq(libraryImagesTable.id, id));

    return true;
  },

  async getFolders(parentId?: string | null): Promise<ImageFolder[]> {
    let whereClause;
    if (parentId !== undefined) {
      if (parentId === null) {
        whereClause = isNull(imageFoldersTable.parentId);
      } else {
        whereClause = eq(imageFoldersTable.parentId, parentId);
      }
    }

    const docs = await db
      .select()
      .from(imageFoldersTable)
      .where(whereClause)
      .orderBy(sql`${imageFoldersTable.name} ASC`);

    return docs.map(rowToImageFolder);
  },

  async createFolder(data: InsertImageFolder): Promise<ImageFolder> {
    const id = nanoid();
    const [doc] = await db
      .insert(imageFoldersTable)
      .values({ id, ...data })
      .returning();

    return rowToImageFolder(doc);
  },

  async updateFolder(id: string, updates: { name?: string; parentId?: string | null }): Promise<ImageFolder | null> {
    const [doc] = await db
      .update(imageFoldersTable)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(imageFoldersTable.id, id))
      .returning();

    if (!doc) return null;
    return rowToImageFolder(doc);
  },

  async deleteFolder(id: string): Promise<{ success: boolean; reason?: string }> {
    const [childResult] = await db
      .select({ count: count() })
      .from(imageFoldersTable)
      .where(eq(imageFoldersTable.parentId, id));

    if ((childResult?.count || 0) > 0) {
      return { success: false, reason: "Folder contains subfolders" };
    }

    const [imageResult] = await db
      .select({ count: count() })
      .from(libraryImagesTable)
      .where(
        and(
          eq(libraryImagesTable.folderId, id),
          eq(libraryImagesTable.isDeleted, false)
        )
      );

    if ((imageResult?.count || 0) > 0) {
      return { success: false, reason: "Folder contains images" };
    }

    await db.delete(imageFoldersTable).where(eq(imageFoldersTable.id, id));
    return { success: true };
  },

  async recordImageUsage(data: InsertImageUsage): Promise<ImageUsage> {
    const conditions = [
      eq(imageUsageTable.imageId, data.imageId),
      eq(imageUsageTable.entityType, data.entityType),
      eq(imageUsageTable.entityId, data.entityId),
    ];
    if (data.fieldPath) {
      conditions.push(eq(imageUsageTable.fieldPath, data.fieldPath));
    }

    const [existing] = await db
      .select()
      .from(imageUsageTable)
      .where(and(...conditions))
      .limit(1);

    if (existing) {
      return rowToImageUsage(existing);
    }

    const id = nanoid();
    const [doc] = await db
      .insert(imageUsageTable)
      .values({ id, ...data })
      .returning();

    return rowToImageUsage(doc);
  },

  async removeImageUsage(imageId: string, entityType: ImageUsageEntityType, entityId: string): Promise<void> {
    await db
      .delete(imageUsageTable)
      .where(
        and(
          eq(imageUsageTable.imageId, imageId),
          eq(imageUsageTable.entityType, entityType),
          eq(imageUsageTable.entityId, entityId)
        )
      );
  },

  async getImageUsage(imageId: string): Promise<ImageUsage[]> {
    const docs = await db
      .select()
      .from(imageUsageTable)
      .where(eq(imageUsageTable.imageId, imageId));

    return docs.map(rowToImageUsage);
  },

  async registerExternalImage(params: {
    cdnUrl: string;
    objectKey: string;
    width?: number;
    height?: number;
    prompt?: string;
    sourceType?: string;
  }): Promise<LibraryImage> {
    // Find or create "AI Generated" folder
    const [existingFolder] = await db
      .select()
      .from(imageFoldersTable)
      .where(eq(imageFoldersTable.name, "AI Generated"))
      .limit(1);

    let folderId: string;
    if (existingFolder) {
      folderId = existingFolder.id;
    } else {
      const id = nanoid();
      const [newFolder] = await db
        .insert(imageFoldersTable)
        .values({ id, name: "AI Generated" })
        .returning();
      folderId = newFolder.id;
    }

    // Check if already registered (by objectKey)
    if (params.objectKey) {
      const [existing] = await db
        .select()
        .from(libraryImagesTable)
        .where(
          and(
            eq(libraryImagesTable.objectKey, params.objectKey),
            eq(libraryImagesTable.isDeleted, false)
          )
        )
        .limit(1);
      if (existing) return rowToLibraryImage(existing);
    }

    const ext = params.objectKey?.split(".").pop() || "jpg";
    const mimeType = ext === "png" ? "image/png" : ext === "mp4" ? "video/mp4" : "image/jpeg";
    const fileName = params.objectKey?.split("/").pop() || `ai-${nanoid(8)}.${ext}`;

    const id = nanoid();
    const [image] = await db
      .insert(libraryImagesTable)
      .values({
        id,
        fileName,
        originalFileName: params.prompt ? params.prompt.slice(0, 80) : fileName,
        mimeType,
        fileSize: 0, // No duplication, pointing to existing S3 object
        width: params.width,
        height: params.height,
        altText: params.prompt || (params.sourceType ? `AI generated (${params.sourceType})` : "AI generated image"),
        folderId,
        storageProvider: "external-s3",
        bucket: process.env.S3_BUCKET || process.env.AWS_S3_BUCKET_NAME || "",
        objectKey: params.objectKey,
        cdnUrl: params.cdnUrl,
      })
      .returning();

    return rowToLibraryImage(image);
  },

  async updateEntityImageUsage(
    entityType: ImageUsageEntityType,
    entityId: string,
    imageUrls: string[]
  ): Promise<void> {
    await db
      .delete(imageUsageTable)
      .where(
        and(
          eq(imageUsageTable.entityType, entityType),
          eq(imageUsageTable.entityId, entityId)
        )
      );

    for (const url of imageUrls) {
      const [image] = await db
        .select()
        .from(libraryImagesTable)
        .where(
          and(
            eq(libraryImagesTable.cdnUrl, url),
            eq(libraryImagesTable.isDeleted, false)
          )
        )
        .limit(1);

      if (image) {
        await this.recordImageUsage({
          imageId: image.id,
          entityType,
          entityId
        });
      }
    }
  }
};
