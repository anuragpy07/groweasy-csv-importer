import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';
import { logger } from '../utils/logger.js';

loadDotenv();

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),

  // "live" selects whichever concrete LLM adapter is wired up in ai/providers/llm.provider.ts
  // (see that file's header comment for how to swap the underlying model vendor).
  AI_PROVIDER: z.enum(['live', 'mock']).default('live'),
  AI_API_KEY: z.string().trim().optional(),
  // Default model id matches whichever SDK is currently wired into llm.provider.ts — update
  // this alongside that file if you swap in a different vendor's adapter.
  AI_MODEL: z.string().default('claude-haiku-4-5-20251001'),

  MAX_FILE_SIZE_MB: z.coerce.number().positive().default(10),
  MAX_ROWS: z.coerce.number().int().positive().default(20000),

  BATCH_SIZE: z.coerce.number().int().positive().default(25),
  BATCH_CONCURRENCY: z.coerce.number().int().positive().default(3),
  AI_MAX_RETRIES: z.coerce.number().int().nonnegative().default(3),
  AI_RETRY_BASE_DELAY_MS: z.coerce.number().int().nonnegative().default(300),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(20),

  // Number of reverse-proxy hops in front of this server (Railway/Render/Vercel/nginx are all
  // typically 1). Only set this to how many proxies you actually control — trusting a hop that
  // doesn't exist lets clients spoof X-Forwarded-For to bypass rate limiting.
  TRUST_PROXY: z.coerce.number().int().nonnegative().default(0),
});

/**
 * Validates `process.env` once at startup and fails fast with a readable error instead of
 * letting the app boot into an undefined state. This is the only place in the codebase
 * allowed to read `process.env` directly.
 */
function loadEnv() {
  const parsed = EnvSchema.safeParse(process.env);

  if (!parsed.success) {
    logger.error({ issues: parsed.error.flatten().fieldErrors }, 'Invalid environment configuration');
    process.exit(1);
  }

  const raw = parsed.data;
  const requestedLiveWithoutKey = raw.AI_PROVIDER === 'live' && !raw.AI_API_KEY;

  if (requestedLiveWithoutKey) {
    logger.warn(
      'AI_API_KEY is not set — falling back to the deterministic mock AI provider. ' +
        'Set AI_API_KEY in your .env to enable real AI-powered extraction.',
    );
  }

  return {
    ...raw,
    AI_PROVIDER: requestedLiveWithoutKey ? ('mock' as const) : raw.AI_PROVIDER,
    CORS_ORIGINS: raw.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean),
    MAX_FILE_SIZE_BYTES: raw.MAX_FILE_SIZE_MB * 1024 * 1024,
    isProduction: raw.NODE_ENV === 'production',
    isTest: raw.NODE_ENV === 'test',
  };
}

export const env = loadEnv();
export type Env = typeof env;
