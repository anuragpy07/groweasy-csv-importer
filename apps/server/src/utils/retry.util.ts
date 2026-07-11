export interface RetryOptions {
  maxRetries: number;
  baseDelayMs: number;
  onRetry?: (attempt: number, error: unknown) => void;
  shouldRetry?: (error: unknown) => boolean;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Runs `fn`, retrying on failure with exponential backoff + jitter. Used to make AI batch
 * calls resilient to transient network errors and malformed-JSON responses without
 * hammering the provider on a fixed interval (jitter avoids thundering-herd retries when
 * many batches fail around the same time).
 */
export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions): Promise<T> {
  const { maxRetries, baseDelayMs, onRetry, shouldRetry = () => true } = options;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const isLastAttempt = attempt === maxRetries;

      if (isLastAttempt || !shouldRetry(error)) {
        throw error;
      }

      onRetry?.(attempt + 1, error);
      const backoff = baseDelayMs * 2 ** attempt;
      const jitter = Math.random() * baseDelayMs;
      await sleep(backoff + jitter);
    }
  }

  // Unreachable: the loop above always returns or throws. Satisfies the compiler.
  throw lastError;
}
