import { objectStorageClient } from "../replit_integrations/object_storage/objectStorage.js";
import { nanoid } from "nanoid";
import { LibraryImageModel, ImageFolderModel, ImageUsageModel } from "../models/ImageLibrary.js";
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
  return `${baseUrl}/api/image-library/serve/${encodeURIComponent(objectKey)}`;
}

function generateStoragePath(originalFileName: string): { objectKey: string; fileName: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const fileId = nanoid(12);
  const ext = originalFileName.split(".").pop()?.toLowerCase() || "png";
  const sanitizedName = originalFileName.replace(/[^a-zA-Z0-9.-]/g, "_").substring(0, 50);
  const fileName = `${fileId}_${sanitizedName}`;
  const objectKey = `public/email-builder/${year}/${month}/${fileName}`;
  return { objectKey, fileName };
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
      const result = await uploadToExternalS3(buffer, objectKey, mimeType);
      cdnUrl = result.cdnUrl;
      storageProvider = "external-s3";
      bucket = process.env.S3_BUCKET || "";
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

    const imageData: InsertLibraryImage & { id?: string } = {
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
      cdnUrl
    };

    const id = nanoid();
    const image = await LibraryImageModel.create({ _id: id, ...imageData });
    
    return {
      id: image._id,
      fileName: image.fileName,
      originalFileName: image.originalFileName,
      mimeType: image.mimeType as typeof allowedImageTypes[number],
      fileSize: image.fileSize,
      width: image.width,
      height: image.height,
      altText: image.altText,
      folderId: image.folderId,
      storageProvider: image.storageProvider,
      bucket: image.bucket,
      objectKey: image.objectKey,
      cdnUrl: image.cdnUrl,
      isDeleted: image.isDeleted,
      deletedAt: image.deletedAt,
      createdAt: image.createdAt,
      updatedAt: image.updatedAt
    } as LibraryImage;
  },

  async getImages(options?: {
    folderId?: string | null;
    search?: string;
    includeDeleted?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<{ images: LibraryImage[]; total: number }> {
    const query: any = {};
    
    if (!options?.includeDeleted) {
      query.isDeleted = false;
    }

    if (options?.folderId !== undefined) {
      query.folderId = options.folderId;
    }

    if (options?.search) {
      query.$text = { $search: options.search };
    }

    const total = await LibraryImageModel.countDocuments(query);
    
    let cursor = LibraryImageModel.find(query).sort({ createdAt: -1 });
    
    if (options?.offset) {
      cursor = cursor.skip(options.offset);
    }
    if (options?.limit) {
      cursor = cursor.limit(options.limit);
    }

    const docs = await cursor.exec();

    const images = docs.map(doc => ({
      id: doc._id,
      fileName: doc.fileName,
      originalFileName: doc.originalFileName,
      mimeType: doc.mimeType as typeof allowedImageTypes[number],
      fileSize: doc.fileSize,
      width: doc.width,
      height: doc.height,
      altText: doc.altText,
      folderId: doc.folderId,
      storageProvider: doc.storageProvider,
      bucket: doc.bucket,
      objectKey: doc.objectKey,
      cdnUrl: doc.cdnUrl,
      isDeleted: doc.isDeleted,
      deletedAt: doc.deletedAt,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt
    })) as LibraryImage[];

    return { images, total };
  },

  async getImageById(id: string): Promise<LibraryImage | null> {
    const doc = await LibraryImageModel.findById(id);
    if (!doc) return null;

    return {
      id: doc._id,
      fileName: doc.fileName,
      originalFileName: doc.originalFileName,
      mimeType: doc.mimeType as typeof allowedImageTypes[number],
      fileSize: doc.fileSize,
      width: doc.width,
      height: doc.height,
      altText: doc.altText,
      folderId: doc.folderId,
      storageProvider: doc.storageProvider,
      bucket: doc.bucket,
      objectKey: doc.objectKey,
      cdnUrl: doc.cdnUrl,
      isDeleted: doc.isDeleted,
      deletedAt: doc.deletedAt,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt
    } as LibraryImage;
  },

  async updateImage(id: string, updates: { fileName?: string; altText?: string; folderId?: string | null }): Promise<LibraryImage | null> {
    const doc = await LibraryImageModel.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true }
    );
    if (!doc) return null;

    return {
      id: doc._id,
      fileName: doc.fileName,
      originalFileName: doc.originalFileName,
      mimeType: doc.mimeType as typeof allowedImageTypes[number],
      fileSize: doc.fileSize,
      width: doc.width,
      height: doc.height,
      altText: doc.altText,
      folderId: doc.folderId,
      storageProvider: doc.storageProvider,
      bucket: doc.bucket,
      objectKey: doc.objectKey,
      cdnUrl: doc.cdnUrl,
      isDeleted: doc.isDeleted,
      deletedAt: doc.deletedAt,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt
    } as LibraryImage;
  },

  async softDeleteImage(id: string): Promise<{ success: boolean; usageCount: number }> {
    const usageCount = await ImageUsageModel.countDocuments({ imageId: id });
    
    if (usageCount > 0) {
      return { success: false, usageCount };
    }

    await LibraryImageModel.findByIdAndUpdate(id, {
      $set: { isDeleted: true, deletedAt: new Date() }
    });

    return { success: true, usageCount: 0 };
  },

  async forceDeleteImage(id: string): Promise<boolean> {
    const doc = await LibraryImageModel.findById(id);
    if (!doc) return false;

    try {
      const bucketName = getBucketName();
      const bucket = objectStorageClient.bucket(bucketName);
      const file = bucket.file(doc.objectKey);
      await file.delete();
    } catch (error) {
      console.error("Failed to delete from object storage:", error);
    }

    await ImageUsageModel.deleteMany({ imageId: id });
    await LibraryImageModel.findByIdAndDelete(id);

    return true;
  },

  async getFolders(parentId?: string | null): Promise<ImageFolder[]> {
    const query: any = {};
    if (parentId !== undefined) {
      query.parentId = parentId;
    }

    const docs = await ImageFolderModel.find(query).sort({ name: 1 });

    return docs.map(doc => ({
      id: doc._id,
      name: doc.name,
      parentId: doc.parentId,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt
    })) as ImageFolder[];
  },

  async createFolder(data: InsertImageFolder): Promise<ImageFolder> {
    const id = nanoid();
    const doc = await ImageFolderModel.create({ _id: id, ...data });

    return {
      id: doc._id,
      name: doc.name,
      parentId: doc.parentId,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt
    } as ImageFolder;
  },

  async updateFolder(id: string, updates: { name?: string; parentId?: string | null }): Promise<ImageFolder | null> {
    const doc = await ImageFolderModel.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true }
    );
    if (!doc) return null;

    return {
      id: doc._id,
      name: doc.name,
      parentId: doc.parentId,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt
    } as ImageFolder;
  },

  async deleteFolder(id: string): Promise<{ success: boolean; reason?: string }> {
    const childFolders = await ImageFolderModel.countDocuments({ parentId: id });
    if (childFolders > 0) {
      return { success: false, reason: "Folder contains subfolders" };
    }

    const images = await LibraryImageModel.countDocuments({ folderId: id, isDeleted: false });
    if (images > 0) {
      return { success: false, reason: "Folder contains images" };
    }

    await ImageFolderModel.findByIdAndDelete(id);
    return { success: true };
  },

  async recordImageUsage(data: InsertImageUsage): Promise<ImageUsage> {
    const existing = await ImageUsageModel.findOne({
      imageId: data.imageId,
      entityType: data.entityType,
      entityId: data.entityId,
      fieldPath: data.fieldPath
    });

    if (existing) {
      return {
        id: existing._id,
        imageId: existing.imageId,
        entityType: existing.entityType as ImageUsageEntityType,
        entityId: existing.entityId,
        fieldPath: existing.fieldPath,
        createdAt: existing.createdAt
      } as ImageUsage;
    }

    const id = nanoid();
    const doc = await ImageUsageModel.create({ _id: id, ...data });

    return {
      id: doc._id,
      imageId: doc.imageId,
      entityType: doc.entityType as ImageUsageEntityType,
      entityId: doc.entityId,
      fieldPath: doc.fieldPath,
      createdAt: doc.createdAt
    } as ImageUsage;
  },

  async removeImageUsage(imageId: string, entityType: ImageUsageEntityType, entityId: string): Promise<void> {
    await ImageUsageModel.deleteMany({ imageId, entityType, entityId });
  },

  async getImageUsage(imageId: string): Promise<ImageUsage[]> {
    const docs = await ImageUsageModel.find({ imageId });

    return docs.map(doc => ({
      id: doc._id,
      imageId: doc.imageId,
      entityType: doc.entityType as ImageUsageEntityType,
      entityId: doc.entityId,
      fieldPath: doc.fieldPath,
      createdAt: doc.createdAt
    })) as ImageUsage[];
  },

  async updateEntityImageUsage(
    entityType: ImageUsageEntityType,
    entityId: string,
    imageUrls: string[]
  ): Promise<void> {
    await ImageUsageModel.deleteMany({ entityType, entityId });

    for (const url of imageUrls) {
      const image = await LibraryImageModel.findOne({ cdnUrl: url, isDeleted: false });
      if (image) {
        await this.recordImageUsage({
          imageId: image._id,
          entityType,
          entityId
        });
      }
    }
  }
};
