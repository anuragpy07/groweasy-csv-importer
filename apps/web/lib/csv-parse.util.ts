import Papa from 'papaparse';

export interface ClientCsvPreview {
  headers: string[];
  rows: Array<Record<string, string>>;
}

/** Mirrors the server's MAX_FILE_SIZE_MB default (see apps/server/.env.example) so an oversized
 * file is rejected instantly client-side instead of being fully parsed for a preview the
 * server would reject anyway once the user hits Confirm. */
export const MAX_CSV_FILE_SIZE_MB = 10;
const MAX_CSV_FILE_SIZE_BYTES = MAX_CSV_FILE_SIZE_MB * 1024 * 1024;

/**
 * Client-side, AI-free CSV parse used purely for the upload preview (spec step 2). Runs
 * entirely in the browser via PapaParse so the preview appears instantly and no data leaves
 * the client until the user explicitly confirms the import.
 */
export function parseCsvFile(file: File): Promise<ClientCsvPreview> {
  return new Promise((resolve, reject) => {
    if (file.size > MAX_CSV_FILE_SIZE_BYTES) {
      const actualMb = (file.size / (1024 * 1024)).toFixed(1);
      reject(new Error(`This file is ${actualMb}MB, which exceeds the ${MAX_CSV_FILE_SIZE_MB}MB limit.`));
      return;
    }

    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (header, index) => (header?.trim() ? header.trim() : `column_${index + 1}`),
      complete: (results) => {
        if (results.data.length === 0) {
          reject(new Error('This CSV file has no data rows.'));
          return;
        }
        resolve({ headers: results.meta.fields ?? [], rows: results.data });
      },
      error: (error: Error) => reject(error),
    });
  });
}
