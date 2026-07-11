import { z } from 'zod';

/**
 * The only `crm_status` values the GrowEasy CRM accepts. The AI must pick one of these
 * or leave the field blank — never invent a new status.
 */
export const CRM_STATUS_VALUES = [
  'GOOD_LEAD_FOLLOW_UP',
  'DID_NOT_CONNECT',
  'BAD_LEAD',
  'SALE_DONE',
] as const;

export type CrmStatus = (typeof CRM_STATUS_VALUES)[number];

/**
 * The only `data_source` values the GrowEasy CRM accepts. Left blank when the AI cannot
 * confidently match the CSV's source to one of these known lead channels.
 */
export const DATA_SOURCE_VALUES = [
  'leads_on_demand',
  'meridian_tower',
  'eden_park',
  'varah_swamy',
  'sarjapur_plots',
] as const;

export type DataSource = (typeof DATA_SOURCE_VALUES)[number];

/** Trims a string and converts empty results to null so blanks are represented uniformly. */
const nullableTrimmedString = z
  .string()
  .trim()
  .transform((value) => (value.length === 0 ? null : value))
  .nullable()
  .default(null);

/**
 * Canonical, fully-validated GrowEasy CRM lead record. This is the shape returned by the
 * `/api/upload` endpoint after AI extraction, server-side normalization, and validation —
 * it is the single source of truth consumed by both the backend and the frontend.
 */
export const CrmRecordSchema = z.object({
  id: z.string(),
  sourceRow: z.number().int().nonnegative(),
  created_at: nullableTrimmedString,
  name: nullableTrimmedString,
  email: nullableTrimmedString,
  country_code: nullableTrimmedString,
  mobile_without_country_code: nullableTrimmedString,
  company: nullableTrimmedString,
  city: nullableTrimmedString,
  state: nullableTrimmedString,
  country: nullableTrimmedString,
  lead_owner: nullableTrimmedString,
  crm_status: z.enum(CRM_STATUS_VALUES).nullable().default(null),
  crm_note: nullableTrimmedString,
  data_source: z.enum(DATA_SOURCE_VALUES).nullable().default(null),
  possession_time: nullableTrimmedString,
  description: nullableTrimmedString,
});

export type CrmRecord = z.infer<typeof CrmRecordSchema>;

/** Ordered list of CRM field keys, used to drive table columns and CSV export headers. */
export const CRM_FIELD_ORDER = [
  'created_at',
  'name',
  'email',
  'country_code',
  'mobile_without_country_code',
  'company',
  'city',
  'state',
  'country',
  'lead_owner',
  'crm_status',
  'crm_note',
  'data_source',
  'possession_time',
  'description',
] as const satisfies readonly (keyof CrmRecord)[];

export const SKIP_REASONS = [
  'missing_contact_info',
  'ai_batch_failed',
  'invalid_ai_output',
] as const;

export type SkipReason = (typeof SKIP_REASONS)[number];

export const SkippedRecordSchema = z.object({
  sourceRow: z.number().int().nonnegative(),
  reason: z.enum(SKIP_REASONS),
  message: z.string(),
  raw: z.record(z.string(), z.string()),
});

export type SkippedRecord = z.infer<typeof SkippedRecordSchema>;
