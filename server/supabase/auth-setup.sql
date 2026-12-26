-- ═══════════════════════════════════════════════════════════════════════════
-- HAVYN — SUPABASE AUTH SETUP
-- Run once per Supabase project, in the SQL Editor (Dashboard → SQL Editor).
-- Safe to re-run.
-- ───────────────────────────────────────────────────────────────────────────
-- WHY: the API authorizes requests by `app_metadata.role` in the access token.
-- A user picks their role at sign-up, but the browser can only write
-- `user_metadata`, which the user can also rewrite at any time afterwards. So
-- this trigger copies the requested role into `app_metadata` exactly once, at
-- account creation, and only for the self-service roles.
--
--   * tenant / manager / landlord  → copied into app_metadata.role
--   * anything else (incl. "admin") → ignored; the account has no role and
--                                      every protected API route returns 403
--   * admins are created server-side (invite flow / bootstrap script) with
--     app_metadata.role = "admin" set directly by the service role.
--
-- Changing user_metadata.role later has no effect: the trigger only fires on
-- INSERT, and the API never reads user_metadata.
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function public.havyn_assign_signup_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested text := lower(coalesce(new.raw_user_meta_data ->> 'role', ''));
begin
  -- Never overwrite a role the server already set (admin creation).
  if coalesce(new.raw_app_meta_data ->> 'role', '') <> '' then
    return new;
  end if;

  if requested in ('tenant', 'manager', 'landlord') then
    new.raw_app_meta_data :=
      coalesce(new.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', requested);
  end if;

  return new;
end;
$$;

drop trigger if exists havyn_assign_signup_role on auth.users;

create trigger havyn_assign_signup_role
  before insert on auth.users
  for each row
  execute function public.havyn_assign_signup_role();

-- Not callable through the Data API.
revoke execute on function public.havyn_assign_signup_role() from public, anon, authenticated;
grant execute on function public.havyn_assign_signup_role() to supabase_auth_admin;

-- ─── DATA API LOCKDOWN ───────────────────────────────────────────────────
-- Havyn's app tables live in `public` and are only ever read through the
-- Express API (Prisma), never through Supabase's auto-generated REST API.
-- The anon key ships to every browser, so make sure that key cannot read or
-- write app tables directly: revoke the Data API roles' access to `public`.
-- (Alternatively turn the Data API off: Project Settings → Data API.)
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
