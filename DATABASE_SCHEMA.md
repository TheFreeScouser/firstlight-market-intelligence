# Database schema

PostgreSQL (Supabase). Migrations: `supabase/migrations/`. Generated types: `src/lib/supabase/database.types.ts` (`npm run db:types`).
All tables are prefixed `mi_` and (except global helpers) carry `org_id` for tenancy. RLS is enabled on every table.

## Entity overview

```
organisations ─┬─ memberships ── auth.users ── profiles
               ├─ settings (1:1)          scoring_criteria
               ├─ industries ── market_segments
               ├─ markets ─┬─ research_jobs ─┬─ job_logs / agent_runs / api_usage
               │           │                 └─ job_sources ── research_sources ── evidence
               │           ├─ demand_signals ── demand_signal_evidence ── evidence
               │           ├─ market_competitors ── competitors
               │           ├─ competitor_assessments · pestle_assessments · five_forces_assessments
               │           └─ opportunities ─┬─ opportunity_evidence / opportunity_signals
               │                             ├─ opportunity_scores → score_history (audit)
               │                             ├─ critical_reviews · opportunity_events
               │                             ├─ customer_interviews · validation_experiments
               │                             ├─ commercial_proposals · paid_pilots
               │                             ├─ product_blueprints (versioned) · financial_scenarios
               │                             └─ icp_exports · outreach_feedback
               ├─ watchlists ── alerts          schedules ── research_jobs
               ├─ research_reports              integration_tokens
               └─ search_cache                  rate_limits (global)
```

## Tables

| Table | Purpose | Key columns / notes |
|---|---|---|
| `mi_organisations` | Tenants | `is_demo` separates demo data |
| `mi_memberships` | User ↔ org with role | `role`: owner · admin · analyst · viewer |
| `mi_profiles` | Display name, active org | created by trigger on `auth.users` insert |
| `mi_settings` | Per-org JSON sections | ai, search, budgets, scoring, validation_gates, commercial, email, privacy (validated with zod) |
| `mi_scoring_criteria` | Weighted criteria | defaults seeded per org (20/20/20/15/10/10/5) |
| `mi_industries`, `mi_market_segments` | Taxonomy | |
| `mi_markets` | Research subjects | geography (default UK), business model, segment, problem focus, `last_researched_at` |
| `mi_schedules` | Scheduled intelligence | cadence, task, config, `paused`, `next_run_at` |
| `mi_research_jobs` | Durable queue | kind, mode, depth, objective, filters, status, `state` (step machine), progress, budget/estimate/actual £, attempts, lease (`locked_by/locked_until`), `cancel_requested`, unique `(org_id, idempotency_key)` |
| `mi_job_logs` | Execution logs | redacted |
| `mi_agent_runs` | Agent executions | agent, model, status, attempt, tokens, £, duration, validated output |
| `mi_api_usage` | Cost ledger | provider, model, kind (llm/search/fetch/data_api/email), tokens, £, cached |
| `mi_research_sources` | Retrieved sources | url + hash (unique per org), type, adapter, dates, fetch status, content text/hash, reliability, `injection_suspected` |
| `mi_job_sources` | Job ↔ source | query, rank |
| `mi_evidence` | Evidence records | claim, verbatim `extract`, `quote_verified`, `evidence_type` (6 epistemic types), category, confidence, dates; check: facts/claims require a source |
| `mi_demand_signals` (+ `_evidence`) | Demand intelligence | title, driver, basis, dates, source URL, extract, impact, confidence |
| `mi_competitors`, `mi_market_competitors` | Supplier register | offering, pricing (only if public), coverage, strengths/weaknesses, delivery evidence, `last_verified_at`; per-market relevance + evidence IDs |
| `mi_competitor_assessments` | Supply-gap assessment per job | six sub-scores (nullable), classification, rationale, caveats, evidence IDs |
| `mi_pestle_assessments`, `mi_five_forces_assessments` | Strategic analysis | basis + evidence IDs; nullable magnitude/intensity |
| `mi_opportunities` | Opportunities | full profile, pricing and effort estimates, assumptions, risks, competing explanations, ease/money (matrix), `ai_score`, `user_score`, `score_coverage`, `evidence_confidence`, `classification`, `validation_stage`, `red_team_verdict` |
| `mi_opportunity_evidence`, `mi_opportunity_signals` | Links | evidence role (demand/supply/…/contradicts) |
| `mi_opportunity_scores` | Criterion scores | `ai_score`, `user_score` (0–10 or null), rationale, evidence IDs |
| `mi_score_history` | **Audit trail** (append-only) | written by triggers on score/total/confidence changes; source ai/user/recalculation |
| `mi_critical_reviews` | Red-team reviews | verdict, challenges, alternative explanations, weak evidence, disconfirming tests |
| `mi_opportunity_events` | Timeline | stage changes (trigger) and notes |
| `mi_customer_interviews` | Discovery interviews | contact fields (personal data), consent, problem/spend/budget/authority/WTP, source manual/outreach |
| `mi_validation_experiments` | Build–measure–learn | hypothesis, metric, status, learning |
| `mi_commercial_proposals` | Proposals | status, LOI, deposit, rejection reason |
| `mi_paid_pilots` | Pilots | fee, delivery hours/cost, status, outcome |
| `mi_product_blueprints` | Product Studio | `lineage_id` + `version` (unique), components JSON, economics inputs, productisation review |
| `mi_financial_scenarios` | Saved models | inputs JSON |
| `mi_watchlists`, `mi_alerts` | Monitoring | alerts unique on `(org_id, dedupe_key)`; `read_at`, `emailed_at` |
| `mi_research_reports` | Reports | type, structured `content`, `content_md`, research date |
| `mi_search_cache` | Search result cache | per org/provider/query hash with expiry |
| `mi_integration_tokens` | Outreach tokens | SHA-256 hash only |
| `mi_icp_exports`, `mi_outreach_feedback` | Integration records | feedback unique on `(org_id, external_id)` |
| `mi_rate_limits` | Fixed-window limiter | service role only |

## Functions and triggers

| Function | Purpose | Callable by |
|---|---|---|
| `mi_is_member / mi_can_write / mi_is_admin(org)` | RLS helpers (security definer) | RLS |
| `mi_bootstrap_organisation` (trigger) | default settings + criteria | — |
| `mi_handle_new_user` (trigger on `auth.users`) | profile + membership from invite metadata | — |
| `mi_audit_criterion_score`, `mi_audit_opportunity` (triggers) | audit trail + stage events | — |
| `mi_claim_jobs(worker, limit, lease, job?)` | SKIP LOCKED claim incl. expired leases | service role |
| `mi_heartbeat_job`, `mi_add_job_cost` | lease extension, atomic cost | service role |
| `mi_org_spend(org, since)` | spend for budget checks | service role, members |
| `mi_rate_limit(bucket, limit, window)` | rate limiter | service role |
| `mi_find_user_by_email` | invite helper | service role |
| `mi_org_members(org)` | member list with emails | admins |
| `mi_touch_updated_at` (trigger) | timestamps | — |

## Row Level Security

- **Read:** members of the row's organisation.
- **Write (research/validation data):** owner, admin, analyst. Viewers are read-only.
- **Admin only:** settings, scoring criteria, memberships, integration tokens (read).
- **Server only (service role after app-level authorisation):** research jobs, logs, agent runs, usage, assessments, reviews, history, alerts creation, search cache, rate limits.
- Anonymous role: no access to any `mi_` table.

## Indexes

Claim index on `(status, run_after)`; org/time indexes on jobs, usage, alerts, signals, reports; market indexes on evidence, assessments, PESTLE/forces; `(org_id, url_hash)` and `(org_id, content_hash)` for source dedupe; opportunity ranking index on effective score.
