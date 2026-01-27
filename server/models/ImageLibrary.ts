import mongoose from "mongoose";
import type { LibraryImage, ImageFolder, ImageUsage } from "../../shared/email-builder-schema.js";

const ImageFolderSchema = new mongoose.Schema<ImageFolder & { _id: string }>({
  _id: { type: String, required: true },
  name: { type: String, required: true },
  parentId: { type: String, default: null }
}, { timestamps: true });

ImageFolderSchema.index({ parentId: 1 });
ImageFolderSchema.index({ name: 1 });

export const ImageFolderModel = mongoose.model<ImageFolder & { _id: string }>("ImageFolder", ImageFolderSchema);

const LibraryImageSchema = new mongoose.Schema<LibraryImage & { _id: string }>({
  _id: { type: String, required: true },
  fileName: { type: String, required: true },
  originalFileName: { type: String, required: true },
  mimeType: { type: String, required: true },
  fileSize: { type: Number, required: true },
  width: { type: Number },
  height: { type: Number },
  altText: { type: String, default: "" },
  folderId: { type: String, default: null },
  storageProvider: { type: String, default: "replit-object-storage" },
  bucket: { type: String, required: true },
  objectKey: { type: String, required: true },
  cdnUrl: { type: String, required: true },
  isDeleted: { type: Boolean, default: false },
  deletedAt: { type: Date, default: null }
}, { timestamps: true });

LibraryImageSchema.index({ folderId: 1, isDeleted: 1 });
LibraryImageSchema.index({ isDeleted: 1, createdAt: -1 });
LibraryImageSchema.index({ fileName: "text", originalFileName: "text", altText: "text" });
LibraryImageSchema.index({ cdnUrl: 1 });

export const LibraryImageModel = mongoose.model<LibraryImage & { _id: string }>("LibraryImage", LibraryImageSchema);

const ImageUsageSchema = new mongoose.Schema<ImageUsage & { _id: string }>({
  _id: { type: String, required: true },
  imageId: { type: String, required: true },
  entityType: { type: String, required: true, enum: ["template", "module", "global-module"] },
  entityId: { type: String, required: true },
  fieldPath: { type: String }
}, { timestamps: { createdAt: true, updatedAt: false } });

ImageUsageSchema.index({ imageId: 1 });
ImageUsageSchema.index({ entityType: 1, entityId: 1 });

export const ImageUsageModel = mongoose.model<ImageUsage & { _id: string }>("ImageUsage", ImageUsageSchema);
