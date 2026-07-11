/**
 * Few-shot examples for the extraction prompt. Kept as structured data (not raw prompt
 * text) so they can be unit-tested for internal consistency and rendered consistently by
 * `system-prompt.ts` — one source of truth for "what good extraction looks like."
 */

export interface FewShotExample {
  title: string;
  headers: string[];
  rows: Array<Record<string, string>>;
  expectedRecords: Array<Record<string, string | null>>;
  expectedSkippedRowIndexes: number[];
  explanation: string;
}

export const FEW_SHOT_EXAMPLES: FewShotExample[] = [
  {
    title: 'Facebook Lead Ads export — clean, predictable headers',
    headers: ['full_name', 'phone_number', 'email', 'created_time', 'campaign_name'],
    rows: [
      {
        full_name: 'Ananya Rao',
        phone_number: '+91 98765 43210',
        email: 'ananya.rao@example.com',
        created_time: '2026-04-02 10:15:00',
        campaign_name: 'Sarjapur Plots - Lead Gen',
      },
    ],
    expectedRecords: [
      {
        created_at: '2026-04-02T10:15:00.000Z',
        name: 'Ananya Rao',
        email: 'ananya.rao@example.com',
        country_code: '+91',
        mobile_without_country_code: '9876543210',
        company: null,
        city: null,
        state: null,
        country: null,
        lead_owner: null,
        crm_status: null,
        crm_note: null,
        data_source: 'sarjapur_plots',
        possession_time: null,
        description: null,
      },
    ],
    expectedSkippedRowIndexes: [],
    explanation:
      'Direct field matches map straightforwardly. "campaign_name" mentions "Sarjapur Plots" which confidently ' +
      'matches the allowed data_source "sarjapur_plots" — use it. The phone number is split into country_code and ' +
      'mobile_without_country_code.',
  },
  {
    title: 'Messy manually-created sheet — ambiguous headers, multiple contacts',
    headers: ['Customer', 'Contact No.', 'E-Mail ID', 'Remarks', 'Query Date'],
    rows: [
      {
        Customer: 'Rahul Mehta',
        'Contact No.': '9988776655 / 9112233445',
        'E-Mail ID': 'rahul.m@work.com, rahul.mehta@gmail.com',
        Remarks: 'Interested in 2BHK, will visit site next weekend',
        'Query Date': '15-04-2026',
      },
    ],
    expectedRecords: [
      {
        created_at: '2026-04-15T00:00:00.000Z',
        name: 'Rahul Mehta',
        email: 'rahul.m@work.com',
        country_code: '+91',
        mobile_without_country_code: '9988776655',
        company: null,
        city: null,
        state: null,
        country: null,
        lead_owner: null,
        crm_status: null,
        crm_note:
          'Interested in 2BHK, will visit site next weekend | Extra email: rahul.mehta@gmail.com | Extra phone: 9112233445',
        data_source: null,
        possession_time: null,
        description: null,
      },
    ],
    expectedSkippedRowIndexes: [],
    explanation:
      '"Customer" means the lead\'s name, "Contact No." means phone, "E-Mail ID" means email, "Remarks" is notes, ' +
      '"Query Date" is the creation date — infer meaning from context, not exact header text. Multiple phones/emails: ' +
      'keep the first, append the rest into crm_note. No column confidently matches an allowed data_source, so it is ' +
      'left blank rather than guessed.',
  },
  {
    title: 'Row with no usable contact information',
    headers: ['Name', 'City', 'Notes'],
    rows: [{ Name: 'Unknown Walk-in', City: 'Pune', Notes: 'Visited office, no contact left' }],
    expectedRecords: [],
    expectedSkippedRowIndexes: [0],
    explanation:
      'Neither an email nor a phone number is present or derivable anywhere in the row, so it MUST be skipped ' +
      'entirely — it must not appear in "records", only its index in "skippedRowIndexes".',
  },
];

export const BAD_EXAMPLE = {
  title: 'What NOT to do',
  scenario:
    'A row has headers ["Name", "City", "Source"] with values ["Vikram Singh", "Bangalore", "FB Ads Q2"]. There is ' +
    'no email or phone anywhere in the row.',
  badBehavior:
    'Inventing a phone number or email so the record "looks complete", or mapping "FB Ads Q2" to the closest-sounding ' +
    'allowed data_source like "meridian_tower" just because a value must go somewhere.',
  whyBad:
    'Hallucinating contact details creates fake leads a sales team will call and waste time on. Force-fitting an ' +
    'unrelated data_source pollutes lead-source reporting. The correct behavior is: skip the row (no contact info), ' +
    'and independently, always leave data_source blank when no allowed value is a confident match — never pick the ' +
    'closest one.',
};
