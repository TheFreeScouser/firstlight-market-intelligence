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
