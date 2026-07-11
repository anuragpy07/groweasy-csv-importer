# GrowEasy AI CSV Importer

An AI-powered CSV importer that takes a lead export from *anywhere* — Facebook Lead Ads,
Google Ads, Excel, another CRM, a marketing agency spreadsheet, or a manually created sheet —
and intelligently maps it onto the GrowEasy CRM lead schema, without ever assuming fixed
column names.

The hard part of this assignment isn't parsing CSVs. It's building a system that stays
accurate when every input file has different, messy, ambiguous headers. Everything below is
organized around that goal first, and around clean, production-shaped engineering second.

| Upload | Preview | Results |
|---|---|---|
| ![Upload step](docs/screenshots/01-upload.png) | ![Preview step](docs/screenshots/02-preview.png) | ![Results step](docs/screenshots/04-results.png) |

## Live links

- **App:** https://groweasy-csv-importer-web-omega.vercel.app
- **API:** https://groweasy-server.onrender.com (health check: [`/health`](https://groweasy-server.onrender.com/health))

The backend is on Render's free tier, so the first request after a period of inactivity may take
up to ~50s while the instance spins back up — this is a free-tier cold start, not a bug.

## Table of contents

- [Architecture](#architecture)
- [Why these decisions](#why-these-decisions)
- [AI prompt engineering](#ai-prompt-engineering)
- [Security & production hardening](#security--production-hardening)
- [Project structure](#project-structure)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [API reference](#api-reference)
- [Testing](#testing)
- [Deployment](#deployment)
- [What's implemented vs. deferred](#whats-implemented-vs-deferred)
- [Tradeoffs & future improvements](#tradeoffs--future-improvements)

## Architecture

```
                         ┌──────────────────────────┐
                         │        apps/web           │
                         │  Next.js 15 · TS · Tailwind│
                         │                            │
  1. drag & drop CSV  →  │  PapaParse (client-side)   │
  2. instant preview     │  raw preview, no AI yet     │
  3. confirm import  →   │  fetch() + ReadableStream   │
                         └───────────┬────────────────┘
                                     │ multipart POST /api/upload
                                     │ SSE progress stream ↓
                         ┌───────────▼────────────────┐
                         │       apps/server           │
                         │  Express · TS               │
                         │                              │
                         │  csv-parser.service           │  streaming CSV → rows
                         │        │                       │
                         │  extraction.service            │  batch → concurrency pool
                         │        │                       │  → retry w/ backoff
                         │        ▼                       │
                         │  ai/provider-factory            │
                         │   ├─ LLMProvider (live)           │  tool-use, forced JSON
                         │   └─ MockAiProvider (no API key)   │  offline synonym matcher
                         │        │                       │
                         │  normalization.service         │  phone/date/email cleanup
                         │        │                       │  + cross-batch dedupe
                         │        ▼                       │
                         │  SSE events → done + payload  │
                         └───────────┬────────────────┘
                                     │
                         ┌───────────▼────────────────┐
                         │     packages/shared          │
                         │  Zod CRM schema · API/SSE     │
                         │  types — imported by both      │
                         │  apps, single source of truth   │
                         └──────────────────────────────┘
```

Frontend and backend are separate deployable services (as the brief's tech stack section
asks for), sharing zero duplicated types via `packages/shared`.

## Why these decisions

**A separate Express backend, not Next.js API routes.** The brief explicitly lists a
Node.js/Express backend and a Next.js frontend as distinct pieces with independent deploy
targets (Vercel / Railway). Splitting them also keeps the AI/CSV-processing pipeline free of
serverless request-duration limits.

**`POST /api/upload` streams Server-Sent Events instead of one blocking JSON response.**
This single mechanism is what powers "Sending batch 3/10…", live progress, and an ETA on the
frontend — turning several "bonus" asks (progress indicators, streaming/incremental
extraction) into one clean primitive instead of three bolted-on features. `EventSource` can't
send a POST body, so the client reads the stream manually via `fetch` + a `ReadableStream`
reader (`lib/api-client.ts`).

**A mock AI provider, selected automatically when no API key is configured.** Both
`LLMProvider` (the live, network-backed adapter) and `MockAiProvider` implement the same
`AIProvider` interface, so `extraction.service.ts` never knows which one it's talking to. This
means the app is fully runnable and demoable without an API key, and — more importantly — the
entire integration test suite runs offline and deterministically in CI, never hitting a real
LLM. `LLMProvider` (`ai/providers/llm.provider.ts`) is also the *only* file in the codebase
that imports a concrete LLM SDK — swapping to a different vendor means rewriting that one file
behind the same interface, nothing else changes.

**A shared `packages/shared`.** The CRM field list, the two enums (`crm_status`,
`data_source`), and the API/SSE contracts are defined once and imported by both apps. The AI
provider's function-declaration schema is built from `CRM_FIELD_ORDER` — the same shared list
that drives the results table's columns and the CSV export header — and the response is
independently validated against the same `AiExtractionResponseSchema` used for the mock
provider, so the contract we declare to the model and the contract we enforce afterwards can
never drift apart.

**Defense in depth against the model.** The prompt instructs the model on the skip rule and the
enum constraints, but the server never trusts that blindly: every AI-returned record is
re-validated with Zod, a hallucinated `crm_status`/`data_source` value is silently dropped to
`null` rather than accepted, and a record without a real email or phone is moved to `skipped`
even if the model included it in `records`. A batch that exhausts its retries doesn't fail the
whole import — its rows are marked skipped and every other batch's results are still returned.

**Cancelling an import actually stops paying for it.** Hitting "Cancel import" aborts the
client's `fetch`, which closes the SSE connection; the server ties that close event to an
`AbortSignal` threaded through `runExtraction` → the concurrency pool → the AI provider call
itself, so any batch that hasn't started is skipped and any batch mid-flight has its network
request aborted rather than being left to run (and be billed) to completion for a response
nobody will ever read.

**Retries are classified, not blind.** A batch failure only retries when it's plausibly
transient. `LLMProvider` inspects the AI SDK's error status and marks 4xx failures like an
invalid API key or a malformed request as non-retryable; `extraction.service.ts` checks that
flag before backing off and retrying, so a guaranteed-to-fail request doesn't burn through
every retry attempt (and their backoff delays) before finally giving up.

## AI prompt engineering

This is the part the brief weighs most heavily, so it gets a real prompt, not a one-liner
(`apps/server/src/ai/prompts/system-prompt.ts`):

- **Semantic column matching, not literal matching.** The prompt explicitly teaches the model
  to infer meaning from headers it has never seen ("customer" / "client" / "buyer" → `name`;
  "contact no." / "cell" / "whatsapp" → phone), the exact style of ambiguity called out in the
  brief.
- **A fixed JSON contract via forced tool-use / function-calling**, not "please output JSON" in
  prose. The request forces a single tool call (`emit_crm_records`) at `temperature: 0`, so the
  model literally cannot return markdown or explanation — the provider rejects the response
  before it ever reaches our code if it doesn't match the schema. This mechanism (forced
  function-calling) is supported, with slightly different request shapes, by every modern
  instruction-following LLM API — the one vendor-specific request shape lives entirely inside
  `ai/providers/llm.provider.ts`, isolated behind the `AIProvider` interface.
- **The exact allowed-value rules from the brief**, spelled out as hard constraints: only the
  four `crm_status` values or blank, only the five `data_source` values or blank, ISO-8601
  dates parseable by `new Date(...)`, first-email/first-phone-wins with the rest folded into
  `crm_note`, and the mandatory skip-if-no-contact-info rule.
- **Three worked few-shot examples** (`ai/prompts/examples.ts`) covering a clean Facebook-style
  export, a messy manually-created sheet with multiple phones/emails and ambiguous headers, and
  a row with no contact info that must be skipped — plus **one explicit counterexample** of
  hallucinated behavior (inventing a phone number, force-fitting an unrelated `data_source`)
  with an explanation of why it's wrong. Showing wrong behavior alongside right behavior is a
  known lever for structured-extraction accuracy that a rules-only prompt doesn't get you.
- **Batching + bounded concurrency + retries.** Rows are split into batches (`BATCH_SIZE`,
  default 25), sent through a small concurrency pool (`BATCH_CONCURRENCY`, default 3), and each
  batch call is wrapped in exponential backoff with jitter (`AI_MAX_RETRIES`, default 3) —
  covering both "the model returned invalid JSON" and "the network/API call failed" as retry
  triggers.
- **The few-shot examples use the exact same rendering as the real request.** Both
  `system-prompt.ts`'s worked examples and `llm.provider.ts`'s actual per-batch message call
  the same `renderCsvRows` helper (`ai/prompts/render-csv-rows.util.ts`). Early on these were
  two independently hand-written formats — subtly different from each other — which defeats
  the purpose of a worked example: the model was being shown one input shape and then handed a
  different one at inference time.
- **Explicit resolution rules for ambiguous dates.** A numeric date like `04/05/2026` is
  genuinely ambiguous between DD/MM and MM/DD. Rather than leaving that to chance, the prompt
  gives an explicit priority order (day-value-over-12 forces DD/MM; otherwise default to
  DD/MM since GrowEasy's leads skew Indian real-estate exports; fall back to null over guessing
  wrong).
- **Built once, reused everywhere.** The system prompt (rules + all few-shot examples, several
  thousand tokens) and the function-declaration schema are byte-identical on every batch call and
  are built once at module load, not re-serialized per request. Several providers (including
  Anthropic's `cache_control` breakpoints) can additionally cache this static prefix
  server-side across calls to cut latency/cost on multi-batch imports — worth wiring up if a
  future adapter swap targets one of those providers specifically.

## Security & production hardening

- **Helmet, CORS allowlist, and a request-size cap** on every route; the upload route
  additionally rate-limits per client (`RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX_REQUESTS`).
- **`TRUST_PROXY` is opt-in, not assumed.** Rate limiting keys on the client's IP, which is only
  correct if Express knows how many reverse-proxy hops to trust (`app.set('trust proxy', ...)`).
  Left at `0` by default — enabling it without an actual proxy in front would let a client spoof
  `X-Forwarded-For` to dodge the rate limit entirely — and documented per platform below.
- **Compression is skipped for the SSE stream.** The `compression` middleware buffers writes to
  build efficient gzip frames, which silently turns a "live" progress stream into a laggy,
  batched one. `/api/upload`'s `text/event-stream` responses are explicitly excluded from
  compression; everything else still benefits from it.
- **CSV/formula-injection protection on export.** Every exported field ultimately originated in
  someone else's uploaded CSV — `crm_note`, `description`, `company`, etc. are all free text. A
  cell starting with `=`, `+`, `-`, or `@` is prefixed with a single quote before being written to
  the exported CSV, neutralizing a well-known attack where a formula planted in source data
  executes the moment a sales rep opens the export in Excel/Sheets.
- **The AI's output is never trusted as-is** (see [Defense in depth](#why-these-decisions)
  above) — enum values, the skip rule, and row accounting are all independently re-verified
  server-side regardless of what the model claims.
- **Fail-fast config, fail-safe process.** All env vars are Zod-validated at startup; both
  `unhandledRejection` and `uncaughtException` are handled explicitly (the latter logs and exits
  rather than continuing to serve requests on a process whose state may be corrupted, letting
  the container orchestrator restart a clean instance) instead of relying on Node's default
  behavior.
- **Client-side guardrails.** The upload dropzone only accepts `.csv`; a file over
  `MAX_CSV_FILE_SIZE_MB` (mirroring the server's own limit) is rejected before the browser even
  attempts to parse it, instead of parsing thousands of rows only to have the server reject the
  confirm request afterwards.

## Project structure

```
groweasy-csv-importer/
├── apps/
│   ├── web/                Next.js 15 frontend
│   │   ├── app/             routes (thin — logic lives in components/hooks)
│   │   ├── components/
│   │   │   ├── importer/     the 4-step import flow
│   │   │   ├── ui/            hand-built shadcn-style primitives (button, card, table, …)
│   │   │   └── theme/         dark mode
│   │   ├── hooks/use-csv-upload.ts   the whole flow as one reducer-backed state machine
│   │   └── lib/               api client (SSE), CSV parsing, CSV/JSON export
│   └── server/              Express backend
│       └── src/
│           ├── ai/           provider interface, live (LLMProvider) + mock providers, prompts
│           ├── services/     csv-parser, extraction (orchestration), normalization
│           ├── middleware/   upload (multer), rate limiting, error handling, logging
│           ├── config/       zod-validated env, constants
│           └── errors/       typed AppError hierarchy
├── packages/shared/         Zod CRM schema + API/SSE types, imported by both apps
├── docker-compose.yml
└── README.md
```

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | Next.js 15 (App Router), TypeScript, Tailwind CSS, hand-built shadcn-style components |
| Data table | TanStack Table + TanStack Virtual (virtualized, sticky-header, scrollable) |
| Backend | Node.js, Express, TypeScript (strict, ESM) |
| CSV parsing | `csv-parse` (server, streaming), PapaParse (client, preview-only) |
| AI | Provider-agnostic `AIProvider` interface (forced function-calling, temperature 0); currently wired to `@google/genai` (Gemini) behind that interface, swappable for OpenAI/Anthropic/Groq/OpenRouter/Ollama by replacing one adapter file |
| Validation | Zod everywhere — env vars, AI responses, API contracts |
| Testing | Vitest (+ Supertest for API integration tests, + React Testing Library for components) |
| Tooling | pnpm workspaces, ESLint (flat config) + Prettier, Docker |

## Getting started

### Prerequisites

- Node.js 20+
- pnpm 10+ (`corepack enable` will pick up the pinned version automatically)

### Install

```bash
pnpm install
```

### Configure environment variables

```bash
cp apps/server/.env.example apps/server/.env
cp apps/web/.env.example apps/web/.env.local
```

`apps/server/.env` works out of the box with no changes — leaving `AI_API_KEY` blank makes the
server automatically use the deterministic mock AI provider (see
[Why these decisions](#why-these-decisions)). To use real AI-powered extraction, set:

```
AI_PROVIDER=live
AI_API_KEY=your-api-key-here
```

(The expected key format depends on whichever SDK is wired into
`ai/providers/llm.provider.ts` — see [AI prompt engineering](#ai-prompt-engineering) for how to
point it at a different vendor.)

### Run

```bash
pnpm dev            # backend on :4000 and frontend on :3000, in parallel
# or individually:
pnpm dev:server
pnpm dev:web
```

Open http://localhost:3000.

### Build & test

```bash
pnpm build           # builds shared → server → web
pnpm test            # backend + frontend test suites
pnpm lint             # eslint across all workspaces
pnpm typecheck        # tsc --noEmit across all workspaces
```

## Environment variables

### `apps/server/.env`

| Variable | Default | Description |
|---|---|---|
| `PORT` | `4000` | HTTP port |
| `CORS_ORIGIN` | `http://localhost:3000` | Comma-separated list of allowed frontend origins |
| `AI_PROVIDER` | `live` | `live` or `mock`. Falls back to `mock` automatically if `live` is set but no API key is present |
| `AI_API_KEY` | _(none)_ | Required for real AI extraction |
| `AI_MODEL` | `gemini-2.5-flash` | Any model id supported by the SDK wired into `ai/providers/llm.provider.ts` and that supports function-calling |
| `MAX_FILE_SIZE_MB` | `10` | Upload size cap |
| `MAX_ROWS` | `20000` | Row count cap (parser aborts early past this) |
| `BATCH_SIZE` | `25` | Rows sent to the AI per request |
| `BATCH_CONCURRENCY` | `3` | Max batches in flight at once |
| `AI_MAX_RETRIES` | `3` | Retries per batch on failure/malformed JSON |
| `AI_RETRY_BASE_DELAY_MS` | `300` | Exponential backoff base |
| `AI_REQUEST_TIMEOUT_MS` | `30000` | Per-request timeout to the AI provider |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX_REQUESTS` | `900000` / `20` | Rate limit on `/api/upload` |
| `TRUST_PROXY` | `0` | Number of reverse-proxy hops in front of this server. Set to `1` on Railway/Render/Vercel/behind nginx — see [Deployment](#deployment) |

### `apps/web/.env.local`

| Variable | Default | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | Base URL of the backend |

All env vars are validated with Zod at server startup (`config/env.ts`) — a missing or
malformed required variable fails fast with a readable error instead of booting into an
undefined state.

## API reference

### `POST /api/upload`

`multipart/form-data` with a single field `file` (the CSV). Responds `200` with
`Content-Type: text/event-stream` and streams newline-delimited SSE events:

```
data: {"type":"parsing","totalRows":42,"headers":["Full Name","Contact No.",...]}
data: {"type":"batches:planned","totalBatches":2,"batchSize":25}
data: {"type":"batch:start","batchIndex":0,"totalBatches":2,"rowStart":0,"rowEnd":24}
data: {"type":"batch:retry","batchIndex":0,"totalBatches":2,"attempt":1,"maxAttempts":3,"reason":"..."}
data: {"type":"batch:complete","batchIndex":0,"totalBatches":2,"extracted":23,"skipped":2}
data: {"type":"batch:failed","batchIndex":1,"totalBatches":2,"reason":"..."}
data: {"type":"done","payload":{"records":[...],"skipped":[...],"stats":{...}}}
data: {"type":"error","message":"...","code":"EMPTY_CSV"}
```

The final `done` event's `payload` is:

```ts
{
  records: CrmRecord[];       // fully validated, deduplicated, ready-to-import leads
  skipped: SkippedRecord[];   // { sourceRow, reason, message, raw }
  stats: {
    totalRows, imported, skipped, duplicatesRemoved,
    batchesProcessed, batchesFailed, processingTimeMs
  }
}
```

Request-level failures that happen *before* the stream opens (no file attached, wrong file
type, file too large, rate limited) return a normal JSON error instead:

```json
{ "success": false, "error": { "code": "UNSUPPORTED_FILE_TYPE", "message": "..." } }
```

### `GET /health`

Liveness check: `{ "status": "ok", "aiProvider": "live" | "mock", "uptimeSeconds": ... }`.

## Testing

```bash
pnpm test
```

- **Backend (66 tests):** CSV parser edge cases (BOM, quoted commas, embedded newlines,
  malformed/empty files, row caps), phone/date normalization (including a regression test for
  an AI-hallucinated, unparseable `created_at` correctly becoming `null` rather than shipping
  raw garbage), retry backoff (fake timers), the bounded concurrency pool, AI-response schema
  validation and case-insensitive enum sanitization, the mock AI provider's header-matching
  logic, batch orchestration (including a batch that fails all retries, a cancelled import that
  must never call the AI provider once aborted, and a non-retryable error that must not be
  retried), and a full Supertest integration test against `/api/upload` — all offline, against
  the mock provider, no API key or network required.
- **Frontend (28 tests):** the upload reducer's every state transition (idle → previewing →
  processing → completed/error, including a rejected upload stream), the dropzone's file
  picker / drag-drop / disabled / keyboard interactions, CSV export formatting/escaping and
  formula-injection neutralization, the debounce hook's timer behavior, the oversized-file
  guard, and client-side CSV parsing.
- The full 4-step flow was also driven end-to-end in a real headless browser (upload → preview
  → confirm → live progress → results → export) against the mock provider; the screenshots
  above are from that run.
- **Both Dockerfiles were actually built and run**, not just written: `docker build` +
  `docker run` for each image, followed by a real `curl` health check and CSV upload against
  the containerized backend, and an HTML response check against the containerized frontend.
  This caught two real bugs before they could surprise anyone deploying from this repo — pnpm
  v10's `deploy` command needing `--legacy` without `inject-workspace-packages` configured, and
  `next start` trying to install TypeScript at container startup because `next.config.ts` isn't
  available in a `--prod`-only dependency tree (fixed by using `next.config.mjs` instead, per
  Next.js's own recommendation for this exact scenario).

## Deployment

The live links above are deployed exactly this way: backend on Render, frontend on Vercel.

### Backend → Render (or Railway/Fly/any Docker host)

```bash
docker build -f apps/server/Dockerfile -t groweasy-server .
docker run -p 4000:4000 --env-file apps/server/.env groweasy-server
```

`apps/server/railway.json` points Railway at the Dockerfile directly; on Render, create a
**Web Service** from this repo with **Environment: Docker** and **Dockerfile Path:
`apps/server/Dockerfile`** (repo root as the Docker build context — leave "Root Directory"
blank). Set the environment variables from the table above in the service settings — at
minimum `AI_API_KEY` and `CORS_ORIGIN` pointing at your deployed frontend URL, and
**`TRUST_PROXY=1`** (Render/Railway/Fly all put exactly one reverse proxy in front of your
container; without this, rate limiting keys on the proxy's IP instead of each real client's).

### Frontend → Vercel

Import the repo and set **Root Directory** to `apps/web`. `apps/web/vercel.json` overrides
Vercel's default build command to `cd ../.. && pnpm --filter @groweasy/shared build && pnpm
--filter web build` — this is required, not optional: `@groweasy/shared`'s package.json points
at its compiled `./dist/index.js`, and Vercel's default `next build` never triggers that
package's own `tsc` build on its own, so the deploy fails with `Module not found: Can't resolve
'@groweasy/shared'` without it. (The Docker builds already got this right via explicit build
ordering in each Dockerfile; this brings Vercel's build command in line with the same sequence.)
Set `NEXT_PUBLIC_API_URL` to your deployed backend URL under Production and Preview.

### Everything locally via Docker Compose

```bash
docker compose up --build
```

Starts both services; set `AI_API_KEY` in your shell first if you want real AI
extraction instead of the mock provider.

## What's implemented vs. deferred

**Implemented:** drag & drop upload, instant client-side preview (no AI), confirm-gated
import, live SSE batch progress with an ETA, a Cancel button that actually stops server-side AI
spend, debounced search, virtualized sticky-header tables for both preview and results, CSV +
JSON export (with formula-injection protection), skipped-rows drill-down with reasons,
retry-on-error UI, a top-level error boundary, focus management between wizard steps, dark
mode, rate limiting with trust-proxy configuration, Helmet/CORS/compression (with an SSE
carve-out), structured logging, prompt caching, Docker images for both services (built and run,
not just written), and the test suites described above.

**Deliberately deferred** (noted here rather than silently left out): resizable columns,
column-level sort on the results table, import history/persistence (the app is intentionally
stateless per the brief's "database optional" note), and resumable/paused uploads. None of
these affect extraction correctness, which is where this assignment's effort is weighted.

## Tradeoffs & future improvements

- **Upload buffering.** `multer`'s memory storage buffers the incoming file before the CSV
  parser streams it row-by-row. For the "thousands of rows" scale this assignment targets,
  that's a non-issue; for arbitrarily large files, swapping in a streaming multipart parser
  (e.g. `busboy`) piped directly into `csv-parse` would remove the buffering step entirely.
- **SSE over WebSockets.** Progress only flows server → client, so a one-directional stream is
  simpler and sufficient; WebSockets would add complexity with no functional benefit here.
- **No persistent import history.** The brief marks a database as optional and the app as
  potentially stateless; adding one (e.g. Postgres + Prisma) would be the natural next step for
  a "view past imports" feature.
- **Dedupe key is email-or-phone only.** Good enough for CRM lead data; a fuzzier
  name+company match could catch more duplicates at the cost of false positives.
- **Client-side CSV parsing runs on the main thread, not a Web Worker.** PapaParse's `worker:
  true` mode can't serialize a `transformHeader` function across the worker boundary (functions
  aren't structured-cloneable), so using it would require moving header normalization into a
  post-parse remap step. Evaluated and deliberately skipped for now: at this app's target scale
  (thousands of rows, capped at `MAX_CSV_FILE_SIZE_MB`), main-thread parsing is fast enough that
  the added complexity and edge-case risk (duplicate/blank header remapping) wasn't worth it —
  worth revisiting if the row cap is raised significantly.
- **Rate limiting is in-memory, per-instance.** Fine for a single container; horizontally
  scaling the backend behind a load balancer would need a shared store (e.g. Redis) for the
  rate limiter to see all instances' traffic instead of counting each instance separately.
