import { CRM_FIELD_ORDER, type CrmRecord } from '@groweasy/shared';

// Excel/Sheets treats a cell starting with any of these as a formula. Since every value here
// ultimately originated from someone else's uploaded CSV (crm_note, description, company, ...
// all pass through free text), exporting it back out unmodified would let a malicious source
// file plant a formula (e.g. "=HYPERLINK(...)" or a DDE payload) that executes the moment a
// sales rep opens the exported CSV in a spreadsheet app — a well-known class of vulnerability
// (CSV/Formula Injection). Prefixing with a single quote neutralizes it while keeping the cell
// human-readable; Excel and Sheets both render a leading `'` as "this is text" and hide it.
const FORMULA_TRIGGER_CHARS = new Set(['=', '+', '-', '@', '\t', '\r']);

function neutralizeFormulaInjection(value: string): string {
  const firstChar = value.charAt(0);
  return firstChar && FORMULA_TRIGGER_CHARS.has(firstChar) ? `'${value}` : value;
}

function escapeCsvValue(value: string | null): string {
  if (value === null) return '';
  const safe = neutralizeFormulaInjection(value);
  const needsQuoting = /[",\n]/.test(safe);
  const escaped = safe.replace(/"/g, '""');
  return needsQuoting ? `"${escaped}"` : escaped;
}

export function recordsToCsv(records: CrmRecord[]): string {
  const header = CRM_FIELD_ORDER.join(',');
  const rows = records.map((record) => CRM_FIELD_ORDER.map((field) => escapeCsvValue(record[field])).join(','));
  return [header, ...rows].join('\n');
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadRecordsAsCsv(records: CrmRecord[], filename = 'groweasy-crm-import.csv'): void {
  downloadBlob(new Blob([recordsToCsv(records)], { type: 'text/csv;charset=utf-8;' }), filename);
}

export function downloadRecordsAsJson(records: CrmRecord[], filename = 'groweasy-crm-import.json'): void {
  downloadBlob(new Blob([JSON.stringify(records, null, 2)], { type: 'application/json' }), filename);
}
