import { Router } from 'express';
import { getFromExternalS3 } from '../services/external-s3-storage';
import { Readable } from 'stream';

const router = Router();

/**
 * GET /api/storage/*
 * Proxy route to serve files from S3 storage through the CDP app URL.
 * This avoids exposing direct S3/Tigris URLs which may have access restrictions.
 */
router.get('/*', async (req, res) => {
  try {
    const objectKey = req.params[0];
    if (!objectKey) {
      return res.status(400).json({ error: 'Object key is required' });
    }

    const result = await getFromExternalS3(objectKey);
    if (!result) {
      return res.status(404).json({ error: 'File not found' });
    }

    res.setHeader('Content-Type', result.contentType);
    if (result.contentLength) {
      res.setHeader('Content-Length', result.contentLength);
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

    // Pipe the S3 stream to the response
    const nodeStream = result.stream as NodeJS.ReadableStream;
    if (nodeStream instanceof Readable) {
      nodeStream.pipe(res);
    } else {
      // Web ReadableStream fallback
      const reader = (result.stream as ReadableStream).getReader();
      const pump = async () => {
        while (true) {
          const { done, value } = await reader.read();
          if (done) { res.end(); return; }
          res.write(value);
        }
      };
      pump().catch((err) => {
        console.error('Storage proxy stream error:', err);
        if (!res.headersSent) res.status(500).end();
      });
    }
  } catch (error: any) {
    console.error('Storage proxy error:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to retrieve file' });
    }
  }
});

export default router;
