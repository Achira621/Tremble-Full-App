/**
 * Meta/Instagram-Inspired Self-Hosted Media Engine (No Cloudinary Required)
 *
 * Key ideas adapted from Meta Haystack / f4 / Instagram image ladder:
 *  1. Content-Addressed Deduplication (SHA-256): identical photos stored ONCE.
 *  2. Sharded Blob Layout (blobs/aa/bb/<hash>_<variant>.webp): O(1) directory lookups.
 *  3. Responsive Multi-Variant WebP Ladder: full (1080px), medium (600px), thumb (150px).
 *  4. Automatic EXIF/Metadata Stripping: smaller files + better user privacy.
 *  5. Immutable HTTP Caching & Streaming: Cache-Control immutable, ETag/304, fs.createReadStream.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { MEDIA_BLOBS_DIR, initDatabase } = require('./init-db');

// Load sharp from backend/node_modules (zero duplicate installs)
let sharp = null;
try {
    sharp = require(path.resolve(__dirname, '../backend/node_modules/sharp'));
} catch {
    try {
        sharp = require('sharp');
    } catch {
        sharp = null;
    }
}

const VARIANTS = [
    { name: 'full', width: 1080, height: null, fit: 'inside', quality: 82 },
    { name: 'medium', width: 600, height: null, fit: 'inside', quality: 80 },
    { name: 'thumb', width: 150, height: 150, fit: 'cover', quality: 74 },
];

let _db = null;
function getDb() {
    if (!_db) _db = initDatabase();
    return _db;
}

function sha256(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex');
}

function getShardDir(hash) {
    return path.join(MEDIA_BLOBS_DIR, hash.slice(0, 2), hash.slice(2, 4));
}

function getVariantPath(hash, variantName, ext = 'webp') {
    return path.join(getShardDir(hash), `${hash}_${variantName}.${ext}`);
}

function getPublicMediaUrl(hash, variant = 'full') {
    const port = process.env.PORT || 3000;
    const base = process.env.LOCAL_PUBLIC_URL || `http://localhost:${port}`;
    return variant === 'full'
        ? `${base}/media/${hash}`
        : `${base}/media/${hash}?v=${variant}`;
}

async function normalizeToBuffer(input) {
    if (Buffer.isBuffer(input)) return input;
    if (input instanceof Uint8Array) return Buffer.from(input);
    if (typeof input === 'string') return Buffer.from(input);
    if (input && typeof input.arrayBuffer === 'function') {
        return Buffer.from(await input.arrayBuffer());
    }
    throw new Error('Unsupported media buffer input');
}

/**
 * Ingest a media buffer into the sharded content-addressed store.
 * Returns canonical hash, deduplicated flag, variant URLs, and byte savings.
 */
async function storeMedia(input, { bucket = 'photos', alias = null } = {}) {
    const db = getDb();
    const rawBuffer = await normalizeToBuffer(input);
    const hash = sha256(rawBuffer);
    const now = new Date().toISOString();

    const existing = db.prepare('SELECT * FROM media_assets WHERE hash = ? LIMIT 1').get(hash);
    if (existing) {
        db.prepare('UPDATE media_assets SET ref_count = ref_count + 1, last_accessed_at = ? WHERE hash = ?')
            .run(now, hash);
        if (alias) {
            db.prepare('INSERT OR REPLACE INTO media_aliases (alias, hash, bucket, created_at) VALUES (?, ?, ?, ?)')
                .run(path.basename(alias), hash, bucket, now);
        }
        return {
            hash,
            deduplicated: true,
            url: getPublicMediaUrl(hash, 'full'),
            variants: {
                full: getPublicMediaUrl(hash, 'full'),
                medium: getPublicMediaUrl(hash, 'medium'),
                thumb: getPublicMediaUrl(hash, 'thumb'),
            },
            originalSize: existing.original_size,
            storedSize: existing.stored_size,
        };
    }

    const shardDir = getShardDir(hash);
    fs.mkdirSync(shardDir, { recursive: true });

    let width = null;
    let height = null;
    let mimeType = 'image/webp';
    let storedSize = 0;
    const savedVariants = {};

    if (sharp) {
        try {
            // Auto-orient from EXIF, then strip metadata by default for privacy & size
            const meta = await sharp(rawBuffer).rotate().metadata();
            width = meta.width || null;
            height = meta.height || null;

            for (const v of VARIANTS) {
                const outPath = getVariantPath(hash, v.name, 'webp');
                const buf = await sharp(rawBuffer)
                    .rotate()
                    .resize(v.width, v.height, {
                        fit: v.fit,
                        position: 'center',
                        withoutEnlargement: v.fit === 'inside',
                    })
                    .webp({ quality: v.quality, effort: 4 })
                    .toBuffer();
                fs.writeFileSync(outPath, buf);
                storedSize += buf.length;
                savedVariants[v.name] = { file: path.basename(outPath), size: buf.length };
            }
        } catch {
            // Fallback to raw storage if input isn't a decodable image
            mimeType = 'application/octet-stream';
            const rawPath = getVariantPath(hash, 'full', 'bin');
            fs.writeFileSync(rawPath, rawBuffer);
            storedSize = rawBuffer.length;
            savedVariants.full = { file: path.basename(rawPath), size: rawBuffer.length };
        }
    } else {
        const rawPath = getVariantPath(hash, 'full', 'bin');
        fs.writeFileSync(rawPath, rawBuffer);
        storedSize = rawBuffer.length;
        savedVariants.full = { file: path.basename(rawPath), size: rawBuffer.length };
    }

    db.prepare(`
        INSERT INTO media_assets (hash, mime_type, width, height, original_size, stored_size, variants_json, ref_count, created_at, last_accessed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(hash, mimeType, width, height, rawBuffer.length, storedSize, JSON.stringify(savedVariants), now, now);

    if (alias) {
        db.prepare('INSERT OR REPLACE INTO media_aliases (alias, hash, bucket, created_at) VALUES (?, ?, ?, ?)')
            .run(path.basename(alias), hash, bucket, now);
    }

    return {
        hash,
        deduplicated: false,
        url: getPublicMediaUrl(hash, 'full'),
        variants: {
            full: getPublicMediaUrl(hash, 'full'),
            medium: getPublicMediaUrl(hash, 'medium'),
            thumb: getPublicMediaUrl(hash, 'thumb'),
        },
        originalSize: rawBuffer.length,
        storedSize,
    };
}

function resolveUrlByAlias(alias, variant = 'full') {
    const db = getDb();
    const safeAlias = path.basename(alias);
    const row = db.prepare('SELECT hash FROM media_aliases WHERE alias = ? LIMIT 1').get(safeAlias);
    if (row && row.hash) {
        return getPublicMediaUrl(row.hash, variant);
    }
    // Fallback for legacy pre-engine files in uploads/photos/
    const port = process.env.PORT || 3000;
    const base = process.env.LOCAL_PUBLIC_URL || `http://localhost:${port}`;
    return `${base}/local-uploads/photos/${safeAlias}`;
}

function serveMedia(req, res) {
    try {
        const hash = String(req.params.hash || '').replace(/[^a-f0-9]/gi, '').toLowerCase();
        const requestedVariant = String(req.params.variant || req.query.v || 'full').toLowerCase();
        const variant = ['full', 'medium', 'thumb'].includes(requestedVariant) ? requestedVariant : 'full';

        if (!/^[a-f0-9]{64}$/.test(hash)) {
            return res.status(400).json({ success: false, error: 'Invalid media hash' });
        }

        const etag = `"${hash}-${variant}"`;
        if (req.headers['if-none-match'] === etag) {
            return res.status(304).end();
        }

        const db = getDb();
        const asset = db.prepare('SELECT * FROM media_assets WHERE hash = ? LIMIT 1').get(hash);
        if (!asset) {
            return res.status(404).json({ success: false, error: 'Media asset not found' });
        }

        const variants = JSON.parse(asset.variants_json || '{}');
        const chosen = variants[variant] || variants.full;
        if (!chosen || !chosen.file) {
            return res.status(404).json({ success: false, error: 'Media variant not found' });
        }

        const filePath = path.join(getShardDir(hash), path.basename(chosen.file));
        if (!fs.existsSync(filePath)) {
            return res.status(404).json({ success: false, error: 'Media blob missing on disk' });
        }

        res.setHeader('Content-Type', asset.mime_type || 'image/webp');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('ETag', etag);
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('X-Media-Variant', variant);
        res.setHeader('X-Media-Sharded', `${hash.slice(0, 2)}/${hash.slice(2, 4)}`);

        return fs.createReadStream(filePath).pipe(res);
    } catch (error) {
        return res.status(500).json({ success: false, error: error.message });
    }
}

function getMediaStats() {
    const db = getDb();
    const row = db.prepare(`
        SELECT
            COUNT(*) AS uniqueAssets,
            COALESCE(SUM(ref_count), 0) AS totalReferences,
            COALESCE(SUM(original_size), 0) AS totalOriginalBytes,
            COALESCE(SUM(stored_size), 0) AS totalStoredBytes,
            COALESCE(SUM(original_size * ref_count), 0) AS logicalBytesWithoutDedup
        FROM media_assets
    `).get();

    const dedupSavedCount = Math.max(0, (row.totalReferences || 0) - (row.uniqueAssets || 0));
    const logicalBytes = row.logicalBytesWithoutDedup || 0;
    const storedBytes = row.totalStoredBytes || 0;
    const savingsPct = logicalBytes > 0
        ? Math.round(((logicalBytes - storedBytes) / logicalBytes) * 1000) / 10
        : 0;

    return {
        engine: 'local-haystack-content-addressed',
        blobsDir: MEDIA_BLOBS_DIR,
        uniqueAssets: row.uniqueAssets || 0,
        totalReferences: row.totalReferences || 0,
        dedupHits: dedupSavedCount,
        totalOriginalMB: Math.round((row.totalOriginalBytes || 0) / 1024 / 1024 * 1000) / 1000,
        totalStoredMB: Math.round(storedBytes / 1024 / 1024 * 1000) / 1000,
        logicalWithoutDedupMB: Math.round(logicalBytes / 1024 / 1024 * 1000) / 1000,
        efficiencySavingsPct: savingsPct,
        variantsPerImage: VARIANTS.map((v) => `${v.name}(${v.width}px webp q${v.quality})`),
    };
}

module.exports = {
    MEDIA_BLOBS_DIR,
    storeMedia,
    resolveUrlByAlias,
    serveMedia,
    getMediaStats,
    getPublicMediaUrl,
};
