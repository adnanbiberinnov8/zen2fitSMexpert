import { db } from "../db";
import { generatedImagesTable } from "@shared/pg-schema";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { isExternalS3Configured, uploadToExternalS3 } from "./external-s3-storage";

const FAL_API_BASE = "https://queue.fal.run";

const SCENE_PRESETS: Record<string, string> = {
  cafe: "in a cozy European cafe with warm lighting, wooden tables, and coffee cups in the background",
  street: "on a fashionable city street with modern architecture and soft natural lighting",
  park: "in a beautiful green park with trees and dappled sunlight",
  beach: "on a sandy beach with gentle waves and golden hour lighting",
  studio: "in a professional photography studio with clean white background and soft studio lighting",
  urban: "in an urban environment with concrete walls and modern street art",
  nature: "surrounded by lush nature with mountains and clear sky in the background",
  minimal: "against a clean minimal background with subtle shadows and professional lighting",
  rooftop: "on a city rooftop at golden hour with skyline panorama in the background",
  home: "in a stylish modern living room with designer furniture and warm ambient lighting",
};

function getFalKey(): string {
  const key = process.env.FAL_KEY;
  if (!key) throw new Error("FAL_KEY environment variable is not set");
  return key;
}

async function falRequest(model: string, input: Record<string, any>): Promise<any> {
  const key = getFalKey();

  // Submit to queue
  const submitRes = await fetch(`${FAL_API_BASE}/${model}`, {
    method: "POST",
    headers: {
      Authorization: `Key ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
  });

  if (!submitRes.ok) {
    const err = await submitRes.text();
    throw new Error(`fal.ai submit failed (${submitRes.status}): ${err}`);
  }

  const submitData = await submitRes.json();

  // If result is already available (synchronous)
  if (submitData.images || submitData.image) {
    return submitData;
  }

  // Poll for result
  const requestId = submitData.request_id;
  if (!requestId) {
    return submitData;
  }

  const statusUrl = `${FAL_API_BASE}/${model}/requests/${requestId}/status`;
  const resultUrl = `${FAL_API_BASE}/${model}/requests/${requestId}`;

  for (let i = 0; i < 120; i++) {
    await new Promise((resolve) => setTimeout(resolve, 2000));

    const statusRes = await fetch(statusUrl, {
      headers: { Authorization: `Key ${key}` },
    });

    if (!statusRes.ok) continue;

    const status = await statusRes.json();
    if (status.status === "COMPLETED") {
      const resultRes = await fetch(resultUrl, {
        headers: { Authorization: `Key ${key}` },
      });
      if (resultRes.ok) return resultRes.json();
    }
    if (status.status === "FAILED") {
      throw new Error(`fal.ai job failed: ${status.error || "Unknown error"}`);
    }
  }

  throw new Error("fal.ai job timed out after 4 minutes");
}

async function downloadAndStore(imageUrl: string, prefix: string): Promise<{ objectKey: string; cdnUrl: string }> {
  const res = await fetch(imageUrl);
  if (!res.ok) throw new Error(`Failed to download image: ${res.status}`);

  const buffer = Buffer.from(await res.arrayBuffer());
  const ext = imageUrl.includes(".png") ? "png" : "jpg";
  const objectKey = `public/ai-generated/${prefix}/${nanoid(12)}.${ext}`;

  if (isExternalS3Configured()) {
    return uploadToExternalS3(buffer, objectKey, `image/${ext === "png" ? "png" : "jpeg"}`);
  }

  // Fallback: return the original fal.ai URL
  return { objectKey, cdnUrl: imageUrl };
}

export const falAiService = {
  getScenePresets(): Record<string, string> {
    return { ...SCENE_PRESETS };
  },

  async virtualTryOn(params: {
    humanImageUrl: string;
    garmentImageUrl: string;
    garmentType?: "upper" | "lower" | "full";
  }) {
    const startTime = Date.now();
    const id = nanoid();

    // Create tracking record
    await db.insert(generatedImagesTable).values({
      id,
      type: "virtual-tryon",
      status: "processing",
      sourceImageUrl: params.garmentImageUrl,
      parameters: params,
      falModel: "fal-ai/leffa",
    });

    try {
      const result = await falRequest("fal-ai/leffa", {
        human_image_url: params.humanImageUrl,
        garment_image_url: params.garmentImageUrl,
        garment_type: params.garmentType || "upper",
      });

      const imageUrl = result.image?.url || result.images?.[0]?.url;
      if (!imageUrl) throw new Error("No image returned from fal.ai");

      const stored = await downloadAndStore(imageUrl, "tryon");
      const processingTimeMs = Date.now() - startTime;

      const [updated] = await db
        .update(generatedImagesTable)
        .set({
          status: "completed",
          resultImageUrl: stored.cdnUrl,
          resultObjectKey: stored.objectKey,
          processingTimeMs,
          updatedAt: new Date(),
        })
        .where(eq(generatedImagesTable.id, id))
        .returning();

      return updated;
    } catch (error: any) {
      await db
        .update(generatedImagesTable)
        .set({
          status: "failed",
          error: error.message,
          processingTimeMs: Date.now() - startTime,
          updatedAt: new Date(),
        })
        .where(eq(generatedImagesTable.id, id));
      throw error;
    }
  },

  async generateScene(params: {
    productImageUrl: string;
    scenePreset?: string;
    prompt?: string;
  }) {
    const startTime = Date.now();
    const id = nanoid();

    const sceneDescription = params.scenePreset
      ? SCENE_PRESETS[params.scenePreset] || params.scenePreset
      : "";
    const fullPrompt = params.prompt
      ? `${params.prompt}. ${sceneDescription}`
      : `A fashion product photo ${sceneDescription}, professional product photography, high quality`;

    await db.insert(generatedImagesTable).values({
      id,
      type: "scene",
      status: "processing",
      sourceImageUrl: params.productImageUrl,
      scenePreset: params.scenePreset,
      prompt: fullPrompt,
      parameters: params,
      falModel: "fal-ai/flux-pro/v1.1",
    });

    try {
      const result = await falRequest("fal-ai/flux-pro/v1.1", {
        prompt: fullPrompt,
        image_url: params.productImageUrl,
        image_size: "landscape_16_9",
        num_images: 1,
      });

      const imageUrl = result.images?.[0]?.url;
      if (!imageUrl) throw new Error("No image returned from fal.ai");

      const stored = await downloadAndStore(imageUrl, "scene");
      const processingTimeMs = Date.now() - startTime;

      const [updated] = await db
        .update(generatedImagesTable)
        .set({
          status: "completed",
          resultImageUrl: stored.cdnUrl,
          resultObjectKey: stored.objectKey,
          processingTimeMs,
          updatedAt: new Date(),
        })
        .where(eq(generatedImagesTable.id, id))
        .returning();

      return updated;
    } catch (error: any) {
      await db
        .update(generatedImagesTable)
        .set({
          status: "failed",
          error: error.message,
          processingTimeMs: Date.now() - startTime,
          updatedAt: new Date(),
        })
        .where(eq(generatedImagesTable.id, id));
      throw error;
    }
  },

  async generateImage(params: {
    prompt: string;
    referenceImageUrl?: string;
    width?: number;
    height?: number;
  }) {
    const startTime = Date.now();
    const id = nanoid();

    await db.insert(generatedImagesTable).values({
      id,
      type: "image-gen",
      status: "processing",
      sourceImageUrl: params.referenceImageUrl,
      prompt: params.prompt,
      parameters: params,
      falModel: "fal-ai/flux-pro/v1.1",
    });

    try {
      const input: Record<string, any> = {
        prompt: params.prompt,
        num_images: 1,
      };
      if (params.referenceImageUrl) {
        input.image_url = params.referenceImageUrl;
      }
      if (params.width && params.height) {
        input.image_size = { width: params.width, height: params.height };
      }

      const result = await falRequest("fal-ai/flux-pro/v1.1", input);

      const imageUrl = result.images?.[0]?.url;
      if (!imageUrl) throw new Error("No image returned from fal.ai");

      const stored = await downloadAndStore(imageUrl, "generated");
      const processingTimeMs = Date.now() - startTime;

      const [updated] = await db
        .update(generatedImagesTable)
        .set({
          status: "completed",
          resultImageUrl: stored.cdnUrl,
          resultObjectKey: stored.objectKey,
          processingTimeMs,
          updatedAt: new Date(),
        })
        .where(eq(generatedImagesTable.id, id))
        .returning();

      return updated;
    } catch (error: any) {
      await db
        .update(generatedImagesTable)
        .set({
          status: "failed",
          error: error.message,
          processingTimeMs: Date.now() - startTime,
          updatedAt: new Date(),
        })
        .where(eq(generatedImagesTable.id, id));
      throw error;
    }
  },

  async getGeneratedImage(id: string) {
    const [row] = await db
      .select()
      .from(generatedImagesTable)
      .where(eq(generatedImagesTable.id, id))
      .limit(1);
    return row || null;
  },

  async listGeneratedImages(filters?: { type?: string; status?: string; limit?: number }) {
    const { desc } = await import("drizzle-orm");
    let query = db.select().from(generatedImagesTable);
    const conditions: any[] = [];

    if (filters?.type) conditions.push(eq(generatedImagesTable.type, filters.type));
    if (filters?.status) conditions.push(eq(generatedImagesTable.status, filters.status));

    if (conditions.length > 0) {
      const { and } = await import("drizzle-orm");
      query = query.where(and(...conditions)) as any;
    }

    return (query as any)
      .orderBy(desc(generatedImagesTable.createdAt))
      .limit(filters?.limit || 50);
  },
};
