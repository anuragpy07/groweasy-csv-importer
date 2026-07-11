/** Base class for every error the app throws intentionally. Carries an HTTP status and a stable code. */
export abstract class AppError extends Error {
  abstract readonly statusCode: number;
  abstract readonly code: string;

  constructor(
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = this.constructor.name;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  readonly statusCode = 400;
  readonly code = 'VALIDATION_ERROR';
}

export class NoFileUploadedError extends AppError {
  readonly statusCode = 400;
  readonly code = 'NO_FILE_UPLOADED';

  constructor() {
    super('No CSV file was uploaded. Attach a file under the "file" field.');
  }
}

export class UnsupportedFileTypeError extends AppError {
  readonly statusCode = 415;
  readonly code = 'UNSUPPORTED_FILE_TYPE';

  constructor(mimeType: string) {
    super(`Unsupported file type "${mimeType}". Only CSV files are accepted.`);
  }
}

export class FileTooLargeError extends AppError {
  readonly statusCode = 413;
  readonly code = 'FILE_TOO_LARGE';

  constructor(maxSizeMb: number) {
    super(`File exceeds the maximum allowed size of ${maxSizeMb}MB.`);
  }
}

export class EmptyCsvError extends AppError {
  readonly statusCode = 400;
  readonly code = 'EMPTY_CSV';

  constructor() {
    super('The uploaded CSV has no data rows to import.');
  }
}

export class TooManyRowsError extends AppError {
  readonly statusCode = 413;
  readonly code = 'TOO_MANY_ROWS';

  constructor(maxRows: number) {
    super(`CSV exceeds the maximum supported row count of ${maxRows}.`);
  }
}

export class CsvParseError extends AppError {
  readonly statusCode = 400;
  readonly code = 'CSV_PARSE_ERROR';
}

export class AIProviderError extends AppError {
  readonly statusCode = 502;
  readonly code = 'AI_PROVIDER_ERROR';

  constructor(
    message: string,
    details?: unknown,
    /** False for errors retrying can never fix (bad API key, invalid request) — see llm.provider.ts. */
    readonly retryable: boolean = true,
  ) {
    super(message, details);
  }
}

export class MalformedAIResponseError extends AppError {
  readonly statusCode = 502;
  readonly code = 'MALFORMED_AI_RESPONSE';
}
