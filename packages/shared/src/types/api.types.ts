import type { CrmRecord, SkippedRecord } from '../schemas/crm-record.schema.js';

export interface ImportStats {
  totalRows: number;
  imported: number;
  skipped: number;
  duplicatesRemoved: number;
  batchesProcessed: number;
  batchesFailed: number;
  processingTimeMs: number;
}

export interface UploadResponsePayload {
  records: CrmRecord[];
  skipped: SkippedRecord[];
  stats: ImportStats;
}

/**
 * Discriminated union of every event the `/api/upload` SSE stream can emit. The frontend
 * switches on `type` to drive the live progress UI; the union is shared so client and
 * server can never drift on the event contract.
 */
export type UploadSseEvent =
  | { type: 'parsing'; totalRows: number; headers: string[] }
  | { type: 'batches:planned'; totalBatches: number; batchSize: number }
  | {
      type: 'batch:start';
      batchIndex: number;
      totalBatches: number;
      rowStart: number;
      rowEnd: number;
    }
  | {
      type: 'batch:retry';
      batchIndex: number;
      totalBatches: number;
      attempt: number;
      maxAttempts: number;
      reason: string;
    }
  | {
      type: 'batch:complete';
      batchIndex: number;
      totalBatches: number;
      extracted: number;
      skipped: number;
    }
  | { type: 'batch:failed'; batchIndex: number; totalBatches: number; reason: string }
  | { type: 'done'; payload: UploadResponsePayload }
  | { type: 'error'; message: string; code: string };

export type UploadSseEventType = UploadSseEvent['type'];

export interface ApiErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
