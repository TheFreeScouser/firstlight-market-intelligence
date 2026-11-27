-- FirstLight Market Intelligence — complete database setup
-- Generated from supabase/migrations (do not edit by hand). Paste into Supabase → SQL Editor → Run, once, on a NEW project.

-- ======================================================================
-- 20261127000001_core_schema.sql
-- ======================================================================
-- FirstLight Market Intelligence — core schema
-- All tables are prefixed `mi_` so this application can share a Supabase
-- project with FirstLight Outreach (which uses `flo_`) without collisions.
-- Every tenant-owned row carries `org_id`; access is enforced by RLS (see
-- 20261127000003_rls.sql). Historical research and scores are never
-- overwritten in place: superseded rows are kept and audit tables record
-- changes.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enumerations
-- ---------------------------------------------------------------------------
create type mi_member_role as enum ('owner', 'admin', 'analyst', 'viewer');
create type mi_research_mode as enum ('firstlight', 'general', 'custom');
create type mi_research_depth as enum ('quick', 'standard', 'deep');
create type mi_job_status as enum (
  'queued', 'awaiting_approval', 'running', 'succeeded', 'failed', 'cancelled', 'paused'
);
create type mi_source_type as enum (
  'official_statistics', 'government', 'regulator', 'procurement', 'company_registry',
  'company_website', 'news', 'trade_publication', 'industry_association', 'review_platform',
  'forum', 'job_advert', 'search_trend', 'other'
);
-- Brief §24: every claim is classified by epistemic status.
create type mi_evidence_type as enum (
  'verified_fact', 'reported_claim', 'ai_inference', 'financial_estimate',
  'unverified_assumption', 'customer_validated'
);
create type mi_evidence_category as enum (
  'demand', 'supply', 'regulatory', 'pricing', 'market_size', 'labour', 'technology',
  'customer_pain', 'procurement', 'macro', 'other'
);
create type mi_confidence as enum ('high', 'medium', 'low');
create type mi_demand_driver as enum (
  'increasing_demand', 'regulatory_change', 'labour_shortage', 'demographic_shift',
  'technological_disruption', 'rising_costs', 'poor_supplier_satisfaction',
  'underserved_geography', 'unfashionable_industry', 'recurring_requirement',
  'procurement_activity', 'process_inefficiency', 'other'
);
create type mi_competitor_type as enum (
  'direct', 'indirect', 'software', 'internal_workaround', 'outsourcer', 'consultancy'
);
create type mi_supply_classification as enum (
  'oversupplied', 'competitively_balanced', 'underserved', 'potentially_underserved',
  'insufficiently_researched'
);
create type mi_pestle_factor as enum (
  'political', 'economic', 'social', 'technological', 'legal', 'environmental'
);
create type mi_five_force as enum (
  'competitive_rivalry', 'threat_of_new_entrants', 'threat_of_substitutes',
  'supplier_power', 'buyer_power'
);
create type mi_validation_stage as enum (
  'discovered', 'researched', 'shortlisted', 'customer_discovery', 'commercial_proposal',
  'paid_pilot', 'validated', 'productised', 'scaling', 'rejected'
);
create type mi_alert_kind as enum (
  'new_regulation', 'new_demand_evidence', 'score_change', 'competitor_entry',
  'new_opportunity', 'stale_intelligence', 'contradiction', 'budget', 'job'
);
create type mi_alert_severity as enum ('info', 'warning', 'critical');

-- ---------------------------------------------------------------------------
-- Tenancy: organisations, members, profiles
-- ---------------------------------------------------------------------------
create table mi_organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 200),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,64}$'),
  -- Demo organisations hold clearly-labelled sample data, never real research.
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table mi_memberships (
  org_id uuid not null references mi_organisations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role mi_member_role not null default 'analyst',
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index mi_memberships_user_idx on mi_memberships(user_id);

create table mi_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  active_org_id uuid references mi_organisations(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Settings (one row per organisation; JSON sections validated in app with zod)
-- ---------------------------------------------------------------------------
create table mi_settings (
  org_id uuid primary key references mi_organisations(id) on delete cascade,
  ai jsonb not null default '{}'::jsonb,
  search jsonb not null default '{}'::jsonb,
  budgets jsonb not null default '{}'::jsonb,
  scoring jsonb not null default '{}'::jsonb,
  validation_gates jsonb not null default '{}'::jsonb,
  commercial jsonb not null default '{}'::jsonb,
  email jsonb not null default '{}'::jsonb,
  privacy jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

-- Weighted scoring criteria (brief §12). Editable per organisation.
create table mi_scoring_criteria (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]{2,48}$'),
  label text not null,
  description text not null default '',
  weight numeric(6,2) not null check (weight >= 0 and weight <= 100),
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (org_id, key)
);

-- ---------------------------------------------------------------------------
-- Taxonomy and markets
-- ---------------------------------------------------------------------------
create table mi_industries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  parent_id uuid references mi_industries(id) on delete set null,
  name text not null,
  sic_codes text[] not null default '{}',
  description text not null default '',
  created_at timestamptz not null default now(),
  unique (org_id, name)
);
create index mi_industries_parent_idx on mi_industries(parent_id);

create table mi_market_segments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  industry_id uuid references mi_industries(id) on delete set null,
  name text not null,
  description text not null default '',
  company_size_band text,
  turnover_band text,
  geography text not null default 'United Kingdom',
  created_at timestamptz not null default now()
);
create index mi_market_segments_org_idx on mi_market_segments(org_id, industry_id);

-- A market is a research subject: an industry/segment/problem in a geography.
create table mi_markets (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  name text not null check (length(name) between 2 and 300),
  industry_id uuid references mi_industries(id) on delete set null,
  segment_id uuid references mi_market_segments(id) on delete set null,
  geography text not null default 'United Kingdom',
  business_model text,
  customer_segment text,
  problem_focus text,
  description text not null default '',
  last_researched_at timestamptz,
  archived boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index mi_markets_org_idx on mi_markets(org_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Research jobs (durable queue), logs, agent runs, API usage
-- ---------------------------------------------------------------------------
create table mi_schedules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  name text not null,
  cadence text not null check (cadence in ('daily', 'weekly', 'monthly')),
  task text not null check (task in (
    'demand_monitor', 'regulatory_monitor', 'watchlist_update', 'new_opportunities',
    'competitor_refresh', 'recalculate_rankings', 'executive_briefing',
    'deep_assessment', 'pricing_review', 'staleness_check'
  )),
  config jsonb not null default '{}'::jsonb,
  paused boolean not null default true,
  last_enqueued_at timestamptz,
  next_run_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index mi_schedules_due_idx on mi_schedules(next_run_at) where not paused;

create table mi_research_jobs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  market_id uuid references mi_markets(id) on delete set null,
  schedule_id uuid references mi_schedules(id) on delete set null,
  kind text not null default 'market_research' check (kind in (
    'market_research', 'monitor', 'competitor_refresh', 'recalculate', 'briefing',
    'productisation_review', 'staleness_check'
  )),
  mode mi_research_mode not null default 'firstlight',
  depth mi_research_depth not null default 'standard',
  objective text not null check (length(objective) between 3 and 4000),
  filters jsonb not null default '{}'::jsonb,
  status mi_job_status not null default 'queued',
  -- Step machine state; each completed step stores its output reference here
  -- so a job resumes where it stopped after a crash or timeout.
  state jsonb not null default '{}'::jsonb,
  current_step text,
  progress int not null default 0 check (progress between 0 and 100),
  budget_gbp numeric(10,4) not null default 2.00 check (budget_gbp >= 0),
  estimated_cost_gbp numeric(10,4),
  actual_cost_gbp numeric(10,4) not null default 0,
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  attempts int not null default 0,
  max_attempts int not null default 3,
  run_after timestamptz not null default now(),
  locked_by text,
  locked_until timestamptz,
  cancel_requested boolean not null default false,
  idempotency_key text,
  error text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (org_id, idempotency_key)
);
create index mi_research_jobs_claim_idx on mi_research_jobs(status, run_after);
create index mi_research_jobs_org_idx on mi_research_jobs(org_id, created_at desc);

create table mi_job_logs (
  id bigint generated always as identity primary key,
  org_id uuid not null references mi_organisations(id) on delete cascade,
  job_id uuid not null references mi_research_jobs(id) on delete cascade,
  level text not null check (level in ('debug', 'info', 'warn', 'error')),
  step text,
  message text not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index mi_job_logs_job_idx on mi_job_logs(job_id, id);

create table mi_agent_runs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  job_id uuid references mi_research_jobs(id) on delete cascade,
  agent text not null,
  step text,
  provider text not null,
  model text not null,
  status text not null check (status in ('succeeded', 'failed', 'refused', 'invalid_output', 'budget_blocked')),
  attempt int not null default 1,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_gbp numeric(10,5) not null default 0,
  duration_ms int,
  error text,
  -- Validated structured output (never raw model text containing secrets).
  output jsonb,
  created_at timestamptz not null default now()
);
create index mi_agent_runs_job_idx on mi_agent_runs(job_id, created_at);

create table mi_api_usage (
  id bigint generated always as identity primary key,
  org_id uuid not null references mi_organisations(id) on delete cascade,
  job_id uuid references mi_research_jobs(id) on delete set null,
  provider text not null,
  model text,
  kind text not null check (kind in ('llm', 'search', 'fetch', 'data_api', 'email')),
  operation text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  units int not null default 1,
  cost_gbp numeric(10,5) not null default 0,
  cached boolean not null default false,
  created_at timestamptz not null default now()
);
create index mi_api_usage_org_time_idx on mi_api_usage(org_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Sources and evidence
-- ---------------------------------------------------------------------------
create table mi_research_sources (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  url text not null check (url ~* '^https?://'),
  url_hash text not null,
  domain text not null,
  title text,
  publisher text,
  source_type mi_source_type not null default 'other',
  adapter text not null,
  published_at timestamptz,
  retrieved_at timestamptz,
  fetch_status text not null default 'discovered' check (fetch_status in (
    'discovered', 'fetched', 'blocked_by_robots', 'failed', 'skipped', 'snippet_only'
  )),
  content_hash text,
  content_text text,
  snippet text,
  reliability mi_confidence not null default 'medium',
  injection_suspected boolean not null default false,
  created_at timestamptz not null default now(),
  unique (org_id, url_hash)
);
create index mi_research_sources_content_idx on mi_research_sources(org_id, content_hash);

create table mi_job_sources (
  job_id uuid not null references mi_research_jobs(id) on delete cascade,
  source_id uuid not null references mi_research_sources(id) on delete cascade,
  org_id uuid not null references mi_organisations(id) on delete cascade,
  query text,
  rank int,
  primary key (job_id, source_id)
);

create table mi_evidence (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  source_id uuid references mi_research_sources(id) on delete set null,
  job_id uuid references mi_research_jobs(id) on delete set null,
  market_id uuid references mi_markets(id) on delete set null,
  claim text not null,
  -- Verbatim extract. For source-derived evidence the pipeline verifies the
  -- extract appears in the retrieved text (quote_verified).
  extract text,
  quote_verified boolean not null default false,
  evidence_type mi_evidence_type not null,
  category mi_evidence_category not null default 'other',
  confidence mi_confidence not null default 'medium',
  published_at timestamptz,
  retrieved_at timestamptz,
  extracted_by text,
  contradicts_evidence_id uuid references mi_evidence(id) on delete set null,
  superseded_by uuid references mi_evidence(id) on delete set null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  -- Source-derived facts must carry a source.
  check (evidence_type not in ('verified_fact', 'reported_claim') or source_id is not null)
);
create index mi_evidence_market_idx on mi_evidence(market_id, category);
create index mi_evidence_job_idx on mi_evidence(job_id);

-- ---------------------------------------------------------------------------
-- Demand and supply intelligence
-- ---------------------------------------------------------------------------
create table mi_demand_signals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  market_id uuid references mi_markets(id) on delete set null,
  job_id uuid references mi_research_jobs(id) on delete set null,
  industry text,
  title text not null,
  geography text not null default 'United Kingdom',
  description text not null,
  demand_driver mi_demand_driver not null,
  publication_date date,
  event_date date,
  source_url text,
  evidence_extract text,
  estimated_commercial_impact text,
  impact_level mi_confidence,
  confidence mi_confidence not null,
  basis mi_evidence_type not null default 'reported_claim',
  research_timestamp timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index mi_demand_signals_org_idx on mi_demand_signals(org_id, research_timestamp desc);
create index mi_demand_signals_event_idx on mi_demand_signals(org_id, event_date);

create table mi_demand_signal_evidence (
  signal_id uuid not null references mi_demand_signals(id) on delete cascade,
  evidence_id uuid not null references mi_evidence(id) on delete cascade,
  org_id uuid not null references mi_organisations(id) on delete cascade,
  primary key (signal_id, evidence_id)
);

create table mi_competitors (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  name text not null,
  website text,
  domain text,
  competitor_type mi_competitor_type not null default 'direct',
  target_industries text[] not null default '{}',
  offering text,
  pricing text,
  pricing_source_url text,
  geographic_coverage text,
  review_summary text,
  review_rating numeric(3,2),
  review_count int,
  strengths text[] not null default '{}',
  weaknesses text[] not null default '{}',
  delivery_evidence text,
  case_studies jsonb not null default '[]'::jsonb,
  positioning text,
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index mi_competitors_org_domain_idx on mi_competitors(org_id, domain) where domain is not null;
create index mi_competitors_org_name_idx on mi_competitors(org_id, lower(name));

create table mi_market_competitors (
  market_id uuid not null references mi_markets(id) on delete cascade,
  competitor_id uuid not null references mi_competitors(id) on delete cascade,
  org_id uuid not null references mi_organisations(id) on delete cascade,
  relevance numeric(4,2) check (relevance between 0 and 10),
  relevance_rationale text,
  evidence_ids uuid[] not null default '{}',
  first_seen_at timestamptz not null default now(),
  last_seen_job_id uuid references mi_research_jobs(id) on delete set null,
  primary key (market_id, competitor_id)
);

-- Market-level supply-gap assessment (brief §10). Rows are appended per job.
create table mi_competitor_assessments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  market_id uuid not null references mi_markets(id) on delete cascade,
  job_id uuid references mi_research_jobs(id) on delete set null,
  suppliers_identified int not null default 0,
  -- 0..10 or null when unknown; null never means "zero".
  relevance_score numeric(4,2),
  specialisation_score numeric(4,2),
  satisfaction_score numeric(4,2),
  accessibility_score numeric(4,2),
  pricing_transparency_score numeric(4,2),
  delivery_evidence_score numeric(4,2),
  unmet_requirements text[] not null default '{}',
  classification mi_supply_classification not null,
  rationale text not null,
  caveats text[] not null default '{}',
  evidence_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create index mi_competitor_assessments_market_idx on mi_competitor_assessments(market_id, created_at desc);

create table mi_pestle_assessments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  market_id uuid not null references mi_markets(id) on delete cascade,
  job_id uuid references mi_research_jobs(id) on delete set null,
  factor mi_pestle_factor not null,
  title text not null,
  description text not null,
  impact text not null check (impact in ('positive', 'negative', 'mixed', 'unknown')),
  magnitude numeric(4,2) check (magnitude between 0 and 10),
  time_horizon text,
  basis mi_evidence_type not null,
  evidence_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create index mi_pestle_market_idx on mi_pestle_assessments(market_id, created_at desc);

create table mi_five_forces_assessments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  market_id uuid not null references mi_markets(id) on delete cascade,
  job_id uuid references mi_research_jobs(id) on delete set null,
  force mi_five_force not null,
  -- 0 = force is weak (favourable), 10 = force is strong (unfavourable); null = unknown
  intensity numeric(4,2) check (intensity between 0 and 10),
  rationale text not null,
  basis mi_evidence_type not null,
  evidence_ids uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create index mi_five_forces_market_idx on mi_five_forces_assessments(market_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Opportunities, scores, critical reviews
-- ---------------------------------------------------------------------------
create table mi_opportunities (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  market_id uuid references mi_markets(id) on delete set null,
  job_id uuid references mi_research_jobs(id) on delete set null,
  name text not null check (length(name) between 5 and 300),
  industry text,
  geography text not null default 'United Kingdom',
  target_customer text not null,
  customer_problem text not null,
  current_workaround text,
  problem_cost_estimate text,
  demand_summary text,
  supply_gap_summary text,
  proposed_solution text,
  regulatory_considerations text,
  suggested_build_price_gbp numeric(12,2),
  suggested_retainer_gbp numeric(12,2),
  pricing_rationale text,
  delivery_effort text,
  delivery_hours_estimate numeric(8,1),
  recurring_revenue_potential text,
  market_size_estimate text,
  market_size_basis text,
  required_capital_gbp numeric(12,2),
  founder_hours_estimate numeric(8,1),
  annual_profit_potential_gbp numeric(14,2),
  key_assumptions text[] not null default '{}',
  risks text[] not null default '{}',
  competing_explanations jsonb not null default '[]'::jsonb,
  recommended_validation text[] not null default '{}',
  -- Matrix axes (0..10), both estimates. null = insufficient evidence.
  ease_score numeric(4,2) check (ease_score between 0 and 10),
  money_score numeric(4,2) check (money_score between 0 and 10),
  ease_rationale text,
  money_rationale text,
  -- Weighted totals out of 100 (computed by app scoring engine and stored).
  ai_score numeric(5,2),
  user_score numeric(5,2),
  score_coverage numeric(5,2),
  evidence_confidence numeric(5,2),
  classification text,
  validation_stage mi_validation_stage not null default 'discovered',
  red_team_verdict text check (red_team_verdict in ('survives', 'weakened', 'refuted')),
  archived boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index mi_opportunities_org_idx on mi_opportunities(org_id, coalesce(user_score, ai_score) desc nulls last);
create index mi_opportunities_market_idx on mi_opportunities(market_id);

create table mi_opportunity_evidence (
  opportunity_id uuid not null references mi_opportunities(id) on delete cascade,
  evidence_id uuid not null references mi_evidence(id) on delete cascade,
  org_id uuid not null references mi_organisations(id) on delete cascade,
  role text not null default 'support' check (role in ('demand', 'supply', 'pricing', 'risk', 'regulatory', 'support', 'contradicts')),
  primary key (opportunity_id, evidence_id)
);

create table mi_opportunity_signals (
  opportunity_id uuid not null references mi_opportunities(id) on delete cascade,
  signal_id uuid not null references mi_demand_signals(id) on delete cascade,
  org_id uuid not null references mi_organisations(id) on delete cascade,
  primary key (opportunity_id, signal_id)
);

create table mi_opportunity_scores (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  opportunity_id uuid not null references mi_opportunities(id) on delete cascade,
  criterion_key text not null,
  -- 0..10, null = unknown (insufficient evidence). Never defaulted.
  ai_score numeric(4,2) check (ai_score between 0 and 10),
  user_score numeric(4,2) check (user_score between 0 and 10),
  rationale text,
  user_rationale text,
  evidence_ids uuid[] not null default '{}',
  confidence mi_confidence,
  updated_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (opportunity_id, criterion_key)
);

-- Audit trail of scoring changes (brief §12). Append-only.
create table mi_score_history (
  id bigint generated always as identity primary key,
  org_id uuid not null references mi_organisations(id) on delete cascade,
  opportunity_id uuid not null references mi_opportunities(id) on delete cascade,
  criterion_key text,
  field text not null,
  old_value numeric,
  new_value numeric,
  reason text,
  source text not null default 'user' check (source in ('ai', 'user', 'recalculation', 'outreach_feedback', 'red_team')),
  changed_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index mi_score_history_opp_idx on mi_score_history(opportunity_id, created_at desc);

create table mi_critical_reviews (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  opportunity_id uuid not null references mi_opportunities(id) on delete cascade,
  job_id uuid references mi_research_jobs(id) on delete set null,
  verdict text not null check (verdict in ('survives', 'weakened', 'refuted')),
  summary text not null,
  challenges jsonb not null default '[]'::jsonb,
  alternative_explanations jsonb not null default '[]'::jsonb,
  weak_evidence jsonb not null default '[]'::jsonb,
  disconfirming_tests text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index mi_critical_reviews_opp_idx on mi_critical_reviews(opportunity_id, created_at desc);

create table mi_opportunity_events (
  id bigint generated always as identity primary key,
  org_id uuid not null references mi_organisations(id) on delete cascade,
  opportunity_id uuid not null references mi_opportunities(id) on delete cascade,
  kind text not null,
  from_stage mi_validation_stage,
  to_stage mi_validation_stage,
  note text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index mi_opportunity_events_opp_idx on mi_opportunity_events(opportunity_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Customer validation (brief §15)
-- ---------------------------------------------------------------------------
create table mi_customer_interviews (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  opportunity_id uuid not null references mi_opportunities(id) on delete cascade,
  interview_date date not null default current_date,
  organisation_name text not null,
  interviewee_name text,
  interviewee_role text,
  contact_email text,
  contact_phone text,
  consent_recorded boolean not null default false,
  is_relevant boolean not null default true,
  problem_confirmed boolean,
  problem_severity int check (problem_severity between 0 and 10),
  problem_frequency text,
  current_spend_gbp numeric(12,2),
  existing_solution text,
  budget_available boolean,
  has_buying_authority boolean,
  willingness_to_pay text not null default 'unknown' check (willingness_to_pay in (
    'unknown', 'none', 'verbal_interest', 'strong_interest', 'committed'
  )),
  pricing_feedback text,
  notes text,
  source text not null default 'manual' check (source in ('manual', 'outreach')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index mi_customer_interviews_opp_idx on mi_customer_interviews(opportunity_id);

create table mi_validation_experiments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  opportunity_id uuid not null references mi_opportunities(id) on delete cascade,
  kind text not null check (kind in ('customer_discovery', 'mvp', 'pricing', 'landing_page', 'pilot', 'other')),
  hypothesis text not null,
  method text,
  success_metric text not null,
  status text not null default 'planned' check (status in ('planned', 'running', 'passed', 'failed', 'inconclusive')),
  result text,
  learning text,
  started_at date,
  ended_at date,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index mi_validation_experiments_opp_idx on mi_validation_experiments(opportunity_id);

create table mi_commercial_proposals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  opportunity_id uuid not null references mi_opportunities(id) on delete cascade,
  customer_name text not null,
  build_value_gbp numeric(12,2),
  monthly_retainer_gbp numeric(12,2),
  sent_at date,
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'rejected', 'expired')),
  letter_of_intent boolean not null default false,
  deposit_gbp numeric(12,2),
  rejection_reason text,
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index mi_commercial_proposals_opp_idx on mi_commercial_proposals(opportunity_id);

create table mi_paid_pilots (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  opportunity_id uuid not null references mi_opportunities(id) on delete cascade,
  proposal_id uuid references mi_commercial_proposals(id) on delete set null,
  customer_name text not null,
  fee_gbp numeric(12,2) not null check (fee_gbp >= 0),
  delivery_hours numeric(8,1),
  delivery_cost_gbp numeric(12,2),
  start_date date,
  end_date date,
  status text not null default 'planned' check (status in ('planned', 'active', 'completed', 'cancelled')),
  outcome text not null default 'pending' check (outcome in ('pending', 'successful', 'unsuccessful')),
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index mi_paid_pilots_opp_idx on mi_paid_pilots(opportunity_id);

-- ---------------------------------------------------------------------------
-- Product Studio and financial modelling
-- ---------------------------------------------------------------------------
create table mi_product_blueprints (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  opportunity_id uuid references mi_opportunities(id) on delete set null,
  -- Versioning: all versions of a product share lineage_id; version increments.
  lineage_id uuid not null default gen_random_uuid(),
  version int not null default 1 check (version >= 1),
  is_template boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  change_note text,
  name text not null,
  target_customer text not null default '',
  problem text not null default '',
  value_proposition text not null default '',
  standard_scope text not null default '',
  deliverables text[] not null default '{}',
  technology text[] not null default '{}',
  integrations text[] not null default '{}',
  deployment_process text not null default '',
  -- [{name, kind: standard|custom, hours, notes}]
  components jsonb not null default '[]'::jsonb,
  operating_cost_monthly_gbp numeric(10,2) not null default 0,
  development_cost_gbp numeric(12,2) not null default 0,
  founder_weekly_capacity_hours numeric(5,1) not null default 20,
  build_price_gbp numeric(12,2) not null default 0,
  monthly_retainer_gbp numeric(10,2) not null default 0,
  support_hours_monthly numeric(6,1) not null default 0,
  founder_share_pct numeric(5,2) not null default 100 check (founder_share_pct between 0 and 100),
  contractor_rate_gbp numeric(8,2) not null default 0,
  expected_customer_roi text not null default '',
  support_requirements text not null default '',
  data_protection text not null default '',
  limitations text[] not null default '{}',
  productisation_review jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (lineage_id, version)
);
create index mi_product_blueprints_org_idx on mi_product_blueprints(org_id, lineage_id, version desc);

create table mi_financial_scenarios (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  opportunity_id uuid references mi_opportunities(id) on delete set null,
  blueprint_id uuid references mi_product_blueprints(id) on delete set null,
  name text not null,
  inputs jsonb not null,
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Watchlists, alerts, reports, caching, integrations
-- ---------------------------------------------------------------------------
create table mi_watchlists (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('industry', 'market', 'competitor', 'regulation', 'problem', 'technology', 'opportunity')),
  keywords text[] not null default '{}',
  market_id uuid references mi_markets(id) on delete cascade,
  opportunity_id uuid references mi_opportunities(id) on delete cascade,
  competitor_id uuid references mi_competitors(id) on delete cascade,
  score_change_threshold numeric(5,2) not null default 5,
  stale_after_days int not null default 30,
  email_alerts boolean not null default false,
  active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table mi_alerts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  watchlist_id uuid references mi_watchlists(id) on delete set null,
  opportunity_id uuid references mi_opportunities(id) on delete cascade,
  market_id uuid references mi_markets(id) on delete cascade,
  job_id uuid references mi_research_jobs(id) on delete set null,
  kind mi_alert_kind not null,
  severity mi_alert_severity not null default 'info',
  title text not null,
  body text not null default '',
  data jsonb not null default '{}'::jsonb,
  dedupe_key text not null,
  read_at timestamptz,
  emailed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (org_id, dedupe_key)
);
create index mi_alerts_org_idx on mi_alerts(org_id, created_at desc);

create table mi_research_reports (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  report_type text not null check (report_type in (
    'executive_briefing', 'industry_analysis', 'competitor_landscape', 'demand_supply_gap',
    'opportunity_assessment', 'productisation_proposal', 'commercial_validation', 'weekly_briefing'
  )),
  title text not null,
  market_id uuid references mi_markets(id) on delete set null,
  opportunity_id uuid references mi_opportunities(id) on delete set null,
  blueprint_id uuid references mi_product_blueprints(id) on delete set null,
  job_id uuid references mi_research_jobs(id) on delete set null,
  research_date date not null default current_date,
  -- Structured report sections; markdown rendered from these.
  content jsonb not null,
  content_md text not null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index mi_research_reports_org_idx on mi_research_reports(org_id, created_at desc);

create table mi_search_cache (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  provider text not null,
  query_hash text not null,
  query text not null,
  results jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  unique (org_id, provider, query_hash)
);

create table mi_integration_tokens (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  name text not null,
  -- sha256 of the token; the plaintext is shown once at creation.
  token_hash text not null unique,
  scopes text[] not null default '{outreach:feedback}',
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table mi_icp_exports (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  opportunity_id uuid not null references mi_opportunities(id) on delete cascade,
  payload jsonb not null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table mi_outreach_feedback (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references mi_organisations(id) on delete cascade,
  opportunity_id uuid references mi_opportunities(id) on delete set null,
  external_id text,
  outcome text not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  unique (org_id, external_id)
);

-- Simple fixed-window rate limiter storage (server-side only).
create table mi_rate_limits (
  bucket text primary key,
  window_start timestamptz not null,
  count int not null
);

-- ======================================================================
-- 20261127000002_functions.sql
-- ======================================================================
-- Functions, triggers and RPCs.

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create or replace function mi_touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'mi_profiles', 'mi_scoring_criteria', 'mi_markets', 'mi_schedules', 'mi_research_jobs',
    'mi_competitors', 'mi_opportunities', 'mi_opportunity_scores', 'mi_financial_scenarios'
  ] loop
    execute format('create trigger %I before update on %I for each row execute function mi_touch_updated_at()',
      t || '_touch', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Membership helpers used by RLS. SECURITY DEFINER avoids recursive RLS on
-- mi_memberships; search_path is pinned to prevent hijacking.
-- ---------------------------------------------------------------------------
create or replace function mi_is_member(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from mi_memberships m where m.org_id = p_org and m.user_id = auth.uid());
$$;

create or replace function mi_can_write(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from mi_memberships m
    where m.org_id = p_org and m.user_id = auth.uid() and m.role in ('owner', 'admin', 'analyst')
  );
$$;

create or replace function mi_is_admin(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from mi_memberships m
    where m.org_id = p_org and m.user_id = auth.uid() and m.role in ('owner', 'admin')
  );
$$;

-- ---------------------------------------------------------------------------
-- Organisation bootstrap: default settings and default scoring criteria
-- (brief §12 weights). All values are editable hypotheses.
-- ---------------------------------------------------------------------------
create or replace function mi_bootstrap_organisation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into mi_settings (org_id) values (new.id) on conflict do nothing;
  insert into mi_scoring_criteria (org_id, key, label, description, weight, sort_order) values
    (new.id, 'customer_demand', 'Customer demand', 'Strength and urgency of observed demand for solving this problem.', 20, 1),
    (new.id, 'competitor_gap', 'Lack of competent competitors', 'Evidence that existing suppliers are scarce, irrelevant, poorly rated or inaccessible.', 20, 2),
    (new.id, 'willingness_to_pay', 'Customer willingness to pay', 'Evidence of budgets, current spending and purchasing behaviour.', 20, 3),
    (new.id, 'ease_of_delivery', 'Ease of solution delivery', 'How easily a competent solution can be delivered with available skills and capital.', 15, 4),
    (new.id, 'repeatability', 'Repeatability', 'How standardised the solution can be across customers.', 10, 5),
    (new.id, 'market_growth', 'Market growth', 'Evidence that the market or the problem is growing.', 10, 6),
    (new.id, 'recurring_revenue', 'Recurring revenue potential', 'Likelihood of ongoing retained or subscription revenue.', 5, 7)
  on conflict do nothing;
  return new;
end $$;

create trigger mi_organisations_bootstrap after insert on mi_organisations
for each row execute function mi_bootstrap_organisation();

-- ---------------------------------------------------------------------------
-- New users: create profile; accept invitation metadata written by the
-- server-side invite flow (public sign-up is disabled, so user metadata at
-- insert time can only come from an administrator invite).
-- ---------------------------------------------------------------------------
create or replace function mi_handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v_role mi_member_role;
begin
  insert into mi_profiles (user_id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)))
  on conflict do nothing;

  begin
    v_org := (new.raw_user_meta_data->>'mi_org_id')::uuid;
  exception when others then
    v_org := null;
  end;
  if v_org is not null and exists (select 1 from mi_organisations where id = v_org) then
    v_role := coalesce(nullif(new.raw_user_meta_data->>'mi_role', ''), 'analyst')::mi_member_role;
    insert into mi_memberships (org_id, user_id, role) values (v_org, new.id, v_role)
    on conflict do nothing;
    update mi_profiles set active_org_id = v_org where user_id = new.id and active_org_id is null;
  end if;
  return new;
end $$;

create trigger mi_on_auth_user_created after insert on auth.users
for each row execute function mi_handle_new_user();

-- ---------------------------------------------------------------------------
-- Scoring audit trail (append-only history)
-- ---------------------------------------------------------------------------
create or replace function mi_audit_criterion_score() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_source text := case when auth.uid() is null then 'ai' else 'user' end;
begin
  if tg_op = 'INSERT' then
    if new.ai_score is not null then
      insert into mi_score_history (org_id, opportunity_id, criterion_key, field, old_value, new_value, reason, source, changed_by)
      values (new.org_id, new.opportunity_id, new.criterion_key, 'ai_score', null, new.ai_score, new.rationale, 'ai', auth.uid());
    end if;
    if new.user_score is not null then
      insert into mi_score_history (org_id, opportunity_id, criterion_key, field, old_value, new_value, reason, source, changed_by)
      values (new.org_id, new.opportunity_id, new.criterion_key, 'user_score', null, new.user_score, new.user_rationale, 'user', auth.uid());
    end if;
  else
    if new.ai_score is distinct from old.ai_score then
      insert into mi_score_history (org_id, opportunity_id, criterion_key, field, old_value, new_value, reason, source, changed_by)
      values (new.org_id, new.opportunity_id, new.criterion_key, 'ai_score', old.ai_score, new.ai_score, new.rationale,
              case when v_source = 'ai' then 'ai' else 'user' end, auth.uid());
    end if;
    if new.user_score is distinct from old.user_score then
      insert into mi_score_history (org_id, opportunity_id, criterion_key, field, old_value, new_value, reason, source, changed_by)
      values (new.org_id, new.opportunity_id, new.criterion_key, 'user_score', old.user_score, new.user_score, new.user_rationale, v_source, auth.uid());
    end if;
  end if;
  return new;
end $$;

create trigger mi_opportunity_scores_audit after insert or update on mi_opportunity_scores
for each row execute function mi_audit_criterion_score();

create or replace function mi_audit_opportunity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_source text := case when auth.uid() is null then 'recalculation' else 'user' end;
begin
  if new.ai_score is distinct from old.ai_score then
    insert into mi_score_history (org_id, opportunity_id, field, old_value, new_value, source, changed_by)
    values (new.org_id, new.id, 'total_ai_score', old.ai_score, new.ai_score, v_source, auth.uid());
  end if;
  if new.user_score is distinct from old.user_score then
    insert into mi_score_history (org_id, opportunity_id, field, old_value, new_value, source, changed_by)
    values (new.org_id, new.id, 'total_user_score', old.user_score, new.user_score, v_source, auth.uid());
  end if;
  if new.evidence_confidence is distinct from old.evidence_confidence then
    insert into mi_score_history (org_id, opportunity_id, field, old_value, new_value, source, changed_by)
    values (new.org_id, new.id, 'evidence_confidence', old.evidence_confidence, new.evidence_confidence, v_source, auth.uid());
  end if;
  if new.validation_stage is distinct from old.validation_stage then
    insert into mi_opportunity_events (org_id, opportunity_id, kind, from_stage, to_stage, created_by)
    values (new.org_id, new.id, 'stage_change', old.validation_stage, new.validation_stage, auth.uid());
  end if;
  return new;
end $$;

create trigger mi_opportunities_audit after update on mi_opportunities
for each row execute function mi_audit_opportunity();

-- ---------------------------------------------------------------------------
-- Job queue: claim with SKIP LOCKED. Expired leases (crashed workers) are
-- reclaimable. Service role only.
-- ---------------------------------------------------------------------------
create or replace function mi_claim_jobs(p_worker text, p_limit int default 1, p_lease_seconds int default 120)
returns setof mi_research_jobs
language plpgsql security definer set search_path = public as $$
begin
  return query
  with candidates as (
    select j.id from mi_research_jobs j
    where (
      (j.status = 'queued' and j.run_after <= now())
      or (j.status = 'running' and j.locked_until < now())
    )
    and j.cancel_requested = false
    order by j.run_after, j.created_at
    limit p_limit
    for update skip locked
  )
  update mi_research_jobs j set
    status = 'running',
    locked_by = p_worker,
    locked_until = now() + make_interval(secs => p_lease_seconds),
    started_at = coalesce(j.started_at, now())
  from candidates c
  where j.id = c.id
  returning j.*;
end $$;

-- Extend a lease while a worker is still processing.
create or replace function mi_heartbeat_job(p_job uuid, p_worker text, p_lease_seconds int default 120)
returns boolean
language sql security definer set search_path = public as $$
  update mi_research_jobs set locked_until = now() + make_interval(secs => p_lease_seconds)
  where id = p_job and locked_by = p_worker and status = 'running'
  returning true;
$$;

-- ---------------------------------------------------------------------------
-- Spend accounting
-- ---------------------------------------------------------------------------
create or replace function mi_org_spend(p_org uuid, p_since timestamptz)
returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(cost_gbp), 0) from mi_api_usage
  where org_id = p_org and created_at >= p_since
    and (auth.uid() is null or mi_is_member(p_org));
$$;

-- Atomically add cost to a job.
create or replace function mi_add_job_cost(p_job uuid, p_cost numeric)
returns numeric
language sql security definer set search_path = public as $$
  update mi_research_jobs set actual_cost_gbp = actual_cost_gbp + p_cost where id = p_job
  returning actual_cost_gbp;
$$;

-- ---------------------------------------------------------------------------
-- Fixed-window rate limiter. Returns true when the call is allowed.
-- ---------------------------------------------------------------------------
create or replace function mi_rate_limit(p_bucket text, p_limit int, p_window_seconds int)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
begin
  insert into mi_rate_limits as r (bucket, window_start, count)
  values (p_bucket, now(), 1)
  on conflict (bucket) do update set
    count = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.count + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning count into v_count;
  return v_count <= p_limit;
end $$;

-- Lock down privileged RPCs to the service role.
revoke all on function mi_claim_jobs(text, int, int) from public, anon, authenticated;
revoke all on function mi_heartbeat_job(uuid, text, int) from public, anon, authenticated;
revoke all on function mi_add_job_cost(uuid, numeric) from public, anon, authenticated;
revoke all on function mi_rate_limit(text, int, int) from public, anon, authenticated;
revoke all on function mi_org_spend(uuid, timestamptz) from public, anon;
grant execute on function mi_claim_jobs(text, int, int) to service_role;
grant execute on function mi_heartbeat_job(uuid, text, int) to service_role;
grant execute on function mi_add_job_cost(uuid, numeric) to service_role;
grant execute on function mi_rate_limit(text, int, int) to service_role;
grant execute on function mi_org_spend(uuid, timestamptz) to service_role, authenticated;

-- ======================================================================
-- 20261127000003_rls.sql
-- ======================================================================
-- Row Level Security. Default deny: anonymous users can read nothing.
-- Model:
--   viewer  : read organisation data
--   analyst : read + write research/validation data
--   admin   : + settings, scoring criteria, members, integration tokens
--   owner   : as admin
-- Pipeline-owned tables (jobs, logs, usage, agent runs, history) are written
-- only by the server with the service role after an explicit authorisation
-- check in application code.

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'mi\_%' loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon', t);
  end loop;
end $$;

-- Tenancy -------------------------------------------------------------------
create policy org_select on mi_organisations for select to authenticated using (mi_is_member(id));
create policy org_update on mi_organisations for update to authenticated using (mi_is_admin(id)) with check (mi_is_admin(id));

create policy membership_select on mi_memberships for select to authenticated
  using (user_id = auth.uid() or mi_is_member(org_id));
create policy membership_admin_write on mi_memberships for all to authenticated
  using (mi_is_admin(org_id)) with check (mi_is_admin(org_id));

create policy profile_select on mi_profiles for select to authenticated using (
  user_id = auth.uid() or exists (
    select 1 from mi_memberships a join mi_memberships b on a.org_id = b.org_id
    where a.user_id = auth.uid() and b.user_id = mi_profiles.user_id
  )
);
create policy profile_update on mi_profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and (active_org_id is null or mi_is_member(active_org_id)));

-- Admin-managed configuration ----------------------------------------------
create policy settings_select on mi_settings for select to authenticated using (mi_is_member(org_id));
create policy settings_update on mi_settings for update to authenticated using (mi_is_admin(org_id)) with check (mi_is_admin(org_id));

create policy criteria_select on mi_scoring_criteria for select to authenticated using (mi_is_member(org_id));
create policy criteria_admin on mi_scoring_criteria for all to authenticated using (mi_is_admin(org_id)) with check (mi_is_admin(org_id));

create policy tokens_admin_select on mi_integration_tokens for select to authenticated using (mi_is_admin(org_id));

-- Read-only to members (server/pipeline writes) ------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'mi_research_jobs', 'mi_job_logs', 'mi_agent_runs', 'mi_api_usage', 'mi_job_sources',
    'mi_score_history', 'mi_critical_reviews', 'mi_competitor_assessments',
    'mi_pestle_assessments', 'mi_five_forces_assessments', 'mi_demand_signal_evidence',
    'mi_icp_exports', 'mi_outreach_feedback', 'mi_opportunity_events'
  ] loop
    execute format('create policy %I on %I for select to authenticated using (mi_is_member(org_id))', t || '_member_select', t);
  end loop;
end $$;

-- Members may append notes to an opportunity timeline.
create policy opportunity_events_note on mi_opportunity_events for insert to authenticated
  with check (mi_can_write(org_id) and kind = 'note' and created_by = auth.uid());

-- Alerts: members read; writers mark as read.
create policy alerts_select on mi_alerts for select to authenticated using (mi_is_member(org_id));
create policy alerts_update on mi_alerts for update to authenticated using (mi_can_write(org_id)) with check (mi_can_write(org_id));

-- Analyst-writable research and validation data ------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'mi_industries', 'mi_market_segments', 'mi_markets', 'mi_schedules',
    'mi_research_sources', 'mi_evidence', 'mi_demand_signals', 'mi_competitors',
    'mi_market_competitors', 'mi_opportunities', 'mi_opportunity_evidence',
    'mi_opportunity_signals', 'mi_opportunity_scores', 'mi_customer_interviews',
    'mi_validation_experiments', 'mi_commercial_proposals', 'mi_paid_pilots',
    'mi_product_blueprints', 'mi_financial_scenarios', 'mi_watchlists', 'mi_research_reports'
  ] loop
    execute format('create policy %I on %I for select to authenticated using (mi_is_member(org_id))', t || '_select', t);
    execute format('create policy %I on %I for insert to authenticated with check (mi_can_write(org_id))', t || '_insert', t);
    execute format('create policy %I on %I for update to authenticated using (mi_can_write(org_id)) with check (mi_can_write(org_id))', t || '_update', t);
    execute format('create policy %I on %I for delete to authenticated using (mi_can_write(org_id))', t || '_delete', t);
  end loop;
end $$;

-- mi_search_cache and mi_rate_limits have no policies: service role only.

-- ======================================================================
-- 20261127000004_admin_functions.sql
-- ======================================================================
-- Administrative helpers for member management.

-- Service role only: resolve an existing auth user by email (for invites).
create or replace function mi_find_user_by_email(p_email text)
returns uuid
language sql stable security definer set search_path = public, auth as $$
  select id from auth.users where lower(email) = lower(p_email) limit 1;
$$;
revoke all on function mi_find_user_by_email(text) from public, anon, authenticated;
grant execute on function mi_find_user_by_email(text) to service_role;

-- Organisation admins can list members with their email addresses.
create or replace function mi_org_members(p_org uuid)
returns table (user_id uuid, email text, display_name text, role mi_member_role, joined_at timestamptz, last_sign_in_at timestamptz)
language sql stable security definer set search_path = public, auth as $$
  select m.user_id, u.email::text, p.display_name, m.role, m.created_at, u.last_sign_in_at
  from mi_memberships m
  join auth.users u on u.id = m.user_id
  left join mi_profiles p on p.user_id = m.user_id
  where m.org_id = p_org and mi_is_admin(p_org)
  order by m.created_at;
$$;
revoke all on function mi_org_members(uuid) from public, anon;
grant execute on function mi_org_members(uuid) to authenticated, service_role;

-- ======================================================================
-- 20261127000005_claim_specific_job.sql
-- ======================================================================
-- Allow a worker to claim a specific job first (used when a user starts a
-- job so it begins immediately rather than waiting behind other queued work).
drop function if exists mi_claim_jobs(text, int, int);

create or replace function mi_claim_jobs(p_worker text, p_limit int default 1, p_lease_seconds int default 120, p_job uuid default null)
returns setof mi_research_jobs
language plpgsql security definer set search_path = public as $$
begin
  return query
  with candidates as (
    select j.id from mi_research_jobs j
    where (
      (j.status = 'queued' and j.run_after <= now())
      or (j.status = 'running' and j.locked_until < now())
    )
    and j.cancel_requested = false
    and (p_job is null or j.id = p_job)
    order by j.run_after, j.created_at
    limit p_limit
    for update skip locked
  )
  update mi_research_jobs j set
    status = 'running',
    locked_by = p_worker,
    locked_until = now() + make_interval(secs => p_lease_seconds),
    started_at = coalesce(j.started_at, now())
  from candidates c
  where j.id = c.id
  returning j.*;
end $$;

revoke all on function mi_claim_jobs(text, int, int, uuid) from public, anon, authenticated;
grant execute on function mi_claim_jobs(text, int, int, uuid) to service_role;
