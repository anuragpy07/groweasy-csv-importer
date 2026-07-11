import { describe, expect, it } from 'vitest';
import { MockAiProvider } from '../../src/ai/providers/mock.provider.js';

describe('MockAiProvider', () => {
  const provider = new MockAiProvider();

  it('maps semantically-similar headers onto CRM fields', async () => {
    const result = await provider.extractBatch({
      headers: ['Full Name', 'Contact No.', 'E-Mail ID', 'Remarks'],
      rows: [
        {
          'Full Name': 'Rahul Mehta',
          'Contact No.': '9988776655',
          'E-Mail ID': 'rahul@example.com',
          Remarks: 'Wants a 2BHK',
        },
      ],
    });

    expect(result.records).toHaveLength(1);
    expect(result.records[0]).toMatchObject({
      name: 'Rahul Mehta',
      email: 'rahul@example.com',
      mobile_without_country_code: '9988776655',
      crm_note: 'Wants a 2BHK',
    });
  });

  it('skips a row with neither email nor phone', async () => {
    const result = await provider.extractBatch({
      headers: ['Name', 'City'],
      rows: [{ Name: 'Walk-in', City: 'Pune' }],
    });

    expect(result.records).toHaveLength(0);
    expect(result.skippedRowIndexes).toEqual([0]);
  });

  it('keeps the first of multiple emails/phones and appends the rest to crm_note', async () => {
    const result = await provider.extractBatch({
      headers: ['Name', 'Email', 'Phone'],
      rows: [{ Name: 'A', Email: 'a@x.com, b@x.com', Phone: '9111111111 / 9222222222' }],
    });

    const record = result.records[0];
    expect(record?.email).toBe('a@x.com');
    expect(record?.crm_note).toContain('Extra email: b@x.com');
    expect(record?.crm_note).toContain('Extra phone: 9222222222');
  });

  it('leaves crm_status and data_source blank when no allowed value confidently matches', async () => {
    const result = await provider.extractBatch({
      headers: ['Name', 'Email', 'Status', 'Source'],
      rows: [{ Name: 'A', Email: 'a@x.com', Status: 'Somewhat Interested', Source: 'Random Agency' }],
    });

    expect(result.records[0]?.crm_status).toBeNull();
    expect(result.records[0]?.data_source).toBeNull();
  });

  it('matches an allowed enum value case-insensitively', async () => {
    const result = await provider.extractBatch({
      headers: ['Name', 'Email', 'Status'],
      rows: [{ Name: 'A', Email: 'a@x.com', Status: 'sale_done' }],
    });

    expect(result.records[0]?.crm_status).toBe('SALE_DONE');
  });

  it('handles an unrecognized/novel header set using semantic fallback matching', async () => {
    const result = await provider.extractBatch({
      headers: ['Prospect', 'WhatsApp Number'],
      rows: [{ Prospect: 'Jordan', 'WhatsApp Number': '9333333333' }],
    });

    expect(result.records[0]?.name).toBe('Jordan');
    expect(result.records[0]?.mobile_without_country_code).toBe('9333333333');
  });

  it('combines split First Name / Last Name columns instead of dropping the surname (Facebook/Google/HubSpot pattern)', async () => {
    const result = await provider.extractBatch({
      headers: ['First Name', 'Last Name', 'Email'],
      rows: [{ 'First Name': 'Ananya', 'Last Name': 'Rao', Email: 'ananya@example.com' }],
    });

    expect(result.records[0]?.name).toBe('Ananya Rao');
  });

  it('falls back to just the first name when no last-name column exists', async () => {
    const result = await provider.extractBatch({
      headers: ['First Name', 'Email'],
      rows: [{ 'First Name': 'Ananya', Email: 'ananya@example.com' }],
    });

    expect(result.records[0]?.name).toBe('Ananya');
  });
});
