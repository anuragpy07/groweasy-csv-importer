import multer from 'multer';
import type { Request } from 'express';
import { env } from '../config/env.js';
import { ACCEPTED_CSV_EXTENSIONS, ACCEPTED_CSV_MIME_TYPES } from '../config/constants.js';
import { UnsupportedFileTypeError } from '../errors/app-errors.js';

function fileFilter(_req: Request, file: Express.Multer.File, callback: multer.FileFilterCallback): void {
  const hasAcceptedExtension = ACCEPTED_CSV_EXTENSIONS.some((ext) =>
    file.originalname.toLowerCase().endsWith(ext),
  );
  const hasAcceptedMimeType = (ACCEPTED_CSV_MIME_TYPES as readonly string[]).includes(file.mimetype);

  if (!hasAcceptedExtension && !hasAcceptedMimeType) {
    callback(new UnsupportedFileTypeError(file.mimetype));
    return;
  }

  callback(null, true);
}

/**
 * Multer instance configured for CSV-only uploads, buffered in memory (files are capped at
 * `MAX_FILE_SIZE_MB` so this stays bounded) and streamed into the CSV parser from there.
 */
export const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_FILE_SIZE_BYTES, files: 1 },
  fileFilter,
});
