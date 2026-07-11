import { describe, expect, it } from 'vitest';
import { CRM_STATUS_VALUES } from '@groweasy/shared';
import { AiExtractionResponseSchema, sanitizeDraft, sanitizeEnum } from '../../src/schemas/ai-response.schema.js';

describe('AiExtractionResponseSchema', () => {
  it('accepts a well-formed response', () => {
    const result = AiExtractionResponseSchema.safeParse({
      records: [
        {
          rowIndex: 0,
          created_at: null,
          name: 'John',
          email: 'john@example.com',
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
        },
      ],
      skippedRowIndexes: [],
    });

    expect(result.success).toBe(true);
  });

  it('rejects a record missing required fields', () => {
    const result = AiExtractionResponseSchema.safeParse({ records: [{ rowIndex: 0 }], skippedRowIndexes: [] });
    expect(result.success).toBe(false);
  });

  it('rejects a record whose rowIndex is not a non-negative integer', () => {
    const result = AiExtractionResponseSchema.safeParse({
      records: [{ rowIndex: -1, created_at: null, name: null, email: null, country_code: null, mobile_without_country_code: null, company: null, city: null, state: null, country: null, lead_owner: null, crm_status: null, crm_note: null, data_source: null, possession_time: null, description: null }],
      skippedRowIndexes: [],
    });
    expect(result.success).toBe(false);
  });

  it('defaults skippedRowIndexes to an empty array when omitted', () => {
    const result = AiExtractionResponseSchema.parse({ records: [] });
    expect(result.skippedRowIndexes).toEqual([]);
  });
});

describe('sanitizeDraft', () => {
  it('trims whitespace and converts empty strings to null', () => {
    const draft = sanitizeDraft({
      rowIndex: 0,
      created_at: '  ',
      name: '  John Doe  ',
      email: '',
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
    });

    expect(draft.created_at).toBeNull();
    expect(draft.name).toBe('John Doe');
    expect(draft.email).toBeNull();
  });
});

describe('sanitizeEnum', () => {
  it('returns the value when it is in the allowed list', () => {
    expect(sanitizeEnum('SALE_DONE', CRM_STATUS_VALUES)).toBe('SALE_DONE');
  });

  it('returns null for a hallucinated value outside the allowed list', () => {
    expect(sanitizeEnum('INTERESTED', CRM_STATUS_VALUES)).toBeNull();
  });

  it('returns null for null input', () => {
    expect(sanitizeEnum(null, CRM_STATUS_VALUES)).toBeNull();
  });

  it('matches case-insensitively but returns the canonically-cased value', () => {
    expect(sanitizeEnum('sale_done', CRM_STATUS_VALUES)).toBe('SALE_DONE');
    expect(sanitizeEnum('Sale_Done', CRM_STATUS_VALUES)).toBe('SALE_DONE');
  });

  it('still rejects a value that is not in the allowed list regardless of case', () => {
    expect(sanitizeEnum('interested', CRM_STATUS_VALUES)).toBeNull();
  });
});
