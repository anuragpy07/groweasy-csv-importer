import type { ErrorRequestHandler, RequestHandler } from 'express';
import { MulterError } from 'multer';
import type { ApiErrorBody } from '@groweasy/shared';
import { env } from '../config/env.js';
import { AppError } from '../errors/app-errors.js';
import { logger } from '../utils/logger.js';

/** Maps multer's built-in upload errors onto the same JSON error contract as our AppErrors. */
function fromMulterError(err: MulterError): { statusCode: number; code: string; message: string } {
  if (err.code === 'LIMIT_FILE_SIZE') {
    return {
      statusCode: 413,
      code: 'FILE_TOO_LARGE',
      message: `File exceeds the maximum allowed size of ${env.MAX_FILE_SIZE_MB}MB.`,
    };
  }
  return { statusCode: 400, code: 'UPLOAD_ERROR', message: err.message };
}

/** Catches requests to routes that don't exist and turns them into a consistent JSON 404. */
export const notFoundHandler: RequestHandler = (req, res) => {
  const body: ApiErrorBody = {
    success: false,
    error: { code: 'NOT_FOUND', message: `No route matches ${req.method} ${req.path}` },
  };
  res.status(404).json(body);
};

/**
 * Global error middleware. Known `AppError`s map to their declared status/code; anything
 * else is logged with full detail server-side but exposed to the client as an opaque 500 so
 * internal failures never leak stack traces or implementation details.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    // An SSE stream may already be mid-flight; delegate to Express's default handler.
    next(err);
    return;
  }

  if (err instanceof AppError) {
    logger.warn({ err, code: err.code, path: req.path }, err.message);
    const body: ApiErrorBody = {
      success: false,
      error: { code: err.code, message: err.message, details: err.details },
    };
    res.status(err.statusCode).json(body);
    return;
  }

  if (err instanceof MulterError) {
    const { statusCode, code, message } = fromMulterError(err);
    logger.warn({ err, code, path: req.path }, message);
    const body: ApiErrorBody = { success: false, error: { code, message } };
    res.status(statusCode).json(body);
    return;
  }

  logger.error({ err, path: req.path }, 'Unhandled error');
  const body: ApiErrorBody = {
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'Something went wrong while processing your request.' },
  };
  res.status(500).json(body);
};
