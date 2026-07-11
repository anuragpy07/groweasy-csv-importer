'use client';

import { useCallback, useReducer, useRef } from 'react';
import { toast } from 'sonner';
import type { UploadResponsePayload, UploadSseEvent } from '@groweasy/shared';
import { ApiError, streamCsvUpload } from '@/lib/api-client';
import { parseCsvFile } from '@/lib/csv-parse.util';

export interface CsvPreview {
  file: File;
  headers: string[];
  rows: Array<Record<string, string>>;
}

export interface BatchProgress {
  totalBatches: number;
  batchSize: number;
  completedBatches: number;
  failedBatches: number;
  extractedSoFar: number;
  skippedSoFar: number;
  statusLabel: string;
  startedAt: number;
}

export type UploadStep = 'idle' | 'previewing' | 'processing' | 'completed' | 'error';

export interface UploadState {
  step: UploadStep;
  preview: CsvPreview | null;
  progress: BatchProgress | null;
  payload: UploadResponsePayload | null;
  errorMessage: string | null;
}

type Action =
  | { type: 'FILE_SELECTED'; preview: CsvPreview }
  | { type: 'CONFIRM' }
  | { type: 'SSE_EVENT'; event: UploadSseEvent }
  | { type: 'UPLOAD_FAILED'; message: string }
  | { type: 'RESET' };

const initialState: UploadState = {
  step: 'idle',
  preview: null,
  progress: null,
  payload: null,
  errorMessage: null,
};

function reduceSseEvent(progress: BatchProgress, event: UploadSseEvent): BatchProgress {
  switch (event.type) {
    case 'parsing':
      return { ...progress, statusLabel: `Parsed ${event.totalRows.toLocaleString()} rows. Preparing batches…` };
    case 'batches:planned':
      return { ...progress, totalBatches: event.totalBatches, batchSize: event.batchSize, statusLabel: 'Starting AI extraction…' };
    case 'batch:start':
      return {
        ...progress,
        statusLabel: `Sending batch ${event.batchIndex + 1} of ${event.totalBatches} to the AI…`,
      };
    case 'batch:retry':
      return {
        ...progress,
        statusLabel: `Retrying batch ${event.batchIndex + 1} (attempt ${event.attempt}/${event.maxAttempts})…`,
      };
    case 'batch:complete':
      return {
        ...progress,
        completedBatches: progress.completedBatches + 1,
        extractedSoFar: progress.extractedSoFar + event.extracted,
        skippedSoFar: progress.skippedSoFar + event.skipped,
        statusLabel: `Completed batch ${event.batchIndex + 1} of ${event.totalBatches}`,
      };
    case 'batch:failed':
      return {
        ...progress,
        completedBatches: progress.completedBatches + 1,
        failedBatches: progress.failedBatches + 1,
        statusLabel: `Batch ${event.batchIndex + 1} failed after retries — its rows were marked skipped`,
      };
    default:
      return progress;
  }
}

function reducer(state: UploadState, action: Action): UploadState {
  switch (action.type) {
    case 'FILE_SELECTED':
      return { ...initialState, step: 'previewing', preview: action.preview };

    case 'CONFIRM':
      if (!state.preview) return state;
      return {
        ...state,
        step: 'processing',
        payload: null,
        errorMessage: null,
        progress: {
          totalBatches: 0,
          batchSize: 0,
          completedBatches: 0,
          failedBatches: 0,
          extractedSoFar: 0,
          skippedSoFar: 0,
          statusLabel: 'Uploading file…',
          startedAt: Date.now(),
        },
      };

    case 'SSE_EVENT': {
      if (action.event.type === 'done') {
        return { ...state, step: 'completed', payload: action.event.payload };
      }
      if (action.event.type === 'error') {
        return { ...state, step: 'error', errorMessage: action.event.message };
      }
      if (!state.progress) return state;
      return { ...state, progress: reduceSseEvent(state.progress, action.event) };
    }

    case 'UPLOAD_FAILED':
      return { ...state, step: 'error', errorMessage: action.message };

    case 'RESET':
      return initialState;

    default:
      return state;
  }
}

/**
 * Owns the entire 4-step import flow as a single state machine: idle → previewing →
 * processing → completed/error. Centralizing transitions here (instead of scattering
 * booleans across the page component) makes every valid state reachable, testable in
 * isolation, and impossible to represent inconsistently (e.g. "processing" and "error" at
 * the same time).
 */
export function useCsvUpload() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const abortRef = useRef<AbortController | null>(null);

  const selectFile = useCallback(async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.csv')) {
      toast.error('Please upload a .csv file.');
      return;
    }

    try {
      const { headers, rows } = await parseCsvFile(file);
      dispatch({ type: 'FILE_SELECTED', preview: { file, headers, rows } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to read this CSV file.');
    }
  }, []);

  const confirmImport = useCallback(() => {
    const preview = state.preview;
    if (!preview) return;

    dispatch({ type: 'CONFIRM' });
    const controller = new AbortController();
    abortRef.current = controller;

    streamCsvUpload(preview.file, {
      signal: controller.signal,
      onEvent: (event) => dispatch({ type: 'SSE_EVENT', event }),
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const message =
        error instanceof ApiError ? error.message : 'Something went wrong while importing this file.';
      dispatch({ type: 'UPLOAD_FAILED', message });
    });
  }, [state.preview]);

  const cancelImport = useCallback(() => {
    abortRef.current?.abort();
    dispatch({ type: 'RESET' });
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    dispatch({ type: 'RESET' });
  }, []);

  const retry = useCallback(() => {
    if (!state.preview) return;
    dispatch({ type: 'FILE_SELECTED', preview: state.preview });
  }, [state.preview]);

  return { state, selectFile, confirmImport, cancelImport, reset, retry };
}
