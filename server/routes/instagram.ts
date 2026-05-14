import { Router } from "express";
import { db } from "../db";
import { instagramConnectionsTable, scheduledPostsTable, socialMediaPostsTable, generatedImagesTable, campaignsTable, segmentsTable, emailTemplatesTable } from "@shared/pg-schema";
import { eq, and, gte, lte, desc } from "drizzle-orm";
import { nanoid } from "nanoid";
import { instagramService } from "../services/instagram-service.js";

const router = Router();

const REDIRECT_URI = 'https://z2f.innovate.si/api/instagram/callback';

// GET /api/instagram/auth-url - Generate OAuth authorization URL
router.get("/auth-url", (_req, res) => {
  if (!instagramService.isConfigured()) {
    return res.status(400).json({ error: "Instagram app credentials not configured" });
  }

  const state = nanoid();
  const url = instagramService.getAuthorizationUrl(REDIRECT_URI, state);
  console.log('[Instagram OAuth] Auth URL redirect_uri:', REDIRECT_URI);

  res.json({ url, state });
});

// GET /api/instagram/callback - OAuth callback
router.get("/callback", async (req, res) => {
  try {
    const { code, error: oauthError } = req.query;

    if (oauthError) {
      return res.redirect('/settings?instagram_error=' + encodeURIComponent(String(oauthError)));
    }

    if (!code || typeof code !== 'string') {
      return res.redirect('/settings?instagram_error=no_code');
    }

    console.log('[Instagram OAuth] Token exchange redirect_uri:', REDIRECT_URI);

    // Exchange code for short-lived token
    const { accessToken: shortToken, userId } = await instagramService.exchangeCodeForToken(code, REDIRECT_URI);

    // Exchange for long-lived token
    const { accessToken: longToken, expiresIn } = await instagramService.exchangeForLongLivedToken(shortToken);

    // Get account info
    const accountInfo = await instagramService.getAccountInfo(longToken);

    // Upsert connection
    const existing = await db.select().from(instagramConnectionsTable)
      .where(eq(instagramConnectionsTable.instagramUserId, accountInfo.id))
      .limit(1);

    if (existing.length > 0) {
      await db.update(instagramConnectionsTable)
        .set({
          accessToken: longToken,
          tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
          tokenType: 'long_lived',
          instagramUsername: accountInfo.username,
          profilePictureUrl: accountInfo.profilePicture,
          isActive: true,
          lastRefreshedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(instagramConnectionsTable.instagramUserId, accountInfo.id));
    } else {
      await db.insert(instagramConnectionsTable).values({
        instagramUserId: accountInfo.id,
        instagramUsername: accountInfo.username,
        accessToken: longToken,
        tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
        tokenType: 'long_lived',
        profilePictureUrl: accountInfo.profilePicture,
        isActive: true,
        lastRefreshedAt: new Date(),
      });
    }

    res.redirect('/settings?instagram_connected=true');
  } catch (error: any) {
    console.error('Instagram OAuth callback error:', error);
    res.redirect('/settings?instagram_error=' + encodeURIComponent(error.message));
  }
});

// GET /api/instagram/connections - List connected accounts
router.get("/connections", async (_req, res) => {
  try {
    const connections = await db.select({
      id: instagramConnectionsTable.id,
      instagramUserId: instagramConnectionsTable.instagramUserId,
      instagramUsername: instagramConnectionsTable.instagramUsername,
      profilePictureUrl: instagramConnectionsTable.profilePictureUrl,
      tokenExpiresAt: instagramConnectionsTable.tokenExpiresAt,
      isActive: instagramConnectionsTable.isActive,
      lastRefreshedAt: instagramConnectionsTable.lastRefreshedAt,
      createdAt: instagramConnectionsTable.createdAt,
    }).from(instagramConnectionsTable)
      .orderBy(desc(instagramConnectionsTable.createdAt));

    res.json({ connections });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/instagram/connections/:id - Disconnect account
router.delete("/connections/:id", async (req, res) => {
  try {
    await db.update(instagramConnectionsTable)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(instagramConnectionsTable.id, req.params.id));
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/instagram/connections/:id/refresh - Refresh token
router.post("/connections/:id/refresh", async (req, res) => {
  try {
    const [conn] = await db.select().from(instagramConnectionsTable)
      .where(eq(instagramConnectionsTable.id, req.params.id))
      .limit(1);

    if (!conn) return res.status(404).json({ error: "Connection not found" });

    const { accessToken, expiresIn } = await instagramService.refreshLongLivedToken(conn.accessToken);

    await db.update(instagramConnectionsTable)
      .set({
        accessToken,
        tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
        lastRefreshedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(instagramConnectionsTable.id, req.params.id));

    res.json({ success: true, expiresAt: new Date(Date.now() + expiresIn * 1000) });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/instagram/schedule - Schedule a post
router.post("/schedule", async (req, res) => {
  try {
    const { socialMediaPostId, instagramConnectionId, scheduledAt, publishType } = req.body;

    if (!socialMediaPostId || !instagramConnectionId || !scheduledAt || !publishType) {
      return res.status(400).json({ error: "Missing required fields: socialMediaPostId, instagramConnectionId, scheduledAt, publishType" });
    }

    const SUPPORTED_TYPES = ['post', 'carousel', 'reel'] as const;
    if (!SUPPORTED_TYPES.includes(publishType)) {
      return res.status(400).json({
        error: `publishType '${publishType}' is not supported for scheduled publishing. Supported: ${SUPPORTED_TYPES.join(', ')}`,
      });
    }

    // Verify post exists
    const [post] = await db.select().from(socialMediaPostsTable)
      .where(eq(socialMediaPostsTable.id, socialMediaPostId)).limit(1);
    if (!post) return res.status(404).json({ error: "Social media post not found" });

    // Verify connection exists and is active
    const [conn] = await db.select().from(instagramConnectionsTable)
      .where(and(eq(instagramConnectionsTable.id, instagramConnectionId), eq(instagramConnectionsTable.isActive, true)))
      .limit(1);
    if (!conn) return res.status(404).json({ error: "Instagram connection not found or inactive" });

    const [scheduled] = await db.insert(scheduledPostsTable).values({
      socialMediaPostId,
      instagramConnectionId,
      scheduledAt: typeof scheduledAt === 'number' ? scheduledAt : Math.floor(new Date(scheduledAt).getTime() / 1000),
      publishType,
    }).returning();

    res.json({ scheduled });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/instagram/scheduled - List scheduled posts
router.get("/scheduled", async (req, res) => {
  try {
    const { status } = req.query;
    const conditions: any[] = [];
    if (status && typeof status === 'string') {
      conditions.push(eq(scheduledPostsTable.status, status));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const scheduled = await db.select().from(scheduledPostsTable)
      .where(whereClause)
      .orderBy(desc(scheduledPostsTable.scheduledAt))
      .limit(100);

    // Enrich with post data
    const enriched = await Promise.all(scheduled.map(async (s) => {
      const [post] = await db.select().from(socialMediaPostsTable)
        .where(eq(socialMediaPostsTable.id, s.socialMediaPostId)).limit(1);

      let thumbnail: string | null = null;
      if (post) {
        const imageIds = Array.isArray(post.imageIds) ? (post.imageIds as string[]) : [];
        if (imageIds.length > 0) {
          const [img] = await db.select().from(generatedImagesTable)
            .where(eq(generatedImagesTable.id, imageIds[0])).limit(1);
          thumbnail = img?.resultImageUrl || null;
        }
        if (!thumbnail && post.videoId) {
          const [vid] = await db.select().from(generatedImagesTable)
            .where(eq(generatedImagesTable.id, post.videoId)).limit(1);
          thumbnail = vid?.resultImageUrl || null;
        }
      }

      return { ...s, post: post || null, thumbnail };
    }));

    res.json({ scheduled: enriched });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/instagram/scheduled/:id - Reschedule or cancel
router.patch("/scheduled/:id", async (req, res) => {
  try {
    const { scheduledAt, status } = req.body;
    const update: any = { updatedAt: new Date() };

    if (scheduledAt) {
      update.scheduledAt = typeof scheduledAt === 'number' ? scheduledAt : Math.floor(new Date(scheduledAt).getTime() / 1000);
    }
    if (status === 'cancelled') {
      update.status = 'cancelled';
    }

    await db.update(scheduledPostsTable)
      .set(update)
      .where(eq(scheduledPostsTable.id, req.params.id));

    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/instagram/scheduled/:id - Delete scheduled post
router.delete("/scheduled/:id", async (req, res) => {
  try {
    await db.delete(scheduledPostsTable).where(eq(scheduledPostsTable.id, req.params.id));
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/instagram/calendar - Monthly calendar data
router.get("/calendar", async (req, res) => {
  try {
    const year = Number(req.query.year) || new Date().getFullYear();
    const month = Number(req.query.month) || (new Date().getMonth() + 1);

    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0, 23, 59, 59);
    const startTs = Math.floor(startDate.getTime() / 1000);
    const endTs = Math.floor(endDate.getTime() / 1000);

    const scheduled = await db.select().from(scheduledPostsTable)
      .where(and(
        gte(scheduledPostsTable.scheduledAt, startTs),
        lte(scheduledPostsTable.scheduledAt, endTs)
      ))
      .orderBy(scheduledPostsTable.scheduledAt);

    // Enrich with post data and thumbnails
    const enriched = await Promise.all(scheduled.map(async (s) => {
      const [post] = await db.select().from(socialMediaPostsTable)
        .where(eq(socialMediaPostsTable.id, s.socialMediaPostId)).limit(1);

      let thumbnail: string | null = null;
      if (post) {
        const imageIds = Array.isArray(post.imageIds) ? (post.imageIds as string[]) : [];
        if (imageIds.length > 0) {
          const [img] = await db.select().from(generatedImagesTable)
            .where(eq(generatedImagesTable.id, imageIds[0])).limit(1);
          thumbnail = img?.resultImageUrl || null;
        }
      }

      const [conn] = await db.select({
        username: instagramConnectionsTable.instagramUsername,
        profilePictureUrl: instagramConnectionsTable.profilePictureUrl,
      }).from(instagramConnectionsTable)
        .where(eq(instagramConnectionsTable.id, s.instagramConnectionId)).limit(1);

      return {
        ...s,
        post: post ? { id: post.id, caption: post.caption, platform: post.platform, contentType: post.contentType } : null,
        thumbnail,
        connection: conn || null,
      };
    }));

    // Also fetch scheduled email campaigns for this month
    const campaigns = await db.select().from(campaignsTable)
      .where(and(
        gte(campaignsTable.sendAt, startTs),
        lte(campaignsTable.sendAt, endTs)
      ))
      .orderBy(campaignsTable.sendAt);

    const emailItems = await Promise.all(campaigns.map(async (c) => {
      // Get template name
      let templateName: string | null = null;
      if (c.sendgridTemplateId) {
        const [tmpl] = await db.select({ name: emailTemplatesTable.name })
          .from(emailTemplatesTable)
          .where(eq(emailTemplatesTable.sendgridTemplateId, c.sendgridTemplateId))
          .limit(1);
        templateName = tmpl?.name || null;
      }

      // Get segment name
      let segmentName: string | null = null;
      if (c.segmentId) {
        const [seg] = await db.select({ name: segmentsTable.name })
          .from(segmentsTable)
          .where(eq(segmentsTable.id, c.segmentId))
          .limit(1);
        segmentName = seg?.name || null;
      }

      const manualEmails = (c.templateConfig as any)?.manualEmails as string[] | undefined;

      return {
        id: c.id,
        type: 'email' as const,
        scheduledAt: c.sendAt!,
        status: c.status,
        name: c.name,
        templateName,
        segmentName,
        segmentId: c.segmentId,
        manualEmailCount: manualEmails?.length || 0,
        fromEmail: c.fromEmail,
        fromName: c.fromName,
        stats: c.stats,
        totalEmails: c.totalEmails,
        sentCount: c.sentCount,
      };
    }));

    // Group by day — combine Instagram posts and email campaigns
    const byDay: Record<number, any[]> = {};

    for (const item of enriched) {
      const date = new Date(item.scheduledAt * 1000);
      const day = date.getDate();
      if (!byDay[day]) byDay[day] = [];
      byDay[day].push({ ...item, type: 'instagram' });
    }

    for (const item of emailItems) {
      const date = new Date(item.scheduledAt * 1000);
      const day = date.getDate();
      if (!byDay[day]) byDay[day] = [];
      byDay[day].push(item);
    }

    res.json({ year, month, days: byDay });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/instagram/status - Check configuration status
router.get("/status", (_req, res) => {
  res.json({
    configured: instagramService.isConfigured(),
    appId: process.env.INSTAGRAM_APP_ID ? '***configured***' : null,
  });
});

export default router;
