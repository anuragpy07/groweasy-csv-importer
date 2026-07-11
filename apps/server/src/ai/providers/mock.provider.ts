import { CRM_STATUS_VALUES, DATA_SOURCE_VALUES } from '@groweasy/shared';
import type { AiExtractionResponse } from '../../schemas/ai-response.schema.js';
import type { AIProvider, AiExtractionInput } from './ai-provider.interface.js';

/**
 * Deterministic, offline, zero-cost header-synonym matcher. This is NOT meant to rival a live
 * LLM's semantic understanding — it's a safety net so the app is fully runnable, testable
 * in CI, and demoable without an API key, and so `AI_PROVIDER=mock` gives integration tests a
 * stable, non-flaky target to assert against. Selected automatically when no
 * `AI_API_KEY` is configured (see `config/env.ts`).
 */
const FIRST_NAME_SYNONYMS = ['first name', 'firstname', 'fname', 'given name'];
const LAST_NAME_SYNONYMS = ['last name', 'lastname', 'lname', 'surname', 'family name'];

const FIELD_SYNONYMS: Record<string, string[]> = {
  name: ['name', 'full name', 'customer', 'client', 'lead', 'person', 'buyer', 'prospect', 'contact name'],
  // 'eml' and 'ph no' / 'mob' cover the abbreviated column names common in exports from
  // internal tools and spreadsheets (e.g. "cust_eml", "cust_ph_no") — narrow enough not to
  // false-positive-match unrelated headers, but a real gap without them: a row whose only
  // email/phone columns use these abbreviations would otherwise be skipped entirely for
  // "missing contact info" even though the data is right there.
  email: ['email', 'e mail', 'mail', 'email id', 'email address', 'eml'],
  phone: ['phone', 'mobile', 'contact no', 'contact number', 'contact', 'cell', 'telephone', 'whatsapp', 'ph no', 'mob'],
  created_at: ['created at', 'created', 'date', 'timestamp', 'query date', 'enquiry date', 'submitted on', 'submitted'],
  company: ['company', 'organization', 'organisation', 'firm'],
  city: ['city', 'town'],
  state: ['state', 'province'],
  country: ['country'],
  lead_owner: ['lead owner', 'owner', 'agent', 'assigned to', 'sales rep', 'rep'],
  crm_status: ['status', 'stage', 'disposition', 'stg'],
  crm_note: ['remarks', 'notes', 'comment', 'comments', 'feedback', 'follow up', 'followup', 'rmrks'],
  data_source: ['source', 'data source', 'campaign', 'channel', 'utm source'],
  possession_time: ['possession', 'possession time'],
  description: ['description', 'details'],
};

function normalizeHeaderText(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function findColumn(headers: string[], synonyms: string[]): string | null {
  const normalized = headers.map((header) => ({ original: header, normalized: normalizeHeaderText(header) }));

  const exact = normalized.find((h) => synonyms.includes(h.normalized));
  if (exact) return exact.original;

  const partial = normalized.find((h) => synonyms.some((syn) => h.normalized.includes(syn)));
  return partial ? partial.original : null;
}

function splitMultiValue(raw: string): { first: string; rest: string[] } {
  const parts = raw
    .split(/[,;/]| and /i)
    .map((p) => p.trim())
    .filter(Boolean);
  const [first = '', ...rest] = parts;
  return { first, rest };
}

function matchEnum(raw: string | undefined, allowed: readonly string[]): string | null {
  if (!raw) return null;
  const normalized = raw.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return allowed.find((value) => value.toLowerCase() === normalized || normalized.includes(value.toLowerCase())) ?? null;
}

/**
 * Facebook Lead Ads, Google Ads lead forms, and HubSpot exports all commonly split a
 * contact's name into separate "First Name" / "Last Name" columns instead of one combined
 * field. Checked ahead of the generic `name` synonym match, because "First Name" would
 * otherwise partial-match the bare synonym "name" and win outright — silently dropping the
 * last name rather than combining both.
 */
function resolveName(headers: string[], row: Record<string, string>): string {
  const firstNameCol = findColumn(headers, FIRST_NAME_SYNONYMS);
  const lastNameCol = findColumn(headers, LAST_NAME_SYNONYMS);

  if (firstNameCol || lastNameCol) {
    const first = firstNameCol ? (row[firstNameCol] ?? '').trim() : '';
    const last = lastNameCol ? (row[lastNameCol] ?? '').trim() : '';
    const combined = [first, last].filter(Boolean).join(' ');
    if (combined) return combined;
  }

  const nameCol = findColumn(headers, FIELD_SYNONYMS['name'] ?? []);
  return nameCol ? (row[nameCol] ?? '').trim() : '';
}

function splitPhone(raw: string): { countryCode: string | null; number: string } {
  const digitsOnly = raw.replace(/\D/g, '');
  if (digitsOnly.length > 10) {
    return { countryCode: `+${digitsOnly.slice(0, -10)}`, number: digitsOnly.slice(-10) };
  }
  return { countryCode: null, number: digitsOnly };
}

export class MockAiProvider implements AIProvider {
  readonly name = 'mock';

  extractBatch(input: AiExtractionInput): Promise<AiExtractionResponse> {
    const columnMap = Object.fromEntries(
      Object.entries(FIELD_SYNONYMS).map(([field, synonyms]) => [field, findColumn(input.headers, synonyms)]),
    );

    const records: AiExtractionResponse['records'] = [];
    const skippedRowIndexes: number[] = [];

    input.rows.forEach((row, rowIndex) => {
      const get = (field: string): string => {
        const column = columnMap[field];
        return column ? (row[column] ?? '').trim() : '';
      };

      const emailRaw = get('email');
      const phoneRaw = get('phone');

      if (!emailRaw && !phoneRaw) {
        skippedRowIndexes.push(rowIndex);
        return;
      }

      const { first: firstEmail, rest: extraEmails } = splitMultiValue(emailRaw);
      const { first: firstPhoneRaw, rest: extraPhones } = splitMultiValue(phoneRaw);
      const { countryCode, number } = firstPhoneRaw ? splitPhone(firstPhoneRaw) : { countryCode: null, number: '' };

      const noteParts = [get('crm_note')];
      if (extraEmails.length > 0) noteParts.push(`Extra email: ${extraEmails.join(', ')}`);
      if (extraPhones.length > 0) noteParts.push(`Extra phone: ${extraPhones.join(', ')}`);
      const crm_note = noteParts.filter(Boolean).join(' | ') || null;

      records.push({
        rowIndex,
        created_at: get('created_at') || null,
        name: resolveName(input.headers, row) || null,
        email: firstEmail || null,
        country_code: countryCode,
        mobile_without_country_code: number || null,
        company: get('company') || null,
        city: get('city') || null,
        state: get('state') || null,
        country: get('country') || null,
        lead_owner: get('lead_owner') || null,
        crm_status: matchEnum(get('crm_status'), CRM_STATUS_VALUES),
        crm_note,
        data_source: matchEnum(get('data_source'), DATA_SOURCE_VALUES),
        possession_time: get('possession_time') || null,
        description: get('description') || null,
      });
    });

    return Promise.resolve({ records, skippedRowIndexes });
  }
}
