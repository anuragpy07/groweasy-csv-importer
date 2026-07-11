// This is the ONLY file in the application allowed to import a concrete LLM SDK. Every other
// module (services, controllers, tests) depends solely on the `AIProvider` interface, so
// swapping the underlying model vendor — OpenAI, Gemini, Groq, OpenRouter, Ollama, or anything
// else — means writing one new file that implements that interface and pointing
// `provider-factory.ts` at it. Nothing else in the codebase changes.
import LLMSdk from '@anthropic-ai/sdk';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { env } from '../../config/env.js';
import { AIProviderError, MalformedAIResponseError } from '../../errors/app-errors.js';
import { AiExtractionResponseSchema, type AiExtractionResponse } from '../../schemas/ai-response.schema.js';
import { buildSystemPrompt } from '../prompts/system-prompt.js';
import { renderCsvBlock } from '../prompts/render-csv-rows.util.js';
import type { AIProvider, AiExtractionInput } from './ai-provider.interface.js';

/** Status codes where retrying with the exact same request can never succeed. */
const NON_RETRYABLE_STATUSES = new Set([400, 401, 403, 404, 422]);

const TOOL_NAME = 'emit_crm_records';

/**
 * The tool's `input_schema` is derived from the exact same Zod schema used to validate the
 * response (`AiExtractionResponseSchema`), so the contract we declare to the model and the
 * contract we enforce afterwards can never drift apart.
 */
const TOOL_INPUT_SCHEMA = (() => {
  const schema = zodToJsonSchema(AiExtractionResponseSchema, { target: 'jsonSchema7', $refStrategy: 'none' }) as Record<
    string,
    unknown
  >;
  delete schema['$schema'];
  return schema;
})();

// The system prompt (including every few-shot example) is identical on every single batch
// call — built once at module load instead of re-serialized per request, and marked as an
// `ephemeral` prompt-cache breakpoint below so repeated batches within an import (and across
// imports, within the provider's cache TTL) skip re-processing several thousand tokens of
// static instructions, cutting both latency and cost on multi-batch imports.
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
  if (!(error instanceof LLMSdk.APIError)) return true;
  const status = error.status;
  if (status === undefined) return true;
  return !NON_RETRYABLE_STATUSES.has(status);
}

/**
 * Live, network-backed `AIProvider` implementation. Uses tool-use / forced-function-calling
 * (a mechanism supported, with varying APIs, by every modern instruction-following LLM) to
 * guarantee structured JSON output rather than parsing free-text — the specific request/response
 * shape below is the one concrete SDK detail that differs per vendor, which is exactly why it's
 * isolated in this single adapter file behind the vendor-neutral `AIProvider` interface.
 */
export class LLMProvider implements AIProvider {
  readonly name = 'live';
  private readonly client: LLMSdk;

  constructor(apiKey: string) {
    this.client = new LLMSdk({ apiKey, timeout: env.AI_REQUEST_TIMEOUT_MS });
  }

  async extractBatch(input: AiExtractionInput, signal?: AbortSignal): Promise<AiExtractionResponse> {
    let response;
    try {
      response = await this.client.messages.create(
        {
          model: env.AI_MODEL,
          max_tokens: estimateMaxTokens(input.rows.length),
          temperature: 0,
          // Both the tool definition and the system prompt are byte-identical on every
          // call, so each is marked as a prompt-cache breakpoint (see the SYSTEM_PROMPT
          // comment above).
          system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
          tools: [
            {
              name: TOOL_NAME,
              description:
                'Emit the CRM-mapped records and skipped row indexes for this batch of CSV rows. Must be called exactly once with every row accounted for.',
              input_schema: TOOL_INPUT_SCHEMA as LLMSdk.Tool.InputSchema,
              cache_control: { type: 'ephemeral' },
            },
          ],
          tool_choice: { type: 'tool', name: TOOL_NAME },
          messages: [{ role: 'user', content: renderBatchMessage(input) }],
        },
        { signal },
      );
    } catch (error) {
      throw new AIProviderError(
        'The AI provider request failed.',
        { cause: error instanceof Error ? error.message : String(error) },
        isRetryableApiError(error),
      );
    }

    const toolUseBlock = response.content.find(
      (block): block is LLMSdk.ToolUseBlock => block.type === 'tool_use' && block.name === TOOL_NAME,
    );

    if (!toolUseBlock) {
      throw new MalformedAIResponseError('AI response did not include the expected tool call.');
    }

    const parsed = AiExtractionResponseSchema.safeParse(toolUseBlock.input);
    if (!parsed.success) {
      throw new MalformedAIResponseError('AI response failed schema validation.', {
        issues: parsed.error.flatten(),
      });
    }

    return parsed.data;
  }
}
