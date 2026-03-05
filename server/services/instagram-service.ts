import { db } from '../db';
import { instagramConnectionsTable } from '@shared/pg-schema';
import { eq, and, lte } from 'drizzle-orm';

const INSTAGRAM_APP_ID = process.env.INSTAGRAM_APP_ID;
const INSTAGRAM_APP_SECRET = process.env.INSTAGRAM_APP_SECRET;
const FACEBOOK_APP_ID = process.env.FACEBOOK_APP_ID;
const GRAPH_API_VERSION = 'v21.0';

interface TokenResponse {
  access_token: string;
  token_type?: string;
  expires_in?: number;
  user_id?: string;
}

interface MediaContainerParams {
  imageUrl?: string;
  videoUrl?: string;
  caption?: string;
  mediaType?: 'IMAGE' | 'VIDEO' | 'REELS' | 'CAROUSEL' | 'STORIES';
  isCarouselItem?: boolean;
  children?: string[];
}

class InstagramService {
  isConfigured(): boolean {
    return !!(INSTAGRAM_APP_ID && INSTAGRAM_APP_SECRET);
  }

  getAuthorizationUrl(redirectUri: string, _state: string): string {
    const scopes = [
      'instagram_business_basic',
      'instagram_business_manage_messages',
      'instagram_business_manage_comments',
      'instagram_business_content_publish',
      'instagram_business_manage_insights',
    ].join(',');

    return `https://www.instagram.com/oauth/authorize?force_reauth=true&client_id=${INSTAGRAM_APP_ID}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent(scopes)}`;
  }

  async exchangeCodeForToken(code: string, redirectUri: string): Promise<{ accessToken: string; userId: string }> {
    // Token exchange requires Facebook App ID, not Instagram App ID
    const tokenClientId = FACEBOOK_APP_ID || INSTAGRAM_APP_ID;
    console.log('[Instagram OAuth] Token exchange client_id:', tokenClientId);
    const params = new URLSearchParams({
      client_id: tokenClientId!,
      client_secret: INSTAGRAM_APP_SECRET!,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
      code,
    });

    const resp = await fetch('https://api.instagram.com/oauth/access_token', {
      method: 'POST',
      body: params,
    });

    if (!resp.ok) {
      const error = await resp.text();
      throw new Error(`Token exchange failed: ${error}`);
    }

    const data = await resp.json() as TokenResponse;
    return { accessToken: data.access_token, userId: String(data.user_id) };
  }

  async exchangeForLongLivedToken(shortLivedToken: string): Promise<{ accessToken: string; expiresIn: number }> {
    const url = `https://graph.instagram.com/access_token?grant_type=ig_exchange_token&client_secret=${INSTAGRAM_APP_SECRET}&access_token=${shortLivedToken}`;

    const resp = await fetch(url);
    if (!resp.ok) {
      const error = await resp.text();
      throw new Error(`Long-lived token exchange failed: ${error}`);
    }

    const data = await resp.json() as TokenResponse;
    return { accessToken: data.access_token, expiresIn: data.expires_in || 5184000 };
  }

  async refreshLongLivedToken(token: string): Promise<{ accessToken: string; expiresIn: number }> {
    const url = `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${token}`;

    const resp = await fetch(url);
    if (!resp.ok) {
      const error = await resp.text();
      throw new Error(`Token refresh failed: ${error}`);
    }

    const data = await resp.json() as TokenResponse;
    return { accessToken: data.access_token, expiresIn: data.expires_in || 5184000 };
  }

  async getAccountInfo(token: string): Promise<{ id: string; username: string; profilePicture: string | null }> {
    const url = `https://graph.instagram.com/${GRAPH_API_VERSION}/me?fields=id,username,profile_picture_url&access_token=${token}`;

    const resp = await fetch(url);
    if (!resp.ok) {
      const error = await resp.text();
      throw new Error(`Failed to get account info: ${error}`);
    }

    const data = await resp.json() as any;
    return {
      id: data.id,
      username: data.username,
      profilePicture: data.profile_picture_url || null,
    };
  }

  async createMediaContainer(igUserId: string, token: string, params: MediaContainerParams): Promise<string> {
    const url = `https://graph.instagram.com/${GRAPH_API_VERSION}/${igUserId}/media`;

    const body: Record<string, any> = { access_token: token };

    if (params.caption) body.caption = params.caption;

    if (params.mediaType === 'CAROUSEL') {
      body.media_type = 'CAROUSEL';
      body.children = params.children;
    } else if (params.mediaType === 'REELS') {
      body.media_type = 'REELS';
      body.video_url = params.videoUrl;
    } else if (params.mediaType === 'STORIES') {
      body.media_type = 'STORIES';
      if (params.videoUrl) body.video_url = params.videoUrl;
      else if (params.imageUrl) body.image_url = params.imageUrl;
    } else if (params.isCarouselItem) {
      body.is_carousel_item = true;
      if (params.videoUrl) {
        body.media_type = 'VIDEO';
        body.video_url = params.videoUrl;
      } else if (params.imageUrl) {
        body.image_url = params.imageUrl;
      }
    } else {
      // Single image post
      if (params.imageUrl) body.image_url = params.imageUrl;
      if (params.videoUrl) {
        body.media_type = 'VIDEO';
        body.video_url = params.videoUrl;
      }
    }

    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!resp.ok) {
      const error = await resp.text();
      throw new Error(`Failed to create media container: ${error}`);
    }

    const data = await resp.json() as any;
    return data.id;
  }

  async getMediaStatus(containerId: string, token: string): Promise<string> {
    const url = `https://graph.instagram.com/${GRAPH_API_VERSION}/${containerId}?fields=status_code&access_token=${token}`;

    const resp = await fetch(url);
    if (!resp.ok) {
      const error = await resp.text();
      throw new Error(`Failed to get media status: ${error}`);
    }

    const data = await resp.json() as any;
    return data.status_code;
  }

  async waitForMediaReady(containerId: string, token: string, maxWaitMs: number = 300000): Promise<void> {
    const startTime = Date.now();
    while (Date.now() - startTime < maxWaitMs) {
      const status = await this.getMediaStatus(containerId, token);
      if (status === 'FINISHED') return;
      if (status === 'ERROR') throw new Error('Media processing failed on Instagram');
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
    throw new Error('Media processing timed out');
  }

  async publishMedia(igUserId: string, token: string, containerId: string): Promise<{ id: string; permalink?: string }> {
    const url = `https://graph.instagram.com/${GRAPH_API_VERSION}/${igUserId}/media_publish`;

    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ creation_id: containerId, access_token: token }),
    });

    if (!resp.ok) {
      const error = await resp.text();
      throw new Error(`Failed to publish media: ${error}`);
    }

    const data = await resp.json() as any;

    // Get permalink
    let permalink: string | undefined;
    try {
      const mediaResp = await fetch(
        `https://graph.instagram.com/${GRAPH_API_VERSION}/${data.id}?fields=permalink&access_token=${token}`
      );
      if (mediaResp.ok) {
        const mediaData = await mediaResp.json() as any;
        permalink = mediaData.permalink;
      }
    } catch {}

    return { id: data.id, permalink };
  }

  async refreshExpiringTokens(): Promise<void> {
    const sevenDaysFromNow = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const expiringConnections = await db.select()
      .from(instagramConnectionsTable)
      .where(
        and(
          eq(instagramConnectionsTable.isActive, true),
          lte(instagramConnectionsTable.tokenExpiresAt, sevenDaysFromNow)
        )
      );

    for (const conn of expiringConnections) {
      try {
        const { accessToken, expiresIn } = await this.refreshLongLivedToken(conn.accessToken);
        await db.update(instagramConnectionsTable)
          .set({
            accessToken,
            tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
            lastRefreshedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(instagramConnectionsTable.id, conn.id));
        console.log(`🔄 Refreshed Instagram token for @${conn.instagramUsername}`);
      } catch (error) {
        console.error(`Failed to refresh token for @${conn.instagramUsername}:`, error);
      }
    }
  }
}

export const instagramService = new InstagramService();
