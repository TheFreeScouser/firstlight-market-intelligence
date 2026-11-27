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
