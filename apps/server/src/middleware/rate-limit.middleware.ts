import rateLimit from 'express-rate-limit';
import type { ApiErrorBody } from '@groweasy/shared';
import { env } from '../config/env.js';

/** Rate limits the expensive upload endpoint (CSV parsing + paid AI calls) per client IP. */
export const uploadRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    const body: ApiErrorBody = {
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many import requests. Please wait a few minutes and try again.',
      },
    };
    res.status(429).json(body);
  },
});
