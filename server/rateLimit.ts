import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from './auth.ts';

interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  useUserKey?: boolean;
  message: string;
}

interface Bucket {
  timestamps: number[];
}

const stores = new Map<string, Map<string, Bucket>>();

export function createRateLimiter(options: RateLimitOptions) {
  const bucketMap = new Map<string, Bucket>();
  stores.set(options.keyPrefix, bucketMap);

  return (req: AuthenticatedRequest | Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const authReq = req as AuthenticatedRequest;
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const identity =
      options.useUserKey && authReq.user ? `user:${authReq.user.id}` : `ip:${clientIp}`;
    const key = `${options.keyPrefix}:${identity}`;

    let bucket = bucketMap.get(key);
    if (!bucket) {
      bucket = { timestamps: [] };
      bucketMap.set(key, bucket);
    }

    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= options.maxRequests) {
      const oldest = bucket.timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: options.message,
        retryAfterSeconds: retryAfterSec,
      });
      return;
    }

    bucket.timestamps.push(now);
    next();
  };
}
