# FirstLight Market Intelligence

Private, invite-only market research, opportunity discovery and commercial validation platform for FirstLight AI.

> **Find strong demand. Identify insufficient supply. Validate willingness to pay. Productise the solution. Maximise profit per hour.**

It runs evidence-backed AI research into UK markets, discovers specific demand–supply arbitrage opportunities (a customer segment with an expensive problem — never just an industry), scores them with a configurable weighted index, red-teams them, and carries the survivors through customer validation, productisation and financial modelling.

---

## Contents

- [What it does](#what-it-does)
- [Research integrity](#research-integrity)
- [Quick start (local)](#quick-start-local)
- [Activating real research (API keys)](#activating-real-research-api-keys)
- [Deployment (Vercel + Supabase)](#deployment-vercel--supabase)
- [Running research jobs (worker & schedules)](#running-research-jobs-worker--schedules)
- [Testing](#testing)
- [Security & privacy](#security--privacy)
- [Backup and recovery](#backup-and-recovery)
- [FirstLight Outreach integration](#firstlight-outreach-integration)
- [Known limitations](#known-limitations)
- [Project documents](#project-documents)

## What it does

| # | Section | Highlights |
|---|---|---|
| 1 | **Command Centre** | KPIs, top 10 opportunities, market attractiveness heatmap, demand-vs-supply scatter, validation funnel, regulatory dates, alerts, explainable next actions (each links to its evidence). |
| 2 | **Market Explorer** | Start research by industry, sub-industry, business model, region, segment or operational problem. Modes: FirstLight AI / General business / Custom. Depths: Quick Scan / Standard / Deep, with cost estimates and approval gating. |
| 3 | **Demand Intelligence** | Signals with driver, basis (verified fact / reported claim / inference), confidence, dates, source, verbatim extract, freshness, linked opportunities. |
| 4 | **Competitor Intelligence** | Evidence-backed supplier register and per-market supply-gap assessments (oversupplied → insufficiently researched) with caveats. |
| 5 | **Opportunity Discovery** | Searchable/sortable opportunities; full intelligence report per opportunity with evidence per score, red-team review, competing explanations, audit trail. |
| 6 | **Opportunity Matrix** | Interactive Easy vs Money matrix (Recharts) with filters for industry, region, capital, founder hours, revenue, confidence, score, stage; colour by industry/stage; configurable bubble size. |
| 7 | **Product Studio** | Version-controlled blueprints, standard/custom components, live unit economics (reusability, margins, £ per founder hour, break-even), AI productisation review. |
| 8 | **Customer Validation** | Pipeline board (Discovered → Scaling), interviews, build–measure–learn experiments, proposals/LOIs/deposits, paid pilots, configurable gates, Customer Development interview guide. |
| 9 | **Financial Modelling** | Month-by-month model with conservative/expected/optimistic scenarios; current (£3.5k + £200) vs target (£6.5k + £650) comparison; in-year recurring revenue reported separately from year-end ARR. |
| 10 | **Watchlists & Alerts** | Watchlists, alert feed, optional email digests, scheduled intelligence (daily/weekly/monthly) with run-now/pause/cancel. |
| 11 | **Research Reports** | Eight report types with executive summary, findings, citations, implications, risks, actions and research date. Export PDF (print view), Markdown, CSV, JSON. |
| 12 | **Settings** | AI and search providers, models, price list, budgets and usage, scoring weights and thresholds, validation gates, commercial hypotheses, team invites, integration tokens, privacy, demo data. |

### Research agents

Logically separate agents run as a structured, schema-validated workflow (not independent processes): **Market Scout → Evidence Extractor → Demand Analyst → Regulatory Intelligence → Competition Analyst → (PESTLE & Five Forces) → Opportunity Analyst → Commercial Analyst → Critical Review (red team) → Scoring → Executive Analyst**, plus the **Productisation Agent** in Product Studio. Lower-cost models handle extraction; more capable models handle synthesis.

## Research integrity

These rules are enforced in code, not just in prompts:

- **Verbatim quote verification.** Every extracted evidence item must quote its source exactly; the quote is checked against the retrieved text and rejected if absent.
- **No phantom citations.** Evidence IDs cited by agents are filtered against the IDs actually supplied; signals and suppliers without valid evidence are dropped.
- **Epistemic labels.** Every claim is a *verified fact*, *reported claim*, *AI inference*, *financial estimate*, *unverified assumption* or *customer-validated*. "Verified fact" requires an authoritative source.
- **Unknown stays unknown.** Evidence-dependent criteria (demand, competitor gap, willingness to pay, growth) are `null` without cited evidence. Totals are computed over known criteria and always shown with coverage and range; below the coverage threshold the classification is *Insufficient evidence*.
- **Low competition ≠ opportunity.** The supply classification is downgraded automatically when evidence is thin; "no competitor found" is never reported as "no competitors exist".
- **Red team can only lower scores.** Attempts to raise scores are ignored.
- **Validation is separate from score.** A high score never marks an opportunity validated; gates need customer evidence (or a recorded override).
- **Separate evidence confidence score** (0–100) from type, reliability, freshness, volume and source diversity.
- **Specificity check.** Industry-only "opportunities" are rejected.
- **Honest jobs.** Jobs fail or pause with a clear reason (no sources, budget reached); nothing is simulated.

## Quick start (local)

Requirements: Node 20.9+, Docker, and the Supabase CLI (installed as a dev dependency).

```bash
npm install
```

```bash
npx supabase start
```

Copy `.env.example` to `.env.local` and fill the Supabase values printed by `supabase start` (`API_URL`, `PUBLISHABLE_KEY`, `SECRET_KEY`). Then create the first owner account:

```bash
npm run admin:create -- --email you@example.com --password 'a-long-password'
```

```bash
npm run dev
```

Open http://localhost:3000 and sign in. To explore the interface without spending on AI, go to **Settings → Privacy & alerts → Create demo workspace** (a separate, clearly labelled demo organisation), or:

```bash
npm run seed:demo -- --email you@example.com
```

## Activating real research (API keys)

All keys are **server-side environment variables** only. Without them the app runs but research jobs fail with an explicit "not configured" message.

| Purpose | Variable | Notes |
|---|---|---|
| AI (at least one) | `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GEMINI_API_KEY` | Choose provider and models in Settings → AI & research, then click **Test connection**. Anthropic defaults: `claude-haiku-5-5` / `claude-opus-5-5`. Gemini defaults: `gemini-2.5-flash` for both (free-tier friendly; on the free tier set price overrides to 0 and note Google may use free-tier prompts to improve its products). |
| Web search (recommended) | `TAVILY_API_KEY` / `BRAVE_SEARCH_API_KEY` / `SERPER_API_KEY` | Without one, research uses official UK sources only. |
| Companies House | `COMPANIES_HOUSE_API_KEY` | Free key; enables registry counts by SIC code. |
| Email alerts | `RESEND_API_KEY`, `ALERT_EMAIL_FROM` | Optional. |
| Worker auth | `CRON_SECRET` | Required for `/api/worker/tick`. |

No-key official sources: GOV.UK Search API, Contracts Finder, Find a Tender (OCDS).

## Deployment (Vercel + Supabase)

No local software is needed; everything is done in the browser.

1. **Supabase:** create a new project (region London). In **SQL Editor**, paste and run `supabase/setup/01-database.sql`.
2. **Auth settings:** Authentication → Sign In / Providers → Email: turn **off** "Allow new users to sign up". Authentication → URL Configuration: Site URL = your app URL; add `<APP_URL>/auth/confirm` and `<APP_URL>/auth/callback` to Redirect URLs. Optionally paste `supabase/templates/invite.html` and `recovery.html` into the Invite and Reset Password email templates (the app also handles the defaults).
3. **Owner account:** Authentication → Users → Add user → Create new user (tick *Auto Confirm User*). Then run `supabase/setup/02-make-me-owner.sql` in the SQL Editor with your email filled in.
4. **Vercel:** import the GitHub repo and add the environment variables from `.env.example` (Supabase URL, publishable key and secret key from Project Settings → API Keys; `APP_URL`; a random 32+ character `CRON_SECRET`; AI and search keys). Never set `MI_ENABLE_TEST_PROVIDERS` in deployed environments.
5. **Background worker:** `vercel.json` runs `/api/worker/tick` once a day (allowed on every Vercel plan). For hourly runs (within GitHub's free private-repo minutes), add repository secrets `APP_URL` and `CRON_SECRET` on GitHub (Settings → Secrets and variables → Actions); `.github/workflows/worker-tick.yml` then calls the worker. Jobs you start in the app begin immediately regardless.

CLI alternative: `npx supabase link --project-ref <ref>`, `npx supabase db push`, `npm run admin:create`. After adding a migration, run `npm run db:setup-sql` to regenerate the combined setup file.

## Running research jobs (worker & schedules)

Jobs live in a durable Postgres queue (`mi_research_jobs`) and run as a resumable step machine:

- **Immediately:** starting a job triggers processing in the background of the same request (`next/server` `after()`), claiming that job first.
- **Time slices:** each worker run processes until its time budget, saves state and yields; the next tick resumes at the same step. Crashed workers' leases expire and are reclaimed.
- **Scheduled:** `/api/worker/tick` enqueues due schedules (idempotent per period), processes jobs and sends email digests.
- **Long-running process:** `npm run worker` loops indefinitely (best for Deep Research on a VM/container); `npm run worker -- --once` for system cron.
- **Controls:** approve, cancel (immediate if queued; at the next step boundary if running), retry, resume after budget pause, pause schedules.

## Testing

```bash
npm run typecheck && npm run lint && npm test
```

```bash
npm run test:integration   # needs `npx supabase start`
```

```bash
npm run test:e2e           # Playwright; starts `next dev` with offline test providers
```

- **Unit (77):** scoring, evidence verification and confidence, financial model, product economics, validation gates, cost controls, prompt-injection and SSRF defences, robots.txt, HTML extraction, adapters (mocked), provider request contracts (Anthropic/OpenAI/Gemini), report rendering/CSV safety.
- **Integration (13, real Postgres + Auth):** full pipeline run with evidence verification, caching, approval/budget pause, no-source failure, idempotency/cancel; RLS tenant isolation and role checks; scheduler idempotency; Outreach feedback endpoint.
- **E2E (6, Playwright):** invite-only auth, all 12 sections, the complete research → evidence → scoring → matrix → validation → blueprint → financial → report export workflow, tablet navigation.

Automated tests use a deterministic **offline test provider** (`MI_ENABLE_TEST_PROVIDERS=true`), which is refused when `NODE_ENV=production` and labels all output `[TEST]`.

## Security & privacy

- Invite-only Supabase Auth (public sign-up disabled); sessions refreshed in `src/proxy.ts`; every page/action re-checks the session and role server-side.
- Row Level Security on every `mi_` table (owner/admin/analyst/viewer). Pipeline-owned tables are written only by the server after an explicit authorisation check; privileged RPCs are revoked from client roles.
- API keys only in server env vars; logs pass through secret redaction.
- Input validation with zod on every server action and API route; rate limiting on expensive actions and the integration endpoint.
- **Prompt-injection defences:** retrieved content is delimited and sanitised; agents are told it is data only; suspicious sources are flagged and down-weighted; agents have no tools and can only return schema-validated JSON written to fixed columns; cited IDs and URLs are validated.
- **Fetching:** robots.txt honoured; access controls, CAPTCHAs and logins never bypassed; SSRF protection (private IPs blocked after DNS resolution and on every redirect); size/time limits.
- **UK GDPR / PECR:** contact details live only in validation records, are excluded from reports and never sent to AI providers (guarded by a privacy setting, off by default). Record consent before storing contact details.
- Security headers (no framing, nosniff, HSTS, noindex).

## Backup and recovery

- Enable **Point-in-Time Recovery** or daily backups in the Supabase dashboard (Pro plan and above).
- Logical backup at any time: `npx supabase db dump --linked -f backup.sql` (schema) and `npx supabase db dump --linked --data-only -f data.sql`.
- Restore into a new project with `psql` and re-apply migrations. Research history is append-only (scores, assessments, reviews are versioned by job), so restores keep full provenance.

## FirstLight Outreach integration

The existing Outreach app is **not modified**. This app exposes:

- **ICP export:** `GET /api/integrations/outreach/icp/<opportunityId>?format=json|csv` (signed-in users). Schema `firstlight.icp.v1`, including a `flo_prospects` field mapping (industry, company_size, region, job title keywords). Decision-maker roles are marked `customer_interviews` or `suggested_unverified`.
- **Feedback:** `POST /api/integrations/outreach/feedback` with `Authorization: Bearer <token>` (create tokens in Settings → Integrations). Outcomes become interviews and customer-validated evidence, idempotent on `external_id`, then the opportunity is re-scored. Both apps can share one Supabase project (`mi_` vs `flo_` prefixes).

## Known limitations

- Official adapters (GOV.UK, Contracts Finder, Find a Tender, Companies House) and web-search providers were implemented against their documented APIs and tested with mocked responses; they have not yet been exercised against the live services from the development environment (outbound network was restricted).
- Google Trends has no official public API; the interface is reserved (Settings lists it as *not available*). Review platforms and discussions are reached only via licensed web search and robots-permitted fetches.
- PDF export uses the print-optimised report view (browser "Save as PDF").
- OpenAI and Gemini default prices are placeholders to verify; unknown models are costed conservatively until a price override is set.

## Project documents

- [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) — phases, status, next steps
- [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) — tables, relationships, RLS
- [docs/ARCHITECTURE_DECISIONS.md](docs/ARCHITECTURE_DECISIONS.md) — recorded decisions
- [CHANGELOG.md](CHANGELOG.md)
- [CLAUDE.md](CLAUDE.md) — guidance for AI coding agents working in this repo
