import type { AiExtractionResponse } from '../../schemas/ai-response.schema.js';

export interface AiExtractionInput {
  headers: string[];
  /** Raw CSV rows for this batch, keyed by original header name. */
  rows: Array<Record<string, string>>;
}

/**
 * Common contract every AI backend (a live LLM-backed adapter — OpenAI, Gemini, Groq,
 * OpenRouter, Ollama, or any other instruction-following model — or the offline mock) must
 * implement. `extraction.service.ts` only ever talks to this interface, so swapping providers
 * — or adding a new one — never touches orchestration, retry, or validation logic.
 */
export interface AIProvider {
  readonly name: string;
  /** `signal` aborts an in-flight request when the client disconnects or cancels the import. */
  extractBatch(input: AiExtractionInput, signal?: AbortSignal): Promise<AiExtractionResponse>;
}
