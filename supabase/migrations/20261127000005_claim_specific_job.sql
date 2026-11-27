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
