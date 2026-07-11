import { describe, expect, it } from 'vitest';
import type { CrmRecord } from '@groweasy/shared';
import { normalizeAndDeduplicate } from '../../src/services/normalization.service.js';

function makeRecord(overrides: Partial<CrmRecord>): CrmRecord {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    sourceRow: overrides.sourceRow ?? 0,
    created_at: null,
    name: null,
    email: null,
    country_code: null,
    mobile_without_country_code: null,
    company: null,
    city: null,
    state: null,
    country: null,
    lead_owner: null,
    crm_status: null,
    crm_note: null,
    data_source: null,
    possession_time: null,
    description: null,
    ...overrides,
  };
}

describe('normalizeAndDeduplicate', () => {
  it('lowercases email and cleans phone formatting', () => {
    const { records } = normalizeAndDeduplicate([
      makeRecord({ email: 'John.Doe@EXAMPLE.com', country_code: '91', mobile_without_country_code: '98765 43210' }),
    ]);

    expect(records[0]?.email).toBe('john.doe@example.com');
    expect(records[0]?.country_code).toBe('+91');
    expect(records[0]?.mobile_without_country_code).toBe('9876543210');
  });

  it('normalizes a non-ISO created_at into ISO', () => {
    const { records } = normalizeAndDeduplicate([makeRecord({ email: 'a@b.com', created_at: '15-04-2026' })]);
    expect(records[0]?.created_at).toBe(new Date(Date.UTC(2026, 3, 15)).toISOString());
  });

  it('nulls out a created_at the AI hallucinated in an unparseable format, instead of shipping the raw value', () => {
    // Regression test: this used to fall back to the original (invalid) string via `?? record.created_at`,
    // silently violating the CRM's `new Date(created_at)`-must-parse contract whenever the model
    // didn't follow the date-format instructions.
    const { records } = normalizeAndDeduplicate([
      makeRecord({ email: 'a@b.com', created_at: 'sometime last week' }),
    ]);
    expect(records[0]?.created_at).toBeNull();
  });

  it('deduplicates records that share the same email, merging notes', () => {
    const { records, duplicatesRemoved } = normalizeAndDeduplicate([
      makeRecord({ id: '1', email: 'dup@example.com', crm_note: 'first contact' }),
      makeRecord({ id: '2', email: 'DUP@example.com', crm_note: 'second contact' }),
    ]);

    expect(duplicatesRemoved).toBe(1);
    expect(records).toHaveLength(1);
    expect(records[0]?.crm_note).toBe('first contact | second contact');
  });

  it('deduplicates records that share the same normalized phone when email is absent', () => {
    const { records, duplicatesRemoved } = normalizeAndDeduplicate([
      makeRecord({ id: '1', country_code: '91', mobile_without_country_code: '9876543210' }),
      makeRecord({ id: '2', country_code: '+91', mobile_without_country_code: '98765 43210' }),
    ]);

    expect(duplicatesRemoved).toBe(1);
    expect(records).toHaveLength(1);
  });

  it('keeps records with no email or phone as distinct entries rather than merging them', () => {
    const { records, duplicatesRemoved } = normalizeAndDeduplicate([
      makeRecord({ id: '1', name: 'A' }),
      makeRecord({ id: '2', name: 'B' }),
    ]);

    expect(duplicatesRemoved).toBe(0);
    expect(records).toHaveLength(2);
  });
});
