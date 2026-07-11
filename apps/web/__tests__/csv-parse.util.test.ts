import { describe, expect, it } from 'vitest';
import { MAX_CSV_FILE_SIZE_MB, parseCsvFile } from '@/lib/csv-parse.util';

function makeCsvFile(content: string, name = 'leads.csv'): File {
  return new File([content], name, { type: 'text/csv' });
}

describe('parseCsvFile', () => {
  it('parses headers and rows from a File in the browser', async () => {
    const file = makeCsvFile('name,email\nJohn,john@example.com\n');
    const result = await parseCsvFile(file);

    expect(result.headers).toEqual(['name', 'email']);
    expect(result.rows).toEqual([{ name: 'John', email: 'john@example.com' }]);
  });

  it('rejects a CSV with a header row but no data rows', async () => {
    const file = makeCsvFile('name,email\n');
    await expect(parseCsvFile(file)).rejects.toThrow('This CSV file has no data rows.');
  });

  it('falls back to a synthetic header name for a blank header cell', async () => {
    const file = makeCsvFile('name,,email\nJohn,x,john@example.com\n');
    const result = await parseCsvFile(file);
    expect(result.headers).toEqual(['name', 'column_2', 'email']);
  });

  it('rejects a file over the size limit before ever attempting to parse it', async () => {
    const file = makeCsvFile('name,email\nJohn,john@example.com\n');
    // Override the reported size rather than allocating a real oversized buffer in the test.
    Object.defineProperty(file, 'size', { value: (MAX_CSV_FILE_SIZE_MB + 1) * 1024 * 1024 });

    await expect(parseCsvFile(file)).rejects.toThrow(/exceeds the 10MB limit/);
  });
});
