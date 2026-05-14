import { db } from '../db';
import { scheduledPostsTable, instagramConnectionsTable, socialMediaPostsTable, generatedImagesTable } from '@shared/pg-schema';
import { eq, and, lte } from 'drizzle-orm';
import { instagramService } from './instagram-service.js';
import { resolvePublicUrl } from './external-s3-storage.js';

class InstagramScheduler {
  private intervalId: NodeJS.Timeout | null = null;
  private isRunning = false;
  private readonly checkInterval = 30000;
  private lastCheck: Date | null = null;

  start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    console.log('📸 Starting Instagram scheduler - checking every 30 seconds');
    setTimeout(() => this.checkScheduledPosts(), 5000);
    this.intervalId = setInterval(() => this.checkScheduledPosts(), this.checkInterval);
  }

  stop(): void {
    if (this.intervalId) { clearInterval(this.intervalId); this.intervalId = null; }
    this.isRunning = false;
  }

  async checkScheduledPosts(): Promise<void> {
    try {
      const now = Math.floor(Date.now() / 1000);
      this.lastCheck = new Date();

      const readyPosts = await db.select().from(scheduledPostsTable)
        .where(and(
          eq(scheduledPostsTable.status, 'scheduled'),
          lte(scheduledPostsTable.scheduledAt, now)
        ));

      for (const scheduled of readyPosts) {
        try {
          await this.publishPost(scheduled);
        } catch (error: any) {
          console.error(`Failed to publish scheduled post ${scheduled.id}:`, error);
          const newAttemptCount = (scheduled.attemptCount || 0) + 1;
          await db.update(scheduledPostsTable)
            .set({
              status: newAttemptCount >= 3 ? 'failed' : 'scheduled',
              error: error.message,
              attemptCount: newAttemptCount,
              updatedAt: new Date(),
            })
            .where(eq(scheduledPostsTable.id, scheduled.id));
        }
      }
    } catch (error) {
      console.error('Error in Instagram scheduler:', error);
    }
  }

  private async publishPost(scheduled: typeof scheduledPostsTable.$inferSelect): Promise<void> {
    // Mark as publishing
    await db.update(scheduledPostsTable)
      .set({ status: 'publishing', attemptCount: (scheduled.attemptCount || 0) + 1, updatedAt: new Date() })
      .where(eq(scheduledPostsTable.id, scheduled.id));

    // Load social media post
    const [post] = await db.select().from(socialMediaPostsTable)
      .where(eq(socialMediaPostsTable.id, scheduled.socialMediaPostId))
      .limit(1);

    if (!post) throw new Error('Social media post not found');

    // Load Instagram connection
    const [connection] = await db.select().from(instagramConnectionsTable)
      .where(eq(instagramConnectionsTable.id, scheduled.instagramConnectionId))
      .limit(1);

    if (!connection) throw new Error('Instagram connection not found');
    if (!connection.isActive) throw new Error('Instagram connection is inactive');

    const token = connection.accessToken;
    const igUserId = connection.instagramUserId;

    // Build caption with hashtags
    const hashtags = Array.isArray(post.hashtags) ? (post.hashtags as string[]) : [];
    const caption = [post.caption, hashtags.map(h => h.startsWith('#') ? h : `#${h}`).join(' ')].filter(Boolean).join('\n\n');

    const publishType = scheduled.publishType;

    // Defensive guard: scheduler only knows how to publish feed posts, carousels, and reels.
    // Stories are not supported by Instagram Graph API for scheduled publishing.
    if (publishType !== 'post' && publishType !== 'carousel' && publishType !== 'reel') {
      throw new Error(`Unsupported publishType '${publishType}' — scheduler can only publish post, carousel, or reel`);
    }

    let containerId: string;

    if (publishType === 'carousel') {
      // Load all images for carousel
      const imageIds = Array.isArray(post.imageIds) ? (post.imageIds as string[]) : [];
      const childIds: string[] = [];

      for (const imageId of imageIds) {
        const [img] = await db.select().from(generatedImagesTable)
          .where(eq(generatedImagesTable.id, imageId)).limit(1);
        if (!img?.resultImageUrl) continue;

        const childId = await instagramService.createMediaContainer(igUserId, token, {
          imageUrl: resolvePublicUrl(img.resultImageUrl),
          isCarouselItem: true,
        });
        childIds.push(childId);
      }

      if (childIds.length < 2) throw new Error('Carousel needs at least 2 images');

      containerId = await instagramService.createMediaContainer(igUserId, token, {
        mediaType: 'CAROUSEL',
        children: childIds,
        caption,
      });
    } else if (publishType === 'reel') {
      // Load video
      const videoId = post.videoId;
      if (!videoId) throw new Error('No video found for reel');

      const [video] = await db.select().from(generatedImagesTable)
        .where(eq(generatedImagesTable.id, videoId)).limit(1);
      if (!video?.resultImageUrl) throw new Error('Video URL not found');

      containerId = await instagramService.createMediaContainer(igUserId, token, {
        mediaType: 'REELS',
        videoUrl: resolvePublicUrl(video.resultImageUrl),
        caption,
      });

      // Wait for video processing
      await instagramService.waitForMediaReady(containerId, token);
    } else {
      // Single image post
      const imageIds = Array.isArray(post.imageIds) ? (post.imageIds as string[]) : [];
      if (imageIds.length === 0) throw new Error('No images found for post');

      const [img] = await db.select().from(generatedImagesTable)
        .where(eq(generatedImagesTable.id, imageIds[0])).limit(1);
      if (!img?.resultImageUrl) throw new Error('Image URL not found');

      const publicUrl = resolvePublicUrl(img.resultImageUrl);

      containerId = await instagramService.createMediaContainer(igUserId, token, {
        imageUrl: publicUrl,
        caption,
      });
    }

    // Publish
    const result = await instagramService.publishMedia(igUserId, token, containerId);

    // Update as published
    await db.update(scheduledPostsTable)
      .set({
        status: 'published',
        instagramMediaId: result.id,
        instagramPermalink: result.permalink || null,
        publishedAt: new Date(),
        error: null,
        updatedAt: new Date(),
      })
      .where(eq(scheduledPostsTable.id, scheduled.id));

    console.log(`📸 Published Instagram ${publishType}: ${result.permalink || result.id}`);
  }

  isSchedulerRunning(): boolean { return this.isRunning; }

  getStatus() {
    return { running: this.isRunning, checkInterval: this.checkInterval, lastCheck: this.lastCheck?.toISOString() || null };
  }
}

export const instagramScheduler = new InstagramScheduler();
