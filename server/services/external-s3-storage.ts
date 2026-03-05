import { S3Client, PutObjectCommand, DeleteObjectCommand, HeadObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";

export interface ExternalS3Config {
  endpoint?: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  cdnBaseUrl: string;
  publicPrefix: string;
}

function getExternalS3Config(): ExternalS3Config | null {
  // Support both Railway env vars (AWS_*) and standard S3_* vars
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID || process.env.S3_ACCESS_KEY;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY || process.env.S3_SECRET_KEY;
  const bucket = process.env.AWS_S3_BUCKET_NAME || process.env.S3_BUCKET;
  const endpoint = process.env.AWS_ENDPOINT_URL || process.env.S3_ENDPOINT;
  // CDN URL defaults to endpoint URL for S3-compatible storage like Cloudflare R2
  const cdnBaseUrl = process.env.CDN_BASE_URL || endpoint;

  if (!accessKeyId || !secretAccessKey || !bucket || !cdnBaseUrl) {
    return null;
  }

  let normalizedCdnUrl = cdnBaseUrl.replace(/\/$/, "");
  if (normalizedCdnUrl.startsWith("http://")) {
    normalizedCdnUrl = normalizedCdnUrl.replace("http://", "https://");
  }
  if (!normalizedCdnUrl.startsWith("https://")) {
    normalizedCdnUrl = `https://${normalizedCdnUrl}`;
  }

  return {
    endpoint,
    region: process.env.S3_REGION || "auto",
    accessKeyId,
    secretAccessKey,
    bucket,
    cdnBaseUrl: normalizedCdnUrl,
    publicPrefix: process.env.PUBLIC_PREFIX || "public",
  };
}

let s3Client: S3Client | null = null;

function getS3Client(): S3Client | null {
  const config = getExternalS3Config();
  if (!config) {
    return null;
  }

  if (!s3Client) {
    s3Client = new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
      forcePathStyle: !!config.endpoint,
    });
  }

  return s3Client;
}

export function isExternalS3Configured(): boolean {
  return getExternalS3Config() !== null;
}

export async function uploadToExternalS3(
  buffer: Buffer,
  objectKey: string,
  contentType: string
): Promise<{ objectKey: string; cdnUrl: string }> {
  const config = getExternalS3Config();
  if (!config) {
    throw new Error("External S3 is not configured");
  }

  const client = getS3Client();
  if (!client) {
    throw new Error("Failed to create S3 client");
  }

  await client.send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: objectKey,
      Body: buffer,
      ContentType: contentType,
      CacheControl: "public, max-age=31536000",
    })
  );

  // Return a relative URL that goes through our storage proxy
  // instead of a direct S3/Tigris URL that may have access restrictions
  const cdnUrl = `/api/storage/${objectKey}`;

  return { objectKey, cdnUrl };
}

export async function deleteFromExternalS3(objectKey: string): Promise<void> {
  const client = getS3Client();
  if (!client) {
    throw new Error("External S3 is not configured");
  }

  const config = getExternalS3Config();
  if (!config) {
    throw new Error("External S3 is not configured");
  }

  await client.send(
    new DeleteObjectCommand({
      Bucket: config.bucket,
      Key: objectKey,
    })
  );
}

export async function checkExternalS3ObjectExists(objectKey: string): Promise<boolean> {
  const client = getS3Client();
  if (!client) {
    return false;
  }

  const config = getExternalS3Config();
  if (!config) {
    return false;
  }

  try {
    await client.send(
      new HeadObjectCommand({
        Bucket: config.bucket,
        Key: objectKey,
      })
    );
    return true;
  } catch {
    return false;
  }
}

export async function getFromExternalS3(objectKey: string): Promise<{ stream: ReadableStream | NodeJS.ReadableStream; contentType: string; contentLength: number } | null> {
  const config = getExternalS3Config();
  if (!config) return null;

  const client = getS3Client();
  if (!client) return null;

  const response = await client.send(
    new GetObjectCommand({
      Bucket: config.bucket,
      Key: objectKey,
    })
  );

  if (!response.Body) return null;

  return {
    stream: response.Body as NodeJS.ReadableStream,
    contentType: response.ContentType || "image/png",
    contentLength: response.ContentLength || 0,
  };
}

export function getExternalCdnUrl(objectKey: string): string | null {
  if (!isExternalS3Configured()) {
    return null;
  }
  return `/api/storage/${objectKey}`;
}

/**
 * Resolve a storage URL to a full public URL for external services (e.g. fal.ai).
 * Handles both /api/storage/ proxy paths and already-full URLs.
 */
export function resolvePublicUrl(url: string): string {
  // Already a full URL
  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }

  // Relative proxy path like /api/storage/public/human-models/xxx.webp
  const config = getExternalS3Config();
  if (config && url.startsWith("/api/storage/")) {
    const objectKey = url.replace("/api/storage/", "");
    return `${config.cdnBaseUrl}/${objectKey}`;
  }

  // Fallback: prepend app base URL
  const appUrl = process.env.APP_URL || process.env.RAILWAY_PUBLIC_DOMAIN
    ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
    : `http://localhost:${process.env.PORT || 5000}`;
  return `${appUrl}${url}`;
}
