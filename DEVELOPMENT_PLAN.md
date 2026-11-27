# Development plan

Status key: ✅ done and tested · 🟡 implemented, needs live verification · ⏭️ planned

## Phase 0 — Discovery and architecture ✅
- Inspected FirstLight-AI (brand, Next 16/Tailwind 4 conventions) and First Light Outreach (Supabase, `flo_` schema) — see ADR-001.
- Architecture, schema and decisions recorded (`docs/ARCHITECTURE_DECISIONS.md`, `DATABASE_SCHEMA.md`).

## Phase 1 — Foundations ✅
- Next.js 16 + TypeScript + Tailwind 4 + shadcn-style components (Radix) + Recharts.
- Supabase schema (5 migrations), RLS, triggers, RPCs; local stack via Supabase CLI.
- Invite-only auth (password, magic link, invite/recovery confirmation for token-hash and implicit links), roles, org switching.

## Phase 2 — Domain logic ✅
- Weighted scoring with coverage/range and configurable thresholds; evidence confidence; quote verification; freshness.
- Financial model (monthly simulation, scenarios, current vs target); product economics; validation gates and stage rules; matrix; cost estimation and budget checks; security utilities.

## Phase 3 — Research engine ✅ / 🟡
- ✅ Provider layer (Anthropic SDK, OpenAI, Gemini; offline test provider), schemas, prompts.
- ✅ Durable queue, step pipeline (13 steps, 9 agents), retries, leases, cancellation, approval, budget pause, idempotency, caching, logs, cost ledger, alerts.
- 🟡 Official adapters (GOV.UK, Contracts Finder, Find a Tender, Companies House) and search providers (Tavily, Brave, Serper): written to documented APIs, unit-tested with mocks; **verify against live services** after deployment.
- 🟡 Real-model runs: verify prompt quality and cost estimates on a first Quick Scan with real keys; tune `maxTokens`/effort if outputs truncate.

## Phase 4 — Interface ✅
All 12 sections, opportunity intelligence report, job monitor, market detail, blueprint editor, validation workspace, reports (PDF/MD/CSV/JSON), settings.

## Phase 5 — Integration, scheduling, alerts ✅
- Schedules (idempotent per period), worker tick endpoint, long-running worker, email digests (Resend).
- Outreach ICP export (JSON/CSV) and token-authenticated feedback endpoint.

## Phase 6 — Quality ✅
- 77 unit, 13 integration (real DB/Auth), 6 E2E (Playwright) tests; typecheck, lint and production build clean.

## Next steps (recommended order)
1. Create a GitHub repository and push; deploy Supabase + Vercel (README → Deployment).
2. Add `ANTHROPIC_API_KEY` and one search key; run a Quick Scan; review evidence quality, adapter output and actual vs estimated cost (Settings → Budgets & usage).
3. Configure schedules (daily demand/regulatory monitor on 1–2 key markets; weekly recalculation and briefing) within budget limits.
4. Connect Outreach: create an integration token and add the ICP import/feedback POST to Outreach (requires authorisation to modify Outreach).
5. ⏭️ Candidates: ONS dataset adapter (beta API), job-advert adapters (Adzuna/Reed APIs), server-side PDF generation, Supabase Realtime for job progress, evidence contradiction detection across jobs, multi-factor auth enforcement.
