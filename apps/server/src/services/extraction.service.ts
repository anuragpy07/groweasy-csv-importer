import { randomUUID } from 'node:crypto';
import {
  CRM_STATUS_VALUES,
  DATA_SOURCE_VALUES,
  type CrmRecord,
  type ImportStats,
  type SkipReason,
  type SkippedRecord,
  type UploadResponsePayload,
  type UploadSseEvent,
} from '@groweasy/shared';
import { env } from '../config/env.js';
import { getAiProvider } from '../ai/provider-factory.js';
import { AIProviderError } from '../errors/app-errors.js';
import { sanitizeDraft, sanitizeEnum, type AiCrmDraft } from '../schemas/ai-response.schema.js';
import { createConcurrencyPool } from '../utils/concurrency.util.js';
import { logger } from '../utils/logger.js';
import { withRetry } from '../utils/retry.util.js';
import { normalizeAndDeduplicate } from './normalization.service.js';

function isRetryable(error: unknown): boolean {
  return error instanceof AIProviderError ? error.retryable : true;
}

export interface Batch {
  index: number;
  rowStart: number;
  rowEnd: number;
  rows: Array<Record<string, string>>;
}

/** Splits the full row set into fixed-size batches, tracking each batch's absolute row offset. */
export function createBatches(rows: Array<Record<string, string>>, batchSize: number): Batch[] {
  const batches: Batch[] = [];
  for (let start = 0; start < rows.length; start += batchSize) {
    const chunk = rows.slice(start, start + batchSize);
    batches.push({ index: batches.length, rowStart: start, rowEnd: start + chunk.length - 1, rows: chunk });
  }
  return batches;
}

function buildSkippedRecord(
  sourceRow: number,
  reason: SkipReason,
  message: string,
  row: Record<string, string>,
  headers: string[],
): SkippedRecord {
  const raw: Record<string, string> = {};
  headers.forEach((header) => {
    raw[header] = row[header] ?? '';
  });
  return { sourceRow, reason, message, raw };
}

/**
 * Converts one batch's raw AI drafts into absolute, schema-clean `CrmRecord`s and
 * `SkippedRecord`s. This is where defense-in-depth against the model lives: a record is
 * skipped (never trusted as-is) if it lacks both email and phone even when the AI included
 * it in `records`, enum values are re-validated against the allowed lists, and any row index
 * the AI silently failed to account for is still surfaced as skipped rather than vanishing.
 */
function materializeBatch(
  batch: Batch,
  drafts: AiCrmDraft[],
  skippedRowIndexes: number[],
  headers: string[],
): { records: CrmRecord[]; skipped: SkippedRecord[] } {
  const records: CrmRecord[] = [];
  const skipped: SkippedRecord[] = [];
  const accountedFor = new Set<number>();

  for (const rawDraft of drafts) {
    const draft = sanitizeDraft(rawDraft);
    accountedFor.add(draft.rowIndex);
    const absoluteRow = batch.rowStart + draft.rowIndex;
    const sourceRawRow = batch.rows[draft.rowIndex] ?? {};

    if (!draft.email && !draft.mobile_without_country_code) {
      skipped.push(
        buildSkippedRecord(
          absoluteRow,
          'missing_contact_info',
          'Row has neither an email nor a phone number.',
          sourceRawRow,
          headers,
        ),
      );
      continue;
    }

    records.push({
      id: randomUUID(),
      sourceRow: absoluteRow,
      created_at: draft.created_at,
      name: draft.name,
      email: draft.email,
      country_code: draft.country_code,
      mobile_without_country_code: draft.mobile_without_country_code,
      company: draft.company,
      city: draft.city,
      state: draft.state,
      country: draft.country,
      lead_owner: draft.lead_owner,
      crm_status: sanitizeEnum(draft.crm_status, CRM_STATUS_VALUES),
      crm_note: draft.crm_note,
      data_source: sanitizeEnum(draft.data_source, DATA_SOURCE_VALUES),
      possession_time: draft.possession_time,
      description: draft.description,
    });
  }

  for (const rowIndex of skippedRowIndexes) {
    if (accountedFor.has(rowIndex)) continue;
    accountedFor.add(rowIndex);
    skipped.push(
      buildSkippedRecord(
        batch.rowStart + rowIndex,
        'missing_contact_info',
        'AI determined this row has no usable contact information.',
        batch.rows[rowIndex] ?? {},
        headers,
      ),
    );
  }

  batch.rows.forEach((row, rowIndex) => {
    if (accountedFor.has(rowIndex)) return;
    skipped.push(
      buildSkippedRecord(
        batch.rowStart + rowIndex,
        'invalid_ai_output',
        'AI response did not account for this row.',
        row,
        headers,
      ),
    );
  });

  return { records, skipped };
}

export type ExtractionEmitter = (event: UploadSseEvent) => void;

/**
 * Orchestrates the whole AI extraction pipeline: batch → bounded-concurrency dispatch →
 * per-batch retry with backoff → materialize/validate → merge → normalize/dedupe. A batch
 * that exhausts its retries does not fail the whole import — its rows are marked skipped and
 * every other batch's results are still returned, matching the assignment's requirement for
 * graceful, partial-failure-tolerant processing.
 */
export async function runExtraction(
  headers: string[],
  rows: Array<Record<string, string>>,
  emit: ExtractionEmitter,
  signal?: AbortSignal,
): Promise<UploadResponsePayload> {
  const startedAt = Date.now();
  const provider = getAiProvider();
  const batches = createBatches(rows, env.BATCH_SIZE);

  emit({ type: 'batches:planned', totalBatches: batches.length, batchSize: env.BATCH_SIZE });

  const limit = createConcurrencyPool(env.BATCH_CONCURRENCY);
  let batchesFailed = 0;

  const results = await Promise.all(
    batches.map((batch) =>
      limit(async () => {
        // The client disconnected (e.g. hit "Cancel") since this batch was queued — skip it
        // entirely rather than spend an AI call on a result nobody will ever receive.
        if (signal?.aborted) {
          return { records: [] as CrmRecord[], skipped: [] as SkippedRecord[] };
        }

        emit({
          type: 'batch:start',
          batchIndex: batch.index,
          totalBatches: batches.length,
          rowStart: batch.rowStart,
          rowEnd: batch.rowEnd,
        });

        try {
          const response = await withRetry(() => provider.extractBatch({ headers, rows: batch.rows }, signal), {
            maxRetries: env.AI_MAX_RETRIES,
            baseDelayMs: env.AI_RETRY_BASE_DELAY_MS,
            shouldRetry: (error) => !signal?.aborted && isRetryable(error),
            onRetry: (attempt, error) => {
              emit({
                type: 'batch:retry',
                batchIndex: batch.index,
                totalBatches: batches.length,
                attempt,
                maxAttempts: env.AI_MAX_RETRIES,
                reason: error instanceof Error ? error.message : 'Unknown error',
              });
            },
          });

          const { records, skipped } = materializeBatch(
            batch,
            response.records,
            response.skippedRowIndexes,
            headers,
          );

          emit({
            type: 'batch:complete',
            batchIndex: batch.index,
            totalBatches: batches.length,
            extracted: records.length,
            skipped: skipped.length,
          });

          return { records, skipped };
        } catch (error) {
          if (signal?.aborted) {
            return { records: [] as CrmRecord[], skipped: [] as SkippedRecord[] };
          }

          batchesFailed++;
          const reason = error instanceof Error ? error.message : 'Unknown error';
          logger.error({ err: error, batchIndex: batch.index }, 'Batch failed after exhausting retries');
          emit({ type: 'batch:failed', batchIndex: batch.index, totalBatches: batches.length, reason });

          const skipped = batch.rows.map((row, rowIndex) =>
            buildSkippedRecord(
              batch.rowStart + rowIndex,
              'ai_batch_failed',
              'AI extraction failed for this batch after multiple retries.',
              row,
              headers,
            ),
          );
          return { records: [] as CrmRecord[], skipped };
        }
      }),
    ),
  );

  const allRecords = results.flatMap((result) => result.records);
  const allSkipped = results.flatMap((result) => result.skipped);
  const { records: deduped, duplicatesRemoved } = normalizeAndDeduplicate(allRecords);

  const stats: ImportStats = {
    totalRows: rows.length,
    imported: deduped.length,
    skipped: allSkipped.length,
    duplicatesRemoved,
    batchesProcessed: batches.length,
    batchesFailed,
    processingTimeMs: Date.now() - startedAt,
  };

  return { records: deduped, skipped: allSkipped, stats };
}
