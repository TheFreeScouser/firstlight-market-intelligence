-- FirstLight Market Intelligence — make yourself the owner
-- Run AFTER 01-database.sql and AFTER creating your user in
-- Authentication → Users → Add user → Create new user (tick "Auto Confirm User").
-- 1. Replace the email address on the next line with the one you used.
-- 2. Run. It is safe to run more than once.

do $$
declare
  v_email text := 'you@example.com';   -- <<< CHANGE THIS
  v_user uuid;
  v_org uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(v_email);
  if v_user is null then
    raise exception 'No user with email % — create the user in Authentication → Users first.', v_email;
  end if;

  select id into v_org from mi_organisations where slug = 'firstlight-ai';
  if v_org is null then
    insert into mi_organisations (name, slug) values ('FirstLight AI', 'firstlight-ai') returning id into v_org;
  end if;

  insert into mi_memberships (org_id, user_id, role) values (v_org, v_user, 'owner')
  on conflict (org_id, user_id) do update set role = 'owner';

  insert into mi_profiles (user_id, display_name, active_org_id) values (v_user, split_part(v_email, '@', 1), v_org)
  on conflict (user_id) do update set active_org_id = excluded.active_org_id;

  raise notice 'Done: % is the owner of FirstLight AI (%).', v_email, v_org;
end $$;
