import { db } from "../db";
import { humanModelsTable } from "@shared/pg-schema";
import { eq, and, desc, inArray } from "drizzle-orm";
import { nanoid } from "nanoid";
import { isExternalS3Configured, uploadToExternalS3, resolvePublicUrl } from "./external-s3-storage";

export const humanModelService = {
  async uploadModel(
    buffer: Buffer,
    filename: string,
    mimeType: string,
    metadata: {
      name: string;
      gender: string;
      garmentType?: string;
      tags?: string[];
    }
  ) {
    const ext = filename.split(".").pop()?.toLowerCase() || "jpg";
    const objectKey = `public/human-models/${nanoid(12)}.${ext}`;
    let imageUrl: string;

    if (isExternalS3Configured()) {
      const result = await uploadToExternalS3(buffer, objectKey, mimeType);
      imageUrl = result.cdnUrl;
    } else {
      throw new Error("External S3 storage must be configured for human model uploads");
    }

    const id = nanoid();
    const [row] = await db
      .insert(humanModelsTable)
      .values({
        id,
        name: metadata.name,
        gender: metadata.gender,
        garmentType: metadata.garmentType || "upper",
        imageUrl,
        objectKey,
        fileSize: buffer.length,
        tags: metadata.tags || [],
      })
      .returning();

    return row;
  },

  async listModels(filters?: { gender?: string; isActive?: boolean }) {
    const conditions: any[] = [];

    if (filters?.gender) {
      conditions.push(eq(humanModelsTable.gender, filters.gender));
    }
    if (filters?.isActive !== undefined) {
      conditions.push(eq(humanModelsTable.isActive, filters.isActive));
    }

    let query = db.select().from(humanModelsTable);
    if (conditions.length > 0) {
      query = query.where(and(...conditions)) as any;
    }

    return (query as any).orderBy(desc(humanModelsTable.createdAt));
  },

  async getModel(id: string) {
    const [row] = await db
      .select()
      .from(humanModelsTable)
      .where(eq(humanModelsTable.id, id))
      .limit(1);
    return row || null;
  },

  async updateModel(id: string, updates: Record<string, any>) {
    const [row] = await db
      .update(humanModelsTable)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(humanModelsTable.id, id))
      .returning();
    return row || null;
  },

  /**
   * Pick a random active model from a list of IDs.
   * If modelName is provided, try to find that specific model first.
   */
  async pickModel(modelIds: string[], modelName?: string, gender?: string): Promise<{ id: string; name: string; imageUrl: string } | null> {
    if (!modelIds || modelIds.length === 0) return null;

    const conditions = [
      inArray(humanModelsTable.id, modelIds),
      eq(humanModelsTable.isActive, true),
    ];

    if (gender) {
      conditions.push(eq(humanModelsTable.gender, gender));
    }

    const models = await db
      .select({ id: humanModelsTable.id, name: humanModelsTable.name, imageUrl: humanModelsTable.imageUrl })
      .from(humanModelsTable)
      .where(and(...conditions));

    if (models.length === 0) {
      // If gender filter returned nothing, fall back to any model
      if (gender) {
        return this.pickModel(modelIds, modelName);
      }
      return null;
    }

    // If user asked for a specific model by name, try to match
    if (modelName) {
      const match = models.find(m => m.name.toLowerCase().includes(modelName.toLowerCase()));
      if (match) return { ...match, imageUrl: resolvePublicUrl(match.imageUrl) };
    }

    // Random pick
    const picked = models[Math.floor(Math.random() * models.length)];
    return { ...picked, imageUrl: resolvePublicUrl(picked.imageUrl) };
  },

  async deleteModel(id: string) {
    // Soft delete
    const [row] = await db
      .update(humanModelsTable)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(humanModelsTable.id, id))
      .returning();
    return row || null;
  },
};
