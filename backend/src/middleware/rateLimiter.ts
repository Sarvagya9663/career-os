import rateLimit from 'express-rate-limit';
import { Request, Response } from 'express';

/** General API rate limiter — 120 req/min per IP */
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req: Request, res: Response) => {
    res.status(429).json({ error: 'Too many requests — slow down' });
  },
});

/** Stricter limiter for AI-heavy endpoints — 20 req/min per IP */
export const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req: Request, res: Response) => {
    res.status(429).json({ error: 'AI analysis rate limit reached — wait a moment' });
  },
});

/** Scan trigger limiter — 5 per hour */
export const scanLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req: Request, res: Response) => {
    res.status(429).json({ error: 'Scan rate limit: max 5 manual scans per hour' });
  },
});
