/** MIME types accepted by the upload endpoint. Some browsers send CSVs as text/plain or octet-stream. */
export const ACCEPTED_CSV_MIME_TYPES = [
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'text/plain',
  'application/octet-stream',
] as const;

export const ACCEPTED_CSV_EXTENSIONS = ['.csv'] as const;

/** Field name multer expects for the uploaded file. */
export const UPLOAD_FIELD_NAME = 'file';

/** SSE keep-alive comment interval, prevents idle proxies from closing the connection. */
export const SSE_HEARTBEAT_INTERVAL_MS = 15_000;
