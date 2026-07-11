import { parsePhoneNumberFromString } from 'libphonenumber-js';

export interface NormalizedPhone {
  countryCode: string | null;
  nationalNumber: string | null;
}

/**
 * Normalizes an AI-extracted (country_code, mobile_without_country_code) pair into a clean,
 * consistent shape using libphonenumber-js. This is deliberately a defensive *second pass*
 * after AI extraction — the model handles the hard semantic work of finding the right
 * columns, this just cleans up formatting inconsistencies (spaces, dashes, leading zeros).
 * Falls back to best-effort digit extraction when the combined number isn't a strictly
 * valid phone number, since CRM data is often messy (test numbers, truncated exports).
 */
export function normalizePhone(
  rawCountryCode: string | null | undefined,
  rawNumber: string | null | undefined,
): NormalizedPhone {
  const digitsOnlyNumber = rawNumber ? rawNumber.replace(/\D/g, '') : '';
  if (!digitsOnlyNumber) {
    return { countryCode: null, nationalNumber: null };
  }

  const cleanedCountryCode = rawCountryCode ? rawCountryCode.replace(/\D/g, '') : '';
  const combined = cleanedCountryCode ? `+${cleanedCountryCode}${digitsOnlyNumber}` : `+${digitsOnlyNumber}`;

  const parsed = parsePhoneNumberFromString(combined);
  if (parsed?.isValid()) {
    return {
      countryCode: `+${parsed.countryCallingCode}`,
      nationalNumber: parsed.nationalNumber,
    };
  }

  return {
    countryCode: cleanedCountryCode ? `+${cleanedCountryCode}` : null,
    nationalNumber: digitsOnlyNumber,
  };
}

/** Extracts distinct phone-number-looking substrings from free text (e.g. a "notes" column). */
export function extractPhoneCandidates(text: string): string[] {
  const matches = text.match(/(\+?\d[\d\s\-().]{6,}\d)/g) ?? [];
  return Array.from(new Set(matches.map((match) => match.trim())));
}
