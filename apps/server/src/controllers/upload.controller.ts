import type { NextFunction, Request, Response } from 'express';
import type { UploadSseEvent } from '@groweasy/shared';
import { SSE_HEARTBEAT_INTERVAL_MS } from '../config/constants.js';
import { AppError, NoFileUploadedError } from '../errors/app-errors.js';
import { parseCsvBuffer } from '../services/csv-parser.service.js';
import { runExtraction } from '../services/extraction.service.js';
import { logger } from '../utils/logger.js';

function writeSseEvent(res: Response, event: UploadSseEvent): void {
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

function toErrorEvent(error: unknown): { code: string; message: string } {
  if (error instanceof AppError) {
    return { code: error.code, message: error.message };
  }
  return { code: 'INTERNAL_ERROR', message: 'Unexpected error while processing the file.' };
}

/**
 * Controller stays thin: validate the request has a file, open an SSE stream, and delegate
 * to the CSV parser + extraction service, forwarding their progress as SSE events. All
 * business logic (parsing, batching, AI orchestration, retries, dedupe) lives in the
 * services — this function only coordinates.
 */
export async function handleUpload(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!req.file) {
    next(new NoFileUploadedError());
    return;
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();

  const heartbeat = setInterval(() => {
    res.write(': heartbeat\n\n');
  }, SSE_HEARTBEAT_INTERVAL_MS);

  // Ties the frontend's "Cancel import" button (which aborts its fetch, closing this
  // connection) — and any other client disconnect — to actually stopping work server-side.
  // Without this, a cancelled import kept dispatching and paying for every remaining AI
  // batch even though nothing was left to receive the result. Deliberately listens on `res`,
  // not `req`: the *request* stream closes as soon as the upload body has been fully read
  // (i.e. right as processing starts), while the *response* only closes once we're done
  // sending it — or the client actually disconnects mid-stream, which is what we need here.
  const abortController = new AbortController();
  res.on('close', () => {
    clearInterval(heartbeat);
    abortController.abort();
  });

  // Guards every write against a response that's already finished or had its socket torn
  // down — writing to it anyway risks an unhandled 'error' event on a client disconnect.
  const emit = (event: UploadSseEvent): void => {
    if (res.writableEnded || res.destroyed) return;
    writeSseEvent(res, event);
  };

  try {
    const { headers, rows } = await parseCsvBuffer(req.file.buffer);
    emit({ type: 'parsing', totalRows: rows.length, headers });

    const payload = await runExtraction(headers, rows, emit, abortController.signal);
    emit({ type: 'done', payload });
  } catch (error) {
    logger.error({ err: error }, 'Upload processing failed');
    emit({ type: 'error', ...toErrorEvent(error) });
  } finally {
    clearInterval(heartbeat);
    res.end();
  }
}
