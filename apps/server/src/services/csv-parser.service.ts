import { parse } from 'csv-parse';
import { Readable } from 'node:stream';
import { env } from '../config/env.js';
import { CsvParseError, EmptyCsvError, TooManyRowsError } from '../errors/app-errors.js';

export interface ParsedCsv {
  headers: string[];
  rows: Array<Record<string, string>>;
}

function normalizeHeader(header: string | undefined, index: number): string {
  const trimmed = header?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : `column_${index + 1}`;
}

/**
 * Streams a CSV buffer through `csv-parse` row by row instead of materializing the whole
 * parsed structure at once, so a pathologically large upload is rejected (via `MAX_ROWS`)
 * before it can balloon memory — the file itself is bounded by multer's `MAX_FILE_SIZE_MB`,
 * this bounds the *parsed row count* independently since row width varies wildly across
 * real-world exports.
 */
export function parseCsvBuffer(buffer: Buffer, maxRows: number = env.MAX_ROWS): Promise<ParsedCsv> {
  return new Promise((resolve, reject) => {
    const rows: Array<Record<string, string>> = [];
    let headers: string[] = [];
    let settled = false;

    const settleReject = (error: Error): void => {
      if (settled) return;
      settled = true;
      parser.destroy();
      reject(error);
    };

    const parser = parse({
      bom: true,
      columns: (headerRow: string[]) => {
        headers = headerRow.map((header, index) => normalizeHeader(header, index));
        return headers;
      },
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
    });

    parser.on('readable', () => {
      let record: Record<string, string> | null;
      while ((record = parser.read() as Record<string, string> | null) !== null) {
        if (rows.length >= maxRows) {
          settleReject(new TooManyRowsError(maxRows));
          return;
        }
        rows.push(record);
      }
    });

    parser.on('error', (error) => {
      settleReject(
        new CsvParseError('Failed to parse CSV file. Ensure it is a valid, well-formed CSV.', {
          cause: error.message,
        }),
      );
    });

    parser.on('end', () => {
      if (settled) return;
      settled = true;
      if (rows.length === 0) {
        reject(new EmptyCsvError());
        return;
      }
      resolve({ headers, rows });
    });

    Readable.from(buffer).pipe(parser);
  });
}
