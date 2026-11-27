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
