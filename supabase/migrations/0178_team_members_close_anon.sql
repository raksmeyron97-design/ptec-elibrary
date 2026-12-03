-- 0178_team_members_close_anon.sql
--
-- Close anonymous reads of team_members' private contact fields.
--
-- WHAT WAS EXPOSED
--
-- 0144 added `team_members_anon_published_read` — `for select to anon using
-- (is_published = true)` — on the BASE table, to make the public directory
-- view answer. A policy on the base table is not scoped to the view: with
-- 0117's table grant, anon could read every column of a published member
-- straight through the Data API, including `phone` where
-- `show_phone_publicly = false`, and `user_id`. The same policy also opened
-- `team_members_with_email` — an ADMIN view, `security_invoker = true`, which
-- anon could select — returning the raw phone and user_id. (Measured on a
-- local stack built from this chain; email came back null only because
-- profiles' own RLS refuses anon.) Masking those fields is the whole reason
-- `team_members_public` exists (0116: `case when tm.show_phone_publicly then
-- tm.phone end`).
--
-- WHAT IS ACTUALLY NEEDED
--
-- Only one anonymous reader exists: the middleware slug gate, which reads
-- `team_members_public` with the anon key (lib/resource-slug-gate.ts). Every
-- other reader — the About pages, lib/team/data.ts, the admin team screens —
-- uses the service client.
--
-- `team_members_public` has no `security_invoker` option, so PostgreSQL runs
-- it with its OWNER's privileges, and its owner's row-security standing on
-- the tables it reads. Where that owner bypasses RLS on team_members,
-- team_sections and profiles, the view needs no anon access to the base table
-- at all. 0144's own comment assumed the opposite (it called a plain view
-- "SECURITY INVOKER by default"), which is why it opened the base table.
--
-- SO THIS MIGRATION
--
--   1. Refuses to run unless the view's owner bypasses RLS on all three
--      tables (superuser, BYPASSRLS, or owner without FORCE RLS). If that
--      does not hold in some database, closing anon access would empty the
--      public team directory and 404 every profile; failing here aborts the
--      deploy with nothing applied instead.
--   2. Pins `team_members_public` to owner semantics explicitly, so a
--      database that drifted to `security_invoker = true` is brought back.
--   3. Drops the base-table anon policy and revokes anon's privileges on
--      team_members.
--   4. Revokes anon AND authenticated on the admin view
--      team_members_with_email (service-role readers only).
--
-- `team_members_public` keeps its grant to anon, so the slug gate and the
-- masked public fields are unchanged.
--
-- Rollback:
--   grant select on public.team_members to anon;
--   grant select on public.team_members_with_email to anon, authenticated;
--   create policy team_members_anon_published_read on public.team_members
--     for select to anon using (is_published = true);
-- (which reopens the exposure — only to restore the directory if this
-- migration's premise turns out wrong somewhere).

set local lock_timeout = '2s';

do $$
declare
  v_owner oid;
  v_bypass boolean;
  v_bad text;
begin
  select relowner into v_owner from pg_class where oid = 'public.team_members_public'::regclass;
  select rolsuper or rolbypassrls into v_bypass from pg_roles where oid = v_owner;

  if not v_bypass then
    select string_agg(c.relname, ', ')
      into v_bad
      from pg_class c
     where c.oid in ('public.team_members'::regclass, 'public.team_sections'::regclass, 'public.profiles'::regclass)
       and c.relrowsecurity
       and (c.relowner <> v_owner or c.relforcerowsecurity);
    if v_bad is not null then
      raise exception
        '0178: team_members_public is owned by %, which neither bypasses RLS nor owns (without FORCE RLS) %. Closing anon access would empty the public team directory; refusing.',
        v_owner::regrole, v_bad;
    end if;
  end if;
end
$$;

alter view public.team_members_public set (security_invoker = false);

drop policy if exists team_members_anon_published_read on public.team_members;
revoke all on table public.team_members from public, anon;

revoke all on table public.team_members_with_email from public, anon, authenticated;
