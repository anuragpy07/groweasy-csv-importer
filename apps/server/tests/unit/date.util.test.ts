import { describe, expect, it } from 'vitest';
import { normalizeDate } from '../../src/utils/date.util.js';

describe('normalizeDate', () => {
  it('passes through an already-ISO date', () => {
    expect(normalizeDate('2026-04-02T10:15:00.000Z')).toBe('2026-04-02T10:15:00.000Z');
  });

  it('parses a DD-MM-YYYY date into ISO', () => {
    const result = normalizeDate('15-04-2026');
    expect(result).toBe(new Date(Date.UTC(2026, 3, 15)).toISOString());
  });

  it('parses a DD/MM/YYYY date with a time component', () => {
    const result = normalizeDate('15/04/2026 14:30');
    expect(result).toBe(new Date(Date.UTC(2026, 3, 15, 14, 30)).toISOString());
  });

  it('expands a 2-digit year to the 2000s', () => {
    const result = normalizeDate('15-04-26');
    expect(result).toBe(new Date(Date.UTC(2026, 3, 15)).toISOString());
  });

  it('returns null for null, undefined, or blank input', () => {
    expect(normalizeDate(null)).toBeNull();
    expect(normalizeDate(undefined)).toBeNull();
    expect(normalizeDate('   ')).toBeNull();
  });

  it('returns null for text that is not confidently a date', () => {
    expect(normalizeDate('not a date')).toBeNull();
  });

  it('defaults an ambiguous slash-date to day-first (DD/MM), not JS Date\'s US MM/DD default', () => {
    // Regression test: `new Date("05/12/2026")` parses as May 12 (MM/DD) in V8. GrowEasy's
    // leads are predominantly Indian real-estate exports, which are day-first — this must
    // resolve to December 5, not May 12.
    const result = normalizeDate('05/12/2026 14:22');
    expect(result).toBe(new Date(Date.UTC(2026, 11, 5, 14, 22)).toISOString());
  });

  it('swaps to month-first only when the day-first reading is impossible (second number > 12)', () => {
    // "05/13/2026" can't be day=05/month=13 (no 13th month) — 13 can only be the day, so this
    // must resolve to May 13, regardless of the day-first default.
    const result = normalizeDate('05/13/2026 09:05');
    expect(result).toBe(new Date(Date.UTC(2026, 4, 13, 9, 5)).toISOString());
  });

  it('still normalizes a full ISO timestamp with a timezone offset correctly', () => {
    const result = normalizeDate('2026-05-01T09:30:00+05:30');
    expect(result).toBe(new Date('2026-05-01T09:30:00+05:30').toISOString());
  });
});
