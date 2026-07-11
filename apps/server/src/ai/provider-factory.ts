import { env } from '../config/env.js';
import { LLMProvider } from './providers/llm.provider.js';
import { MockAiProvider } from './providers/mock.provider.js';
import type { AIProvider } from './providers/ai-provider.interface.js';

let cachedProvider: AIProvider | undefined;

/**
 * Resolves the active AI provider from `env.AI_PROVIDER` (already resolved to "mock" at
 * startup if "live" was requested without an API key — see `config/env.ts`). Cached as a
 * singleton so the underlying SDK client is reused across requests instead of being
 * reconstructed per upload.
 */
export function getAiProvider(): AIProvider {
  if (cachedProvider) return cachedProvider;

  if (env.AI_PROVIDER === 'live' && env.AI_API_KEY) {
    cachedProvider = new LLMProvider(env.AI_API_KEY);
  } else {
    cachedProvider = new MockAiProvider();
  }

  return cachedProvider;
}
