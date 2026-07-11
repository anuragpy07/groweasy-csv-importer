import { z } from 'zod';

/**
 * The exact wire shape we ask the AI provider to produce for one CSV row (see
 * `ai/prompts/system-prompt.ts` and `ai/providers/llm.provider.ts`, which derives the tool's
 * `input_schema` from this same schema via `zod-to-json-schema`). Kept transform-free so it
 * converts cleanly to JSON Schema — cosmetic cleanup (trimming, empty string → null) happens
 * afterwards in `sanitizeDraft`, not here.
 */
export const AiCrmDraftSchema = z.object({
  rowIndex: z.number().int().nonnegative().describe('Index of this row within the current batch (0-based).'),
  created_at: z.string().nullable(),
  name: z.string().nullable(),
  email: z.string().nullable(),
  country_code: z.string().nullable(),
  mobile_without_country_code: z.string().nullable(),
  company: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  country: z.string().nullable(),
  lead_owner: z.string().nullable(),
  crm_status: z.string().nullable(),
  crm_note: z.string().nullable(),
  data_source: z.string().nullable(),
  possession_time: z.string().nullable(),
  description: z.string().nullable(),
});

export type AiCrmDraft = z.infer<typeof AiCrmDraftSchema>;

export const AiExtractionResponseSchema = z.object({
  records: z.array(AiCrmDraftSchema),
  skippedRowIndexes: z.array(z.number().int().nonnegative()).default([]),
});

export type AiExtractionResponse = z.infer<typeof AiExtractionResponseSchema>;

/** Trims every string field and converts empty strings to null so downstream code sees uniform blanks. */
export function sanitizeDraft(draft: AiCrmDraft): AiCrmDraft {
  const clean = (value: string | null): string | null => {
    if (value === null) return null;
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  };

  return {
    rowIndex: draft.rowIndex,
    created_at: clean(draft.created_at),
    name: clean(draft.name),
    email: clean(draft.email),
    country_code: clean(draft.country_code),
    mobile_without_country_code: clean(draft.mobile_without_country_code),
    company: clean(draft.company),
    city: clean(draft.city),
    state: clean(draft.state),
    country: clean(draft.country),
    lead_owner: clean(draft.lead_owner),
    crm_status: clean(draft.crm_status),
    crm_note: clean(draft.crm_note),
    data_source: clean(draft.data_source),
    possession_time: clean(draft.possession_time),
    description: clean(draft.description),
  };
}

/**
 * Returns the canonically-cased member of `allowed` matching `value`, otherwise null — never
 * trusts the model's enum choice blindly. Case-insensitive on purpose: the prompt asks for
 * exact casing and temperature 0 makes drift unlikely, but rejecting an otherwise-correct
 * `sale_done` back to null over a casing mismatch would throw away good data for no reason
 * this validator actually cares about (it's still a strict allow-list match, not fuzzy).
 */
export function sanitizeEnum<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  return allowed.find((candidate) => candidate.toLowerCase() === normalized) ?? null;
}
