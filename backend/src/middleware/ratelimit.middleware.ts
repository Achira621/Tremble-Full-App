import { Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import redis from '../config/redis';

// Create rate limiter based on Redis availability
const createRateLimiter = (
    windowMs: number,
    max: number,
    message: string,
    keyGenerator?: (req: Request) => string
) => {
    const config: any = {
        windowMs,
        max,
        message: {
            success: false,
            error: message,
        },
        standardHeaders: true,
        legacyHeaders: false,
        skipFailedRequests: true,
        validate: { trustProxy: false },
    };

    if (keyGenerator) {
        config.keyGenerator = keyGenerator;
    }

    if (redis) {
        config.store = new RedisStore({
            // @ts-ignore - RedisStore types issue
            sendCommand: (...args: string[]) => redis.call(...args),
        });
    }

    return rateLimit(config);
};

// General API rate limiter - 250 requests per 15 minutes (friendly for shared Wi-Fi)
export const apiLimiter = createRateLimiter(
    parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'),
    parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '250'),
    'Too many requests from this network, please try again later',
    (req: Request) => (req as any).user?.id || req.ip || 'unknown'
);

// Auth rate limiter - 20 attempts per 15 min keyed by IP + email (avoids locking out campus/home Wi-Fi)
export const authLimiter = createRateLimiter(
    15 * 60 * 1000,
    20,
    'Too many authentication attempts, please try again later',
    (req: Request) => {
        const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
        return `${req.ip || 'unknown'}:${email || 'anon'}`;
    }
);

// Upload rate limiter - 30 uploads per hour per user (or IP if unauthenticated during signup)
export const uploadLimiter = createRateLimiter(
    60 * 60 * 1000,
    30,
    'Too many upload requests, please try again later',
    (req: Request) => (req as any).user?.id || req.ip || 'unknown'
);

export const userRateLimiter = (_max: number = 50, _windowMinutes: number = 15) => {
    return (_req: Request, _res: Response, next: NextFunction) => {
        next();
    };
};

export default {
    apiLimiter,
    authLimiter,
    uploadLimiter,
    userRateLimiter,
};
