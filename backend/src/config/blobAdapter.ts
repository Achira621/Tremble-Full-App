import crypto from 'crypto';
import sharp from 'sharp';
import { put } from '@vercel/blob';

export interface StoredBlobResult {
    hash: string;
    url: string;
    mimeType: string;
    size: number;
    originalSize: number;
    storage: 'vercel-blob';
}

export function isVercelBlobConfigured(): boolean {
    return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

/**
 * Compresses image to WebP (max 1080px, q78, EXIF stripped) and stores it
 * content-addressed in Vercel Blob CDN (1 GB free, zero DB bloat).
 */
export async function storeVercelBlobMedia(rawBuffer: Buffer): Promise<StoredBlobResult> {
    const originalSize = rawBuffer.length;
    const processed = await sharp(rawBuffer)
        .rotate()
        .resize({ width: 1080, height: 1350, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 78, effort: 4 })
        .toBuffer();

    const hash = crypto.createHash('sha256').update(processed).digest('hex');
    const pathname = `media/${hash.slice(0, 2)}/${hash}.webp`;

    const blob = await put(pathname, processed, {
        access: 'public',
        contentType: 'image/webp',
        addRandomSuffix: false,
        allowOverwrite: true,
        cacheControlMaxAge: 31536000,
    });

    return {
        hash,
        url: blob.url,
        mimeType: 'image/webp',
        size: processed.length,
        originalSize,
        storage: 'vercel-blob',
    };
}
