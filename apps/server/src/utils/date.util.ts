const DMY_PATTERN =
  /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;

function buildDate(day: number, month: number, year: number, hour: number, minute: number, second: number): Date | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Resolves a `\d{1,2}[/-]\d{1,2}[/-]\d{2,4}` match into a UTC Date. GrowEasy's leads are
 * predominantly Indian real-estate CRM exports (day-first dates), so the first number is
 * assumed to be the day by default. If that produces an impossible month (i.e. the second
 * number is > 12), it can only mean the source used month-first for this value — the two are
 * swapped rather than giving up, since a day value > 12 unambiguously resolves the ambiguity
 * either way.
 */
function resolveAmbiguousDmy(match: RegExpExecArray): Date | null {
  const [, n1, n2, year, hour = '0', minute = '0', second = '0'] = match;
  const a = Number(n1);
  const b = Number(n2);
  const fullYear = year!.length === 2 ? Number(year) + 2000 : Number(year);
  const h = Number(hour);
  const min = Number(minute);
  const s = Number(second);

  return buildDate(a, b, fullYear, h, min, s) ?? buildDate(b, a, fullYear, h, min, s);
}

/**
 * Normalizes an arbitrary date-ish string into an ISO-8601 string that is guaranteed to be
 * parseable by `new Date(...)`, per the assignment's `created_at` requirement. Returns null
 * rather than guessing when the value cannot be confidently parsed — a blank field is far
 * safer for a CRM than a wrong date.
 *
 * The ambiguous `D/M/Y` numeric pattern is checked *before* falling back to JavaScript's own
 * `new Date(...)` parsing, not after. `new Date("05/12/2026")` happily parses as MM/DD/YYYY
 * (US convention) without ever throwing — if that ran first, it would silently misinterpret
 * every day-first date whose day is ≤ 12 (i.e. roughly half of them) as the wrong month/day,
 * with no error to catch. Only a genuinely unambiguous format (a named month, a YYYY-MM-DD
 * ISO string, etc.) is left to the native parser.
 */
export function normalizeDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const match = DMY_PATTERN.exec(trimmed);
  if (match) {
    const resolved = resolveAmbiguousDmy(match);
    if (resolved) return resolved.toISOString();
  }

  const direct = new Date(trimmed);
  if (!Number.isNaN(direct.getTime())) {
    return direct.toISOString();
  }

  return null;
}
