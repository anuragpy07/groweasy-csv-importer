import { describe, expect, it } from 'vitest';
import { extractPhoneCandidates, normalizePhone } from '../../src/utils/phone.util.js';

describe('normalizePhone', () => {
  it('normalizes a valid Indian number with an explicit country code', () => {
    const result = normalizePhone('91', '98765 43210');
    expect(result).toEqual({ countryCode: '+91', nationalNumber: '9876543210' });
  });

  it('normalizes a number with punctuation and no country code by falling back to digits', () => {
    const result = normalizePhone(null, '(987) 654-3210');
    expect(result.nationalNumber).toBe('9876543210');
  });

  it('returns nulls when there is no usable number', () => {
    expect(normalizePhone('91', '')).toEqual({ countryCode: null, nationalNumber: null });
    expect(normalizePhone('91', null)).toEqual({ countryCode: null, nationalNumber: null });
  });

  it('cleans a country code even when the combined number is not strictly valid', () => {
    const result = normalizePhone('+91', '123');
    expect(result.countryCode).toBe('+91');
    expect(result.nationalNumber).toBe('123');
  });
});

describe('extractPhoneCandidates', () => {
  it('extracts multiple distinct phone-like substrings from free text', () => {
    const candidates = extractPhoneCandidates('Call 9876543210 or +91 9123456780, ask for Raj');
    expect(candidates).toHaveLength(2);
  });

  it('returns an empty array when no phone-like substring exists', () => {
    expect(extractPhoneCandidates('No numbers here')).toEqual([]);
  });
});
