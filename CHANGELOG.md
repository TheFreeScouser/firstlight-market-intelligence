# Changelog

All notable changes to this project are documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.1.0] — 2026-11-27

### Added
- Next.js 16 application with persistent 12-section navigation, FirstLight brand palette, light/dark themes, responsive desktop/tablet layouts.
- Invite-only Supabase authentication (password, magic link, invite and recovery flows), roles (owner/admin/analyst/viewer), organisation switching, separate demo workspace.
- Database schema (40 `mi_` tables), RLS policies, audit triggers, job-claim/budget/rate-limit RPCs.
- Research engine: durable job queue, resumable 13-step pipeline with nine specialist agents, Anthropic/OpenAI/Gemini providers, licensed web search (Tavily/Brave/Serper) and official UK adapters (GOV.UK, Contracts Finder, Find a Tender, Companies House), robots-aware SSRF-safe fetcher.
- Evidence integrity: verbatim quote verification, epistemic labels, evidence-ID filtering, evidence confidence score, freshness indicators, "Insufficient evidence" display.
- Market Opportunity Index with configurable weights/thresholds, coverage-gated classification, AI vs user scores, audit trail; red-team reviews and competing explanations.
- Easy vs Money matrix, Command Centre dashboard (heatmap, demand-vs-supply, funnel, explainable next actions).
- Product Studio (versioned blueprints, economics, AI productisation review), Customer Validation (interviews, experiments, proposals, pilots, gates, interview guide), Financial Modelling (scenarios, current vs target).
- Watchlists, alerts, email digests, scheduled intelligence with idempotent periods.
- Eight report types with PDF (print), Markdown, CSV and JSON export.
- FirstLight Outreach ICP export and feedback endpoint.
- Cost controls: estimates, approval threshold, per-job/daily/monthly limits, per-call usage ledger, caching.
- Test suites: unit, integration (real Postgres/Auth), Playwright E2E.
