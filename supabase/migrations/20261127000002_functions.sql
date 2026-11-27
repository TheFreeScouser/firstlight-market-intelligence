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
