/**
 * Single canonical way to render CSV rows into prompt text. Used both for the few-shot
 * examples baked into the system prompt (`system-prompt.ts`) and for the real batch message
 * sent at inference time (`ai/providers/llm.provider.ts`) — if those two ever used slightly
 * different formats, the few-shot demonstrations wouldn't actually match what the model sees
 * for real, undermining the whole point of showing worked examples.
 */
export function renderCsvRows(headers: string[], rows: Array<Record<string, string>>): string {
  return rows
    .map((row, index) => {
      const cells = headers.map((header) => `${header}=${JSON.stringify(row[header] ?? '')}`).join(', ');
      return `row[${index}]: { ${cells} }`;
    })
    .join('\n');
}

export function renderCsvBlock(headers: string[], rows: Array<Record<string, string>>): string {
  return `headers: ${JSON.stringify(headers)}\n${renderCsvRows(headers, rows)}`;
}
