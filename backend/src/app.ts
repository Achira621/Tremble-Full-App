import express, { Application, Request, Response } from 'express';
import path from 'path';
import multer from 'multer';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import hpp from 'hpp';

// Routes
import authRoutes from './routes/auth.routes';
import userRoutes from './routes/user.routes';
import postRoutes from './routes/post.routes';
import connectionRoutes from './routes/connection.routes';
import matchRoutes from './routes/match.routes';
import discoveryRoutes from './routes/discovery.routes';
import glimpseRoutes from './routes/glimpses.routes';
import engagementRoutes from './routes/engagement.routes';
import messageRoutes from './routes/message.routes';
import bookRoutes from './routes/book.routes';

// Middleware
import { errorHandler } from './middleware/error.middleware';
import { apiLimiter } from './middleware/ratelimit.middleware';
import { logger } from './utils/logger';
import { insforge, isLocalDb, isNeonDb } from './config/database'; // NEW db client
import { storeNeonMedia, getNeonMedia, getNeonMediaStats } from './config/neonAdapter';
import { isVercelBlobConfigured, storeVercelBlobMedia } from './config/blobAdapter';

const app: Application = express();

// Trust proxy for Vercel / serverless deployments
app.set('trust proxy', 1);

// Security middleware (allow cross-origin images/uploads between :5173 and :3000)
app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
})); // Set security headers
app.use(hpp()); // Prevent HTTP parameter pollution

// CORS (always allow localhost + Vercel app + configured CORS_ORIGIN)
const allowedOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
const corsOptions = {
    origin: (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
        if (!origin) return cb(null, true);
        if (
            allowedOrigins.length === 0 ||
            allowedOrigins.includes(origin) ||
            /^https:\/\/tremble.*\.vercel\.app$/i.test(origin) ||
            /^https?:\/\/(www\.)?tremble\.work\.gd$/i.test(origin) ||
            /^https:\/\/achira621\.github\.io$/i.test(origin) ||
            /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)
        ) {
            return cb(null, true);
        }
        return cb(null, false);
    },
    credentials: true,
};
app.use(cors(corsOptions));

// Compression middleware for response optimization
app.use(compression());

// Body parser
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Logging
if (process.env.NODE_ENV === 'development') {
    app.use(morgan('dev'));
} else {
    app.use(morgan('combined', {
        stream: {
            write: (message: string) => logger.info(message.trim()),
        },
    }));
}

// Serve static files (uploads)
app.use('/uploads', express.static('uploads'));
// Serve legacy local uploads
app.use('/local-uploads', express.static(path.resolve(__dirname, '../../local-server/data/uploads')));

// Meta/Haystack-inspired content-addressed media delivery (local mode)
if (isLocalDb && typeof insforge.serveMedia === 'function') {
    app.get('/media/:hash/:variant', insforge.serveMedia);
    app.get('/media/:hash', insforge.serveMedia);
    app.get('/api/media/stats', (_req: Request, res: Response) => {
        res.status(200).json({ success: true, data: insforge.getMediaStats() });
    });
}

// Unified content-addressed media upload endpoint (used by Onboarding & replaces Cloudinary)
const mediaUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
});

app.post('/api/media/upload', mediaUpload.any(), async (req: Request, res: Response) => {
    try {
        const files = (req as any).files as Express.Multer.File[] | undefined;
        const file = files && files.length > 0 ? files[0] : (req as any).file;
        if (!file || !file.buffer) {
            return res.status(400).json({ success: false, error: 'No image file provided' });
        }

        if (isVercelBlobConfigured()) {
            const stored = await storeVercelBlobMedia(file.buffer);
            return res.status(201).json({ success: true, data: stored });
        }

        if (isNeonDb) {
            const stored = await storeNeonMedia(file.buffer);
            return res.status(201).json({ success: true, data: stored });
        }

        if (isLocalDb) {
            const { data, error } = await insforge.storage.from('photos').upload(file.originalname || `upload_${Date.now()}.webp`, file.buffer);
            if (error) throw error;
            return res.status(201).json({ success: true, data });
        }

        return res.status(503).json({ success: false, error: 'No media storage backend configured' });
    } catch (error: any) {
        return res.status(500).json({ success: false, error: error.message || 'Media upload failed' });
    }
});

// Neon Postgres content-addressed media stats & immutable streaming
if (isNeonDb) {
    app.get('/api/media/stats', async (_req: Request, res: Response) => {
        try {
            return res.status(200).json({ success: true, data: await getNeonMediaStats() });
        } catch (error: any) {
            return res.status(500).json({ success: false, error: error.message });
        }
    });

    app.get('/api/media/:hash', async (req: Request, res: Response) => {
        try {
            const hash = String(req.params.hash || '').replace(/[^a-f0-9]/gi, '').toLowerCase();
            if (!/^[a-f0-9]{64}$/.test(hash)) {
                return res.status(400).json({ success: false, error: 'Invalid media hash' });
            }
            const etag = `"${hash}"`;
            if (req.headers['if-none-match'] === etag) {
                return res.status(304).end();
            }
            const asset = await getNeonMedia(hash);
            if (!asset) {
                return res.status(404).json({ success: false, error: 'Media not found' });
            }
            res.setHeader('Content-Type', asset.mime_type || 'image/webp');
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            res.setHeader('ETag', etag);
            res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
            return res.send(asset.data);
        } catch (error: any) {
            return res.status(500).json({ success: false, error: error.message });
        }
    });
}

// Debug middleware - log every request
app.use((req: Request, _res: Response, next) => {
    console.log(`[REQ] ${req.method} ${req.originalUrl} (path: ${req.path})`);
    next();
});

// Health check
app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({
        success: true,
        message: 'Server is running',
        timestamp: new Date().toISOString(),
    });
});

// /api/health for Vercel (Vercel only routes /api/* to backend)
app.get('/api/health', (_req: Request, res: Response) => {
    res.status(200).json({
        success: true,
        message: 'API server is running',
        env: {
            NODE_ENV: process.env.NODE_ENV,
            hasDatabaseUrl: !!process.env.DATABASE_URL,
            hasInsforgeUrl: !!process.env.VITE_INSFORGE_URL,
            hasJwtSecret: !!process.env.JWT_SECRET,
        },
        timestamp: new Date().toISOString(),
    });
});

// Debug route
app.get('/api/debug', (_req: Request, res: Response) => {
    res.status(200).json({
        success: true,
        message: 'Express routes are working!',
        registeredRoutes: [
            '/api/auth/*',
            '/api/users/*',
            '/api/posts/*',
            '/api/connections/*',
            '/api/matches/*',
            '/api/discovery/*',
            '/api/glimpses/*',
            '/api/engagement/*',
        ],
    });
});

// DB status check via InsForge
app.get('/api/db-status', async (_req: Request, res: Response) => {
    try {
        // Run a simple query to verify the InsForge connection
        const { error } = await insforge.database.from('users').select('id').limit(1);

        if (error) throw error;

        res.json({
            success: true,
            dbState: 'connected',
            host: isNeonDb ? 'neon-postgres' : isLocalDb ? 'local-sqlite' : 'insforge-postgresql',
            db: isNeonDb ? 'neondb' : isLocalDb ? insforge.dbPath : 'public',
        });
    } catch (err: any) {
        res.json({ success: false, dbState: 'disconnected', error: err.message });
    }
});

// API routes with rate limiting
app.use('/api/auth', authRoutes);
app.use('/api/users', apiLimiter, userRoutes);
app.use('/api/posts', apiLimiter, postRoutes);
app.use('/api/connections', apiLimiter, connectionRoutes);
app.use('/api/matches', apiLimiter, matchRoutes);
app.use('/api/discovery', apiLimiter, discoveryRoutes);
app.use('/api/glimpses', apiLimiter, glimpseRoutes);
app.use('/api/engagement', apiLimiter, engagementRoutes);
app.use('/api/messages', apiLimiter, messageRoutes);
app.use('/api/books', apiLimiter, bookRoutes);

// 404 handler
app.use((_req: Request, res: Response) => {
    console.log(`[404] ${_req.method} ${_req.originalUrl} - Route not found`);
    res.status(404).json({
        success: false,
        error: 'Route not found',
        path: _req.originalUrl,
    });
});

// Error handler (must be last)
app.use(errorHandler);

export default app;
