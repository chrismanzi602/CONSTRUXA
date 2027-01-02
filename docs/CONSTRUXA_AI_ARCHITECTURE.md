# CONSTRUXA Central AI Agent — Architecture & Handover

## 1. Overview
The CONSTRUXA AI Agent is a single central orchestrator mounted under `/api/v1/ai/*`. It shares the main backend authentication, multi-company isolation, project scoping, and role-based permission union (`req.auth`). It never connects directly to PostgreSQL, never executes raw SQL, and never fabricates records or AI responses.

## 2. Module Layout (`/server/modules/ai/`)
- `ai.types.ts` — Canonical types extending `AiMessage` (`src/types/construxa.ts`) for backward compatibility with `ConstruxaAiPanel.tsx`.
- `ai.policy.ts` — Deterministic authorization, action risk classification, separation-of-duties checks, prompt-injection screening, secret redaction, and Zod output validation (`validateAndSanitizeModelAnswer`).
- `ai.provider.ts` — Replaceable `AiProvider` interface implemented by `GeminiAiProvider` (`@google/genai` Interactions API, `model: process.env.GEMINI_MODEL || 'gemini-helium'`, `store: false`). Includes request timeout (`AI_TIMEOUT_MS`, default 30s), bounded retry (1), error classification (`PROVIDER_UNAVAILABLE`, `INVALID_CREDENTIALS`, `RATE_LIMITED`, `MALFORMED_RESPONSE`), and `getHealth()`.
- `ai.intelligence.ts` — 12 specialized construction intelligence modules (`project`, `financial`, `cost`, `procurement`, `inventory`, `workforce`, `site_operations`, `quantity_surveying`, `risk_governance`, `document`, `executive`, `professional_engineer`), permission-aware routing, and deterministic pre-analysis over fetched repository payloads.
- `ai.tools.ts` — Typed tool registry (14 read-only tools calling repository interfaces via `getRepositories()` + 4 approval-gated mutating descriptors that refuse auto-execution).
- `ai.context.ts` — Authorized context builder operating exclusively from `req.auth` (never trusts frontend-supplied roles, company IDs, or project IDs).
- `ai.document.ts` — Document intelligence pipeline with MIME allowlist, size limits (10 MB metadata / 100 KB inline text), path-traversal rejection, prompt-injection detection, and secret redaction.
- `ai.memory.ts` — Per-`(companyId, userId)` conversation memory with bounded recent-turn summarization and transparent non-persistent fallback when PostgreSQL is disconnected.
- `ai.orchestrator.ts` — Central lifecycle coordinator, approval revalidation/idempotency handler, role-proposal anti-escalation guard, and capability discovery.
- `ai.routes.ts` — Express router mounted at `/api/v1/ai`.

## 3. API Endpoints (`/api/v1/ai/*`)
All endpoints require a valid Bearer JWT (`authenticate`) and `ai.use` permission (plus `settings.roles` for `/propose-role`).

| Method | Path | Purpose | DB Required? |
|---|---|---|---|
| `GET` | `/api/v1/ai/status` | Provider health, DB status, authorized modules/tools, supported MIME types | No |
| `GET` | `/api/v1/ai/tools` | Lists tools authorized for the caller's role union | No |
| `GET` | `/api/v1/ai/messages` | Persistent conversation history scoped to `(companyId, userId)` | Yes (`503 DATABASE_NOT_CONNECTED` if offline) |
| `POST` | `/api/v1/ai/query` | Runs central agent orchestrator; persists when DB is connected, runs non-persistently with downgraded claims when offline | Optional |
| `POST` | `/api/v1/ai/documents/analyze` | Validates and extracts structured facts from untrusted document text | No |
| `POST` | `/api/v1/ai/actions/:id/approve` | Human approval gate with policy revalidation and duplicate-approval `409 CONFLICT` idempotency | Yes (`503 DATABASE_NOT_CONNECTED` if offline) |
| `POST` | `/api/v1/ai/propose-role` | Least-privilege role suggestion bounded strictly to caller permissions/modules | No |

## 4. Security & Governance Guarantees
- **Secrets strictly server-side**: `GEMINI_API_KEY` is never exposed to the browser, API responses, or logs.
- **Zero fake data / zero fake AI**: Unconfigured provider fails with `503 SERVICE_UNAVAILABLE`. Disconnected DB reports `databaseStatus: 'disconnected'` and `DATABASE_NOT_CONNECTED` from tools/history, and downgrades any model `verified` claim to `user_provided`.
- **Untrusted input isolation**: User queries, role descriptions, and document text are wrapped in `<untrusted_*>` delimiters, screened for prompt-injection patterns, and redacted for common secret patterns.
- **Human-in-the-loop actions**: Mutating tools cannot auto-execute. Proposed actions are checked deterministically against `evaluateActionPolicy`; unauthorized proposals are suppressed with a warning; approvals are revalidated and idempotent.
- **Professional disclaimer**: `quantity_surveying` and `professional_engineer` modules and engineering/contract document analyses set `requiresProfessionalVerification: true`.

## 5. Database Integration Readiness
To connect PostgreSQL without changing agent logic:
1. Implement the existing repository interfaces in `server/repositories/contracts.ts` (including `ai.listMessages`, `ai.createMessage`, `ai.updateProposedActionStatus`, and domain repositories consumed by `ai.tools.ts`).
2. Register the adapter via `registerDatabaseAdapter(...)`.
3. Once connected, `ai.tools.ts`, `ai.memory.ts`, `/api/v1/ai/messages`, `/api/v1/ai/actions/:id/approve`, and audit logging activate automatically.

## 6. Current Environment Status & Known Limits
- **PostgreSQL is not yet connected** (`DATABASE_URL` unset; legacy `server/src/*` files pulled from GitHub are excluded from `tsconfig.server.json` and not wired to `/api/v1`).
- **Document binary upload/OCR** is not yet wired to object storage; `/api/v1/ai/documents/analyze` validates file metadata and extracts structured intelligence from supplied `textContent`.
- **No direct write execution** runs when an AI proposed action is approved — approval marks the record `approved_queued` for explicit backend workflow execution.
