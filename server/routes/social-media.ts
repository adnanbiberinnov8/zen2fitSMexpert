import { Router } from "express";
import { db } from "../db";
import { socialMediaPostsTable, generatedImagesTable } from "@shared/pg-schema";
import { eq, desc, and } from "drizzle-orm";
import { falAiService } from "../services/fal-ai-service";

const router = Router();

// GET /api/social-media/posts - list posts with filters
router.get("/posts", async (req, res) => {
  try {
    const { platform, contentType, limit } = req.query;
    const conditions: any[] = [];

    if (platform && typeof platform === "string") {
      conditions.push(eq(socialMediaPostsTable.platform, platform));
    }
    if (contentType && typeof contentType === "string") {
      conditions.push(eq(socialMediaPostsTable.contentType, contentType));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const posts = await db
      .select()
      .from(socialMediaPostsTable)
      .where(whereClause)
      .orderBy(desc(socialMediaPostsTable.createdAt))
      .limit(Number(limit) || 50);

    // Enrich with image URLs
    const enriched = await Promise.all(
      posts.map(async (post) => {
        const imageIds = Array.isArray(post.imageIds) ? (post.imageIds as string[]) : [];
        let images: any[] = [];
        if (imageIds.length > 0) {
          images = await Promise.all(
            imageIds.map(async (id) => {
              const [img] = await db
                .select()
                .from(generatedImagesTable)
                .where(eq(generatedImagesTable.id, id))
                .limit(1);
              return img || null;
            })
          );
        }

        let video: any = null;
        if (post.videoId) {
          const [v] = await db
            .select()
            .from(generatedImagesTable)
            .where(eq(generatedImagesTable.id, post.videoId))
            .limit(1);
          video = v || null;
        }

        return { ...post, images: images.filter(Boolean), video };
      })
    );

    res.json({ posts: enriched });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/social-media/posts/:id - single post
router.get("/posts/:id", async (req, res) => {
  try {
    const [post] = await db
      .select()
      .from(socialMediaPostsTable)
      .where(eq(socialMediaPostsTable.id, req.params.id))
      .limit(1);

    if (!post) return res.status(404).json({ error: "Post not found" });
    res.json(post);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/social-media/dimensions - dimension presets
router.get("/dimensions", (_req, res) => {
  res.json(falAiService.getSocialMediaDimensions());
});

// DELETE /api/social-media/posts/:id
router.delete("/posts/:id", async (req, res) => {
  try {
    const [post] = await db
      .select()
      .from(socialMediaPostsTable)
      .where(eq(socialMediaPostsTable.id, req.params.id))
      .limit(1);

    if (!post) return res.status(404).json({ error: "Post not found" });

    await db.delete(socialMediaPostsTable).where(eq(socialMediaPostsTable.id, req.params.id));
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
