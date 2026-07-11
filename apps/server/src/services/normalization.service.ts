import type { CrmRecord } from '@groweasy/shared';
import { normalizeDate } from '../utils/date.util.js';
import { normalizePhone } from '../utils/phone.util.js';

export interface NormalizationResult {
  records: CrmRecord[];
  duplicatesRemoved: number;
}

/**
 * Final post-AI pass: cleans up formatting the model may have gotten slightly wrong
 * (phone punctuation, non-ISO dates, email casing) and removes duplicate leads that showed
 * up in more than one batch or more than once in the source file — matching the assignment's
 * `merge → dedupe → validate → return` pipeline.
 */
export function normalizeAndDeduplicate(records: CrmRecord[]): NormalizationResult {
  const normalized = records.map(normalizeRecord);
  return deduplicate(normalized);
}

function normalizeRecord(record: CrmRecord): CrmRecord {
  const { countryCode, nationalNumber } = normalizePhone(
    record.country_code,
    record.mobile_without_country_code,
  );

  return {
    ...record,
    country_code: countryCode,
    mobile_without_country_code: nationalNumber,
    // No `?? record.created_at` fallback: if normalizeDate couldn't parse it, the raw value
    // failed the CRM's `new Date(created_at)`-parseable contract too — shipping it anyway
    // would silently violate that contract instead of leaving a safe, honest blank.
    created_at: normalizeDate(record.created_at),
    email: record.email ? record.email.toLowerCase() : null,
  };
}

function dedupeKey(record: CrmRecord): string | null {
  if (record.email) return `email:${record.email}`;
  if (record.mobile_without_country_code) {
    return `phone:${record.country_code ?? ''}${record.mobile_without_country_code}`;
  }
  return null;
}

/** Keeps the first-seen record on a duplicate, but folds the duplicate's note in rather than discarding it. */
function mergeDuplicateNote(kept: CrmRecord, duplicate: CrmRecord): CrmRecord {
  if (!duplicate.crm_note) return kept;
  const mergedNote = kept.crm_note ? `${kept.crm_note} | ${duplicate.crm_note}` : duplicate.crm_note;
  return { ...kept, crm_note: mergedNote };
}

function deduplicate(records: CrmRecord[]): NormalizationResult {
  const byKey = new Map<string, CrmRecord>();
  const withoutKey: CrmRecord[] = [];
  let duplicatesRemoved = 0;

  for (const record of records) {
    const key = dedupeKey(record);
    if (!key) {
      withoutKey.push(record);
      continue;
    }

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, record);
      continue;
    }

    duplicatesRemoved++;
    byKey.set(key, mergeDuplicateNote(existing, record));
  }

  return { records: [...byKey.values(), ...withoutKey], duplicatesRemoved };
}
