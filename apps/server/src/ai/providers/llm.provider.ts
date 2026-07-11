// This is the ONLY file in the application allowed to import a concrete LLM SDK. Every other
// module (services, controllers, tests) depends solely on the `AIProvider` interface, so
// swapping the underlying model vendor — OpenAI, Anthropic, Groq, OpenRouter, Ollama, or anything
// else — means writing one new file that implements that interface and pointing
// `provider-factory.ts` at it. Nothing else in the codebase changes.
import { ApiError, FunctionCallingConfigMode, GoogleGenAI, Type, type FunctionDeclaration, type Schema } from '@google/genai';
import { CRM_FIELD_ORDER } from '@groweasy/shared';
import { env } from '../../config/env.js';
import { AIProviderError, MalformedAIResponseError } from '../../errors/app-errors.js';
import { AiExtractionResponseSchema, type AiExtractionResponse } from '../../schemas/ai-response.schema.js';
import { buildSystemPrompt } from '../prompts/system-prompt.js';
import { renderCsvBlock } from '../prompts/render-csv-rows.util.js';
import type { AIProvider, AiExtractionInput } from './ai-provider.interface.js';

/** HTTP status codes where retrying with the exact same request can never succeed. */
const NON_RETRYABLE_STATUSES = new Set([400, 401, 403, 404, 422]);

const FUNCTION_NAME = 'emit_crm_records';

/**
 * Every CRM draft field (besides `rowIndex`) is a nullable string — see `AiCrmDraftSchema`.
 * Derived from `CRM_FIELD_ORDER` (the shared package's single source of truth for the CRM
 * field list) rather than hand-duplicated, so adding/renaming a CRM field never requires a
 * second edit here to stay in sync.
 */
const RECORD_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    rowIndex: {
      type: Type.INTEGER,
      description: 'Index of this row within the current batch (0-based).',
    },
    ...Object.fromEntries(CRM_FIELD_ORDER.map((field) => [field, { type: Type.STRING, nullable: true }])),
  },
  required: ['rowIndex', ...CRM_FIELD_ORDER],
};

const FUNCTION_DECLARATION: FunctionDeclaration = {
  name: FUNCTION_NAME,
  description:
    'Emit the CRM-mapped records and skipped row indexes for this batch of CSV rows. Must be called exactly once with every row accounted for.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      records: { type: Type.ARRAY, items: RECORD_SCHEMA },
      skippedRowIndexes: { type: Type.ARRAY, items: { type: Type.INTEGER } },
    },
    required: ['records', 'skippedRowIndexes'],
  },
};

// The system prompt (including every few-shot example) is identical on every single batch
// call, so it's built once at module load instead of re-serialized per request.
const SYSTEM_PROMPT = buildSystemPrompt();

function estimateMaxTokens(rowCount: number): number {
  // Each record has ~15 fields; budget generously per row and cap to stay within model limits.
  return Math.min(8192, 1024 + rowCount * 220);
}

function renderBatchMessage(input: AiExtractionInput): string {
  const instruction = `Map the following ${input.rows.length} CSV rows onto the GrowEasy CRM schema.\n\n`;
  return instruction + renderCsvBlock(input.headers, input.rows);
}

/** Classifies whether retrying the exact same request could plausibly succeed. */
function isRetryableApiError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  return !NON_RETRYABLE_STATUSES.has(error.status);
}

/**
 * Live, network-backed `AIProvider` implementation. Uses forced function-calling (a mechanism
 * supported, with varying APIs, by every modern instruction-following LLM) to guarantee
 * structured JSON output rather than parsing free-text — the specific request/response shape
 * below is the one concrete SDK detail that differs per vendor, which is exactly why it's
 * isolated in this single adapter file behind the vendor-neutral `AIProvider` interface.
 */
export class LLMProvider implements AIProvider {
  readonly name = 'live';
  private readonly client: GoogleGenAI;

  constructor(apiKey: string) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async extractBatch(input: AiExtractionInput, signal?: AbortSignal): Promise<AiExtractionResponse> {
    let response;
    try {
      response = await this.client.models.generateContent({
        model: env.AI_MODEL,
        contents: renderBatchMessage(input),
        config: {
          systemInstruction: SYSTEM_PROMPT,
          temperature: 0,
          maxOutputTokens: estimateMaxTokens(input.rows.length),
          tools: [{ functionDeclarations: [FUNCTION_DECLARATION] }],
          toolConfig: {
            functionCallingConfig: { mode: FunctionCallingConfigMode.ANY, allowedFunctionNames: [FUNCTION_NAME] },
          },
          abortSignal: signal,
        },
      });
    } catch (error) {
      throw new AIProviderError(
        'The AI provider request failed.',
        { cause: error instanceof Error ? error.message : String(error) },
        isRetryableApiError(error),
      );
    }

    const functionCall = response.functionCalls?.find((call) => call.name === FUNCTION_NAME);
    if (!functionCall) {
      throw new MalformedAIResponseError('AI response did not include the expected function call.');
    }

    const parsed = AiExtractionResponseSchema.safeParse(functionCall.args);
    if (!parsed.success) {
      throw new MalformedAIResponseError('AI response failed schema validation.', {
        issues: parsed.error.flatten(),
      });
    }

    return parsed.data;
  }
}
