import { describe, expect, it } from 'vitest';
import type { CrmRecord } from '@groweasy/shared';
import { recordsToCsv } from '@/lib/export.util';

function makeRecord(overrides: Partial<CrmRecord>): CrmRecord {
  return {
    id: '1',
    sourceRow: 0,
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

describe('recordsToCsv', () => {
  it('produces a header row followed by one row per record, in CRM_FIELD_ORDER', () => {
    const csv = recordsToCsv([makeRecord({ name: 'John Doe', email: 'john@example.com' })]);
    const [header, row] = csv.split('\n');

    expect(header).toBe(
      'created_at,name,email,country_code,mobile_without_country_code,company,city,state,country,lead_owner,crm_status,crm_note,data_source,possession_time,description',
    );
    expect(row).toBe(',John Doe,john@example.com,,,,,,,,,,,,');
  });

  it('quotes and escapes values containing commas, quotes, or newlines', () => {
    const csv = recordsToCsv([makeRecord({ crm_note: 'Line one\nLine two, with a "quote"' })]);

    expect(csv).toContain('"Line one\nLine two, with a ""quote"""');
  });

  it('renders null fields as empty strings, not the literal "null"', () => {
    const csv = recordsToCsv([makeRecord({})]);
    expect(csv).not.toContain('null');
  });

  it.each([
    ['=', '=cmd|/c calc'],
    ['+', '+1+1'],
    ['-', '-2+3'],
    ['@', '@SUM(A1:A9)'],
  ])('neutralizes a leading "%s" to prevent CSV/formula injection when opened in a spreadsheet', (_label, malicious) => {
    const csv = recordsToCsv([makeRecord({ crm_note: malicious })]);
    const [, row] = csv.split('\n');

    // The cell must be prefixed with a single quote so spreadsheet apps treat it as inert text.
    expect(row).toContain(`'${malicious}`);
  });

  it('does not alter a value that merely contains (but does not start with) a trigger character', () => {
    const csv = recordsToCsv([makeRecord({ crm_note: 'Budget is =50k' })]);
    expect(csv).toContain('Budget is =50k');
    expect(csv).not.toContain("'Budget");
  });
});
