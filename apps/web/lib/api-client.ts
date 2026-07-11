import type { ApiErrorBody, UploadResponsePayload, UploadSseEvent } from '@groweasy/shared';

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export interface StreamUploadOptions {
  onEvent?: (event: UploadSseEvent) => void;
  signal?: AbortSignal;
}

/**
 * Uploads a CSV file and consumes the backend's Server-Sent Events stream as it arrives,
 * forwarding each event to `onEvent` for live progress UI and resolving with the final
 * payload from the "done" event. Using `fetch` + a manual `ReadableStream` reader (rather
 * than `EventSource`) is necessary here because `EventSource` cannot send a POST body/file.
 */
export async function streamCsvUpload(
  file: File,
  { onEvent, signal }: StreamUploadOptions = {},
): Promise<UploadResponsePayload> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch(`${API_BASE_URL}/api/upload`, { method: 'POST', body: formData, signal });
  const contentType = response.headers.get('content-type') ?? '';

  if (!contentType.includes('text/event-stream')) {
    const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
    throw new ApiError(
      body?.error.message ?? `Upload failed with status ${response.status}.`,
      body?.error.code ?? 'UNKNOWN_ERROR',
      response.status,
    );
  }

  if (!response.body) {
    throw new ApiError('This browser does not support streaming responses.', 'NO_STREAM_SUPPORT', 0);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalPayload: UploadResponsePayload | null = null;

  try {
    let streamDone = false;
    while (!streamDone) {
      const { done, value } = await reader.read();
      streamDone = done;
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() ?? '';

      for (const chunk of chunks) {
        const dataLine = chunk.split('\n').find((line) => line.startsWith('data:'));
        if (!dataLine) continue;

        const event = JSON.parse(dataLine.slice('data:'.length).trim()) as UploadSseEvent;
        onEvent?.(event);

        if (event.type === 'done') {
          finalPayload = event.payload;
        } else if (event.type === 'error') {
          throw new ApiError(event.message, event.code, 502);
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (!finalPayload) {
    throw new ApiError('The import stream ended unexpectedly without a result.', 'STREAM_INCOMPLETE', 0);
  }

  return finalPayload;
}
