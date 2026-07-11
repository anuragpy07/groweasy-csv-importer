import { describe, expect, it, vi } from 'vitest';
import type { UploadSseEvent } from '@groweasy/shared';
import { createBatches, runExtraction } from '../../src/services/extraction.service.js';

describe('createBatches', () => {
  it('splits rows into fixed-size batches and tracks absolute row offsets', () => {
    const rows = Array.from({ length: 7 }, (_, i) => ({ id: String(i) }));
    const batches = createBatches(rows, 3);

    expect(batches).toHaveLength(3);
    expect(batches[0]).toMatchObject({ index: 0, rowStart: 0, rowEnd: 2 });
    expect(batches[1]).toMatchObject({ index: 1, rowStart: 3, rowEnd: 5 });
    expect(batches[2]).toMatchObject({ index: 2, rowStart: 6, rowEnd: 6 });
    expect(batches[2]?.rows).toHaveLength(1);
  });

  it('returns no batches for an empty row set', () => {
    expect(createBatches([], 25)).toEqual([]);
  });
});

describe('runExtraction (against the mock provider, no API key configured in test env)', () => {
  it('produces records and stats end-to-end for a small CSV-derived row set', async () => {
    const headers = ['Name', 'Email', 'Phone'];
    const rows = [
      { Name: 'Alice', Email: 'alice@example.com', Phone: '9876543210' },
      { Name: 'No Contact', Email: '', Phone: '' },
    ];

    const events: UploadSseEvent[] = [];
    const payload = await runExtraction(headers, rows, (event) => events.push(event));

    expect(payload.records).toHaveLength(1);
    expect(payload.records[0]?.email).toBe('alice@example.com');
    expect(payload.skipped).toHaveLength(1);
    expect(payload.stats).toMatchObject({ totalRows: 2, imported: 1, skipped: 1, batchesFailed: 0 });

    const eventTypes = events.map((e) => e.type);
    expect(eventTypes).toContain('batches:planned');
    expect(eventTypes).toContain('batch:start');
    expect(eventTypes).toContain('batch:complete');
  });

  it('emits batch:failed and still returns partial results when a batch provider throws repeatedly', async () => {
    vi.resetModules();
    vi.doMock('../../src/ai/provider-factory.js', () => ({
      getAiProvider: () => ({
        name: 'always-fails',
        extractBatch: () => Promise.reject(new Error('provider is down')),
      }),
    }));

    const { runExtraction: runExtractionWithFailingProvider } = await import('../../src/services/extraction.service.js');

    vi.useFakeTimers();
    const events: UploadSseEvent[] = [];
    const resultPromise = runExtractionWithFailingProvider(
      ['Name', 'Email'],
      [{ Name: 'A', Email: 'a@x.com' }],
      (event) => events.push(event),
    );
    await vi.runAllTimersAsync();
    const payload = await resultPromise;
    vi.useRealTimers();

    expect(payload.records).toHaveLength(0);
    expect(payload.skipped).toHaveLength(1);
    expect(payload.skipped[0]?.reason).toBe('ai_batch_failed');
    expect(payload.stats.batchesFailed).toBe(1);
    expect(events.some((e) => e.type === 'batch:failed')).toBe(true);

    vi.doUnmock('../../src/ai/provider-factory.js');
    vi.resetModules();
  });

  it('never calls the AI provider once the signal is already aborted (cancellation must stop spend)', async () => {
    vi.resetModules();
    const extractBatchSpy = vi.fn();
    vi.doMock('../../src/ai/provider-factory.js', () => ({
      getAiProvider: () => ({ name: 'spy', extractBatch: extractBatchSpy }),
    }));

    const { runExtraction: runExtractionWithSpyProvider } = await import('../../src/services/extraction.service.js');

    const controller = new AbortController();
    controller.abort();

    // More than one default-sized batch worth of rows, so a bug that only skips the *first*
    // batch wouldn't be caught by a single-batch test.
    const rows = Array.from({ length: 30 }, (_, i) => ({ Name: `Person ${i}`, Email: `p${i}@x.com` }));
    const payload = await runExtractionWithSpyProvider(['Name', 'Email'], rows, () => {}, controller.signal);

    expect(extractBatchSpy).not.toHaveBeenCalled();
    expect(payload.records).toHaveLength(0);
    expect(payload.stats.batchesFailed).toBe(0);

    vi.doUnmock('../../src/ai/provider-factory.js');
    vi.resetModules();
  });

  it('does not retry a non-retryable AIProviderError (e.g. an invalid API key)', async () => {
    vi.resetModules();
    // `resetModules` reloads the whole module graph, so `AIProviderError` must be re-imported
    // here too — otherwise this test's `AIProviderError` and extraction.service.ts's freshly
    // reloaded `AIProviderError` would be two distinct classes, and `instanceof` would (rightly)
    // say they don't match, which is exactly the kind of module-identity trap this comment is
    // here to stop the next person from re-introducing.
    const { AIProviderError: FreshAIProviderError } = await import('../../src/errors/app-errors.js');
    const extractBatchSpy = vi.fn().mockRejectedValue(new FreshAIProviderError('bad key', undefined, false));
    vi.doMock('../../src/ai/provider-factory.js', () => ({
      getAiProvider: () => ({ name: 'spy', extractBatch: extractBatchSpy }),
    }));

    const { runExtraction: runExtractionWithSpyProvider } = await import('../../src/services/extraction.service.js');

    const payload = await runExtractionWithSpyProvider(
      ['Name', 'Email'],
      [{ Name: 'A', Email: 'a@x.com' }],
      () => {},
    );

    // AI_MAX_RETRIES defaults to 3 (4 attempts total) — a non-retryable error must short-circuit
    // after the very first attempt instead of burning through every retry on a guaranteed failure.
    expect(extractBatchSpy).toHaveBeenCalledTimes(1);
    expect(payload.stats.batchesFailed).toBe(1);

    vi.doUnmock('../../src/ai/provider-factory.js');
    vi.resetModules();
  });
});
