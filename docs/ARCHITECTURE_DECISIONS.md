# Architecture decisions

Lightweight ADRs. Each records context, decision and consequences.

## ADR-001 — Standalone app; `mi_` table prefix; shareable Supabase project

**Context.** No existing market-intelligence codebase existed. The FirstLight-AI repo is the marketing site/pricing tool (Next.js 16, Tailwind 4); First Light Outreach is a Vite/React app on Supabase with `flo_` tables. The brief forbids modifying Outreach without authorisation.
**Decision.** New Next.js 16 + TypeScript app. All tables prefixed `mi_` so it can live in the same Supabase project as Outreach (enabling a future direct integration) or a separate one. Brand tokens (ink `#18140D`, gold `#D4AF37`, amber `#BA7517`, cream `#FBFAF7`, Inter, the diamond-cross mark) were taken from the FirstLight-AI repo.
**Consequences.** No coupling to Outreach code; integration via documented JSON/CSV and an authenticated feedback endpoint.

## ADR-002 — Durable job queue in Postgres with a resumable step machine

**Context.** Research takes minutes; serverless functions have time limits; the brief requires queueing, progress, retries, deduplication, idempotency, logs and cost tracking, and forbids simulated execution.
**Decision.** `mi_research_jobs` is the queue. Workers claim with `FOR UPDATE SKIP LOCKED` leases (`mi_claim_jobs`), run named steps, persist state after each step (and within long steps via cursors), and yield at a deadline. Triggers: inline `after()` on job creation (claims that job first), `/api/worker/tick` (cron), or `npm run worker`. Idempotency keys are unique per org; schedules use `schedule:<id>:<period>`. Failures retry with exponential backoff; configuration/refusal errors fail fast; budget limits pause.
**Consequences.** No extra infrastructure (no Redis/queue service). Throughput is modest but ample for a single-founder tool.

## ADR-003 — Agents as schema-validated workflow steps, with code-enforced integrity

**Context.** The brief asks for specialist agents with structured outputs, citations and no fabrication, while avoiding expensive autonomous processes.
**Decision.** Each agent is a prompt + zod schema invoked by the pipeline. The model has no tools. Integrity is enforced in code: verbatim quote verification, evidence-ID filtering, evidence-required criteria nulled when uncited, supply-classification guard rails, specificity checks, red team may only lower scores.
**Consequences.** Predictable cost and behaviour; prompt-injection blast radius limited to the content of fixed fields.

## ADR-004 — Dynamic rendering (Cache Components disabled)

**Context.** The scaffold enabled Next 16 Cache Components/Partial Prefetching. Every page is per-user, RLS-filtered data.
**Decision.** `cacheComponents: false`. Pages render dynamically per request.
**Consequences.** Simpler correctness (no risk of caching one user's data); negligible performance impact at this scale.

## ADR-005 — Scores over known criteria, with coverage and range

**Context.** "Missing evidence must remain unknown rather than receiving an invented score."
**Decision.** Criteria are 0–10 or `null`. The total is the weighted mean of known criteria ×10, always displayed with coverage (% of weight known) and range (unknowns at 0 / at 10). Classification requires a minimum coverage (default 60%). AI and user scores are stored separately; totals and all changes are audited by triggers. Evidence confidence is a separate 0–100 score.
**Consequences.** Partially-evidenced opportunities cannot masquerade as strong ones; users see exactly what is unknown.

## ADR-006 — AI providers

**Decision.** Anthropic via the official `@anthropic-ai/sdk` (structured outputs via `output_config.format`, explicit `effort`, server-side refusal fallbacks on Opus/Sonnet 5.5; `create()` rather than `parse()` so refusal/truncation are detected before parsing). OpenAI (Chat Completions JSON-schema) and Gemini (`responseJsonSchema`) via REST with zod validation. Two model tiers: extraction (cheap) and synthesis (capable). A deterministic offline test provider exists for automated tests only and is refused in production.
**Consequences.** Provider-neutral pipeline; per-call token/cost accounting with a configurable price list (unknown models costed conservatively).

## ADR-007 — Cost controls before every call

**Decision.** Pre-flight estimate per job (approval above a threshold or above budget); per-call check against job budget, daily and monthly org limits using recorded spend; actual tokens and £ recorded per call (`mi_api_usage`, `mi_agent_runs`); search caching and content-hash evidence reuse.

## ADR-008 — Source access policy

**Decision.** Licensed search APIs and documented public APIs only. The fetcher honours robots.txt, never bypasses 401/403/429 or bot challenges, blocks private/internal network targets (post-DNS and on redirects), and caps size/time. Google Trends is not automated (no official API).

## ADR-009 — Reports compiled from records; PDF via print view

**Decision.** Reports are structured JSON compiled from stored records (citations numbered from evidence), rendered to Markdown, sanitised HTML and CSV. PDF uses a print-optimised route rather than a server-side PDF engine.
**Consequences.** Every report statement traces to records; no heavy PDF dependencies.

## ADR-010 — Server actions return results, not exceptions

**Context.** Next.js hides thrown server-action error messages in production.
**Decision.** Actions return `ActionResult` (`{ ok, data } | { ok: false, error, code }`), enabling precise UI messages (e.g. the gate-override prompt).
