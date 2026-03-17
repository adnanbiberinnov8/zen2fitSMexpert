import { db } from "../db";
import { generatedImagesTable } from "@shared/pg-schema";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { isExternalS3Configured, uploadToExternalS3 } from "./external-s3-storage";
import { imageLibraryService } from "./image-library-service";
import { agentConfigService } from "./agent-config-service";
import { humanModelService } from "./human-model-service";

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

// Social media dimension presets
const SOCIAL_MEDIA_DIMENSIONS: Record<string, { width: number; height: number; aspectRatio: string }> = {
  "instagram-post": { width: 1080, height: 1080, aspectRatio: "1:1" },
  "instagram-portrait": { width: 1080, height: 1350, aspectRatio: "4:5" },
  "instagram-story": { width: 1080, height: 1920, aspectRatio: "9:16" },
  "tiktok-video": { width: 1080, height: 1920, aspectRatio: "9:16" },
  "facebook-post": { width: 1200, height: 630, aspectRatio: "16:9" },
  "facebook-story": { width: 1080, height: 1920, aspectRatio: "9:16" },
  "linkedin-post": { width: 1200, height: 627, aspectRatio: "16:9" },
};

// Appended to ALL image/video prompts to prevent AI text hallucination
const NO_TEXT_SUFFIX = " Do NOT include any text, letters, words, watermarks, logos, or typography in the generated image.";

// Cache Visual Direction restrictions (refreshed every 60s)
let _visualDirectionCache: { restrictions: string; fetchedAt: number } = { restrictions: '', fetchedAt: 0 };

async function getVisualRestrictions(): Promise<string> {
  const now = Date.now();
  if (now - _visualDirectionCache.fetchedAt < 60_000 && _visualDirectionCache.restrictions) {
    return _visualDirectionCache.restrictions;
  }
  try {
    const prompt = await agentConfigService.getEffectiveSystemPrompt('creative-director');
    const match = prompt.match(/## Visual Direction\s*\n([\s\S]*?)(?=\n## |\n$|$)/);
    if (match) {
      // Extract lines that contain restrictions (NO, NEVER, DO NOT, AVOID, without, exclude)
      const lines = match[1].split('\n')
        .filter(l => /\b(no\b|never|do not|don't|avoid|without|exclude|must not)/i.test(l))
        .map(l => l.replace(/^[-*•]\s*/, '').trim())
        .filter(Boolean);
      _visualDirectionCache = { restrictions: lines.length > 0 ? ' ' + lines.join('. ') + '.' : '', fetchedAt: now };
    } else {
      _visualDirectionCache = { restrictions: '', fetchedAt: now };
    }
  } catch {
    _visualDirectionCache = { restrictions: '', fetchedAt: now };
  }
  return _visualDirectionCache.restrictions;
}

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

  // If result is already available (synchronous response)
  if (submitData.images || submitData.image) {
    return submitData;
  }

  // Poll for result
  const requestId = submitData.request_id;
  if (!requestId) {
    // No request_id and no images — check if it's a direct result with different shape
    console.log("[fal.ai] Unexpected response (no request_id, no images):", JSON.stringify(submitData).slice(0, 500));
    return submitData;
  }

  console.log(`[fal.ai] Job submitted: ${requestId} for model ${model}`);
  console.log(`[fal.ai] Submit response keys: ${Object.keys(submitData).join(', ')}`);

  // Use URLs from fal.ai response (they know the correct routing), with fallback
  const statusUrl = submitData.status_url || `${FAL_API_BASE}/${model}/requests/${requestId}/status`;
  const resultUrl = submitData.response_url || `${FAL_API_BASE}/${model}/requests/${requestId}`;
  console.log(`[fal.ai] Status URL: ${statusUrl}`);
  console.log(`[fal.ai] Result URL: ${resultUrl}`);

  // Poll: 60 attempts × 3s = 3 minutes, then 20 × 6s = 2 more minutes = 5 min total
  const FAST_POLLS = 60;
  const SLOW_POLLS = 20;
  const FAST_INTERVAL = 3000;
  const SLOW_INTERVAL = 6000;

  for (let i = 0; i < FAST_POLLS + SLOW_POLLS; i++) {
    const interval = i < FAST_POLLS ? FAST_INTERVAL : SLOW_INTERVAL;
    await new Promise((resolve) => setTimeout(resolve, interval));

    try {
      const statusRes = await fetch(statusUrl, {
        headers: { Authorization: `Key ${key}` },
      });

      if (!statusRes.ok) {
        console.log(`[fal.ai] Status check ${i + 1} failed: ${statusRes.status}`);
        continue;
      }

      const status = await statusRes.json();
      console.log(`[fal.ai] Poll ${i + 1}: status=${status.status}`);

      if (status.status === "COMPLETED") {
        // Some models return the result directly in the status response
        if (status.images || status.image || status.output) {
          console.log(`[fal.ai] Job ${requestId} completed (result in status), got ${status.images?.length || 1} images`);
          return status;
        }

        // Build list of URLs to try: status response_url first (most accurate), then our stored URLs
        const urlsToTry = [
          status.response_url,
          resultUrl,
          `${FAL_API_BASE}/${model}/requests/${requestId}`,
        ].filter((u, i, arr) => u && arr.indexOf(u) === i); // deduplicate

        for (const url of urlsToTry) {
          console.log(`[fal.ai] Trying result URL: ${url}`);
          const resultRes = await fetch(url, {
            headers: { Authorization: `Key ${key}` },
          });
          if (resultRes.ok) {
            const result = await resultRes.json();
            console.log(`[fal.ai] Job ${requestId} completed, got ${result.images?.length || 0} images`);
            return result;
          }
          console.log(`[fal.ai] Result fetch failed: ${resultRes.status}`);
        }
        console.log(`[fal.ai] All result URLs failed for ${requestId}`);
      }

      if (status.status === "FAILED") {
        throw new Error(`fal.ai job failed: ${status.error || JSON.stringify(status)}`);
      }
    } catch (err: any) {
      if (err.message.startsWith("fal.ai job failed")) throw err;
      console.log(`[fal.ai] Poll ${i + 1} error: ${err.message}`);
    }
  }

  throw new Error(`fal.ai job timed out after 5 minutes (request_id: ${requestId})`);
}

async function downloadAndStore(imageUrl: string, prefix: string): Promise<{ objectKey: string; cdnUrl: string }> {
  const res = await fetch(imageUrl);
  if (!res.ok) throw new Error(`Failed to download image: ${res.status}`);

  const buffer = Buffer.from(await res.arrayBuffer());
  const ext = imageUrl.includes(".mp4") ? "mp4" : imageUrl.includes(".png") ? "png" : "jpg";
  const mimeType = ext === "mp4" ? "video/mp4" : ext === "png" ? "image/png" : "image/jpeg";
  const objectKey = `public/ai-generated/${prefix}/${nanoid(12)}.${ext}`;

  if (isExternalS3Configured()) {
    return uploadToExternalS3(buffer, objectKey, mimeType);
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
    faceReferenceUrl?: string;
    width?: number;
    height?: number;
  }) {
    const startTime = Date.now();
    const id = nanoid();
    const useFaceModel = !!params.faceReferenceUrl;
    const falModel = useFaceModel ? "fal-ai/pulid/flux" : "fal-ai/flux-pro/v1.1";

    await db.insert(generatedImagesTable).values({
      id,
      type: "image-gen",
      status: "processing",
      sourceImageUrl: params.faceReferenceUrl || params.referenceImageUrl,
      prompt: params.prompt,
      parameters: params,
      falModel,
    });

    try {
      const visualRestrictions = await getVisualRestrictions();
      const safePrompt = params.prompt + NO_TEXT_SUFFIX + visualRestrictions;
      let input: Record<string, any>;
      let model: string;

      if (useFaceModel) {
        // PuLID: face identity preservation — generates images with the reference person's face
        model = "fal-ai/pulid/flux";
        input = {
          prompt: safePrompt,
          reference_images: [{ image_url: params.faceReferenceUrl }],
          num_images: 1,
          id_weight: 0.9,
        };
        if (params.width && params.height) {
          input.image_size = { width: params.width, height: params.height };
        }
      } else {
        model = "fal-ai/flux-pro/v1.1";
        input = {
          prompt: safePrompt,
          num_images: 1,
        };
        if (params.referenceImageUrl) {
          input.image_url = params.referenceImageUrl;
        }
        if (params.width && params.height) {
          input.image_size = { width: params.width, height: params.height };
        }
      }

      const result = await falRequest(model, input);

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

      // Auto-sync to image library
      try {
        await imageLibraryService.registerExternalImage({
          cdnUrl: stored.cdnUrl,
          objectKey: stored.objectKey,
          width: params.width,
          height: params.height,
          prompt: params.prompt,
          sourceType: "image-gen",
        });
      } catch (e) {
        console.log("[fal.ai] Image library sync failed (non-fatal):", (e as Error).message);
      }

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

  async generateSocialImage(params: {
    prompt: string;
    dimensionPreset: string;
    referenceImageUrl?: string;
    faceReferenceUrl?: string;
  }) {
    const startTime = Date.now();
    const id = nanoid();
    const dims = SOCIAL_MEDIA_DIMENSIONS[params.dimensionPreset] || SOCIAL_MEDIA_DIMENSIONS["instagram-post"];
    const useFaceModel = !!params.faceReferenceUrl;
    const falModel = useFaceModel ? "fal-ai/pulid/flux" : "fal-ai/nano-banana-2";

    await db.insert(generatedImagesTable).values({
      id,
      type: "social-media",
      status: "processing",
      sourceImageUrl: params.faceReferenceUrl || params.referenceImageUrl,
      prompt: params.prompt,
      parameters: { ...params, dimensions: dims },
      falModel,
    });

    try {
      const visualRestrictions = await getVisualRestrictions();
      const safePrompt = params.prompt + NO_TEXT_SUFFIX + visualRestrictions;
      let input: Record<string, any>;

      let imageUrl: string;

      if (useFaceModel) {
        // PuLID/Flux: face identity preservation via synchronous API (queue polling broken for this model)
        console.log(`[fal.ai] Social image with face reference (sync): model=${falModel}, faceUrl=${params.faceReferenceUrl}, dims=${dims.width}x${dims.height}`);
        input = {
          prompt: safePrompt,
          reference_images: [{ image_url: params.faceReferenceUrl }],
          num_images: 1,
          id_weight: 0.9,
          image_size: { width: dims.width, height: dims.height },
        };

        // Use synchronous fal.run endpoint — blocks until result is ready
        const key = getFalKey();
        const syncRes = await fetch(`https://fal.run/${falModel}`, {
          method: "POST",
          headers: {
            Authorization: `Key ${key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(input),
        });

        if (!syncRes.ok) {
          const err = await syncRes.text();
          throw new Error(`fal.ai PuLID sync failed (${syncRes.status}): ${err}`);
        }

        const syncResult = await syncRes.json();
        console.log(`[fal.ai] PuLID sync completed, response keys: ${Object.keys(syncResult).join(', ')}`);
        imageUrl = syncResult.images?.[0]?.url || syncResult.image?.url;
        if (!imageUrl) throw new Error("No image returned from fal.ai PuLID");
      } else {
        input = {
          prompt: safePrompt,
          aspect_ratio: dims.aspectRatio,
          num_images: 1,
        };
        if (params.referenceImageUrl) {
          input.image_url = params.referenceImageUrl;
        }

        const result = await falRequest(falModel, input);
        imageUrl = result.images?.[0]?.url || result.image?.url;
        if (!imageUrl) throw new Error("No image returned from fal.ai Nano Banana 2");
      }

      const stored = await downloadAndStore(imageUrl, "social");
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

      // Auto-sync to image library
      try {
        await imageLibraryService.registerExternalImage({
          cdnUrl: stored.cdnUrl,
          objectKey: stored.objectKey,
          width: dims.width,
          height: dims.height,
          prompt: params.prompt,
          sourceType: "social-media",
        });
      } catch (e) {
        console.log("[fal.ai] Image library sync failed (non-fatal):", (e as Error).message);
      }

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

  async generateVideo(params: {
    prompt: string;
    sourceImageUrl?: string;
    duration?: string;
    aspectRatio?: string;
  }) {
    const startTime = Date.now();
    const id = nanoid();
    const model = params.sourceImageUrl
      ? "fal-ai/kling-video/v3/standard/image-to-video"
      : "fal-ai/kling-video/v3/standard/text-to-video";

    const safePrompt = params.prompt + NO_TEXT_SUFFIX;

    await db.insert(generatedImagesTable).values({
      id,
      type: "social-video",
      status: "processing",
      sourceImageUrl: params.sourceImageUrl,
      prompt: safePrompt,
      parameters: params,
      falModel: model,
    });

    try {
      const input: Record<string, any> = {
        prompt: safePrompt,
        duration: String(Math.min(Number(params.duration) || 5, 5)),
        aspect_ratio: params.aspectRatio || "9:16",
        negative_prompt: "blur, distort, low quality, text, letters, words, watermarks, logos, typography",
      };
      if (params.sourceImageUrl) {
        input.start_image_url = params.sourceImageUrl;
      }

      const result = await falRequest(model, input);
      const videoUrl = result.video?.url || result.videos?.[0]?.url;
      if (!videoUrl) throw new Error("No video returned from Kling V3");

      const stored = await downloadAndStore(videoUrl, "video");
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

  getSocialMediaDimensions() {
    return { ...SOCIAL_MEDIA_DIMENSIONS };
  },

  /**
   * Pick a random human model assigned to an agent.
   * If modelName is provided, try to find that specific model.
   * Returns the model's imageUrl for use as reference image.
   */
  async pickModelForAgent(agentId: string, modelName?: string): Promise<{ id: string; name: string; imageUrl: string } | null> {
    const modelIds = await agentConfigService.getHumanModelIds(agentId);
    if (modelIds.length === 0) return null;
    return humanModelService.pickModel(modelIds, modelName);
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
