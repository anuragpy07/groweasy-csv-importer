import { describe, expect, it } from 'vitest';
import { parseCsvBuffer } from '../../src/services/csv-parser.service.js';
import { CsvParseError, EmptyCsvError, TooManyRowsError } from '../../src/errors/app-errors.js';

describe('parseCsvBuffer', () => {
  it('parses a well-formed CSV into headers and rows', async () => {
    const csv = 'name,email\nJohn Doe,john@example.com\nJane Doe,jane@example.com\n';
    const result = await parseCsvBuffer(Buffer.from(csv));

    expect(result.headers).toEqual(['name', 'email']);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toEqual({ name: 'John Doe', email: 'john@example.com' });
  });

  it('strips a UTF-8 byte order mark from the first header', async () => {
    const csv = '﻿name,email\nJohn,john@example.com\n';
    const result = await parseCsvBuffer(Buffer.from(csv));

    expect(result.headers[0]).toBe('name');
  });

  it('handles quoted fields containing commas and embedded newlines', async () => {
    const csv = 'name,note\n"Doe, John","Line one\nLine two"\n';
    const result = await parseCsvBuffer(Buffer.from(csv));

    expect(result.rows[0]).toEqual({ name: 'Doe, John', note: 'Line one\nLine two' });
  });

  it('falls back to a synthetic header name for blank header cells', async () => {
    const csv = 'name,,email\nJohn,extra,john@example.com\n';
    const result = await parseCsvBuffer(Buffer.from(csv));

    expect(result.headers).toEqual(['name', 'column_2', 'email']);
  });

  it('rejects a CSV with no data rows', async () => {
    const csv = 'name,email\n';
    await expect(parseCsvBuffer(Buffer.from(csv))).rejects.toBeInstanceOf(EmptyCsvError);
  });

  it('rejects an empty buffer', async () => {
    await expect(parseCsvBuffer(Buffer.from(''))).rejects.toBeInstanceOf(EmptyCsvError);
  });

  it('rejects when the row count exceeds the configured maximum', async () => {
    const csv = 'name\nA\nB\nC\n';
    await expect(parseCsvBuffer(Buffer.from(csv), 2)).rejects.toBeInstanceOf(TooManyRowsError);
  });

  it('tolerates rows with a different column count instead of throwing', async () => {
    const csv = 'a,b,c\n1,2\n3,4,5,6\n';
    const result = await parseCsvBuffer(Buffer.from(csv));
    expect(result.rows).toHaveLength(2);
  });

  it('rejects malformed CSV content', async () => {
    const csv = 'name,email\n"unterminated quote,john@example.com\n';
    await expect(parseCsvBuffer(Buffer.from(csv))).rejects.toBeInstanceOf(CsvParseError);
  });
});
