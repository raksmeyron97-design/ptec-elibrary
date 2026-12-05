-- 0186_memberships_permission.sql
--
-- Institutional Book Access, Phase 3: the `memberships` permission resource.
-- Seeds role_permissions ONLY — no table, no column, no policy, no row of
-- institutional_memberships is touched.
--
-- Who may decide PTEC memberships (owner decision Q-B, 2026-12-03):
-- librarians, admins and super admins. Staff and readers get nothing; an
-- administrator can still widen or narrow this on /admin/roles. "Nobody
-- decides their own membership" is not a level — it is 0179's CHECK
-- (`decided_by <> user_id`) and the planner in lib/institutional/decision.ts.
--
-- Matches DEFAULT_PERMISSIONS in lib/permissions.ts, which is what applies to
-- a role whose rows are missing; lib/admin/memberships-boundary.test.ts reads
-- this file and fails if the two disagree.
--
-- `on conflict do nothing`: a level an administrator has already set is kept.
--
-- Rollback (manual):
--   delete from public.role_permissions where resource = 'memberships';

insert into public.role_permissions (role, resource, level)
values
  ('reader',      'memberships', 'none'),
  ('staff',       'memberships', 'none'),
  ('librarian',   'memberships', 'write'),
  ('admin',       'memberships', 'write'),
  ('super_admin', 'memberships', 'write')
on conflict (role, resource) do nothing;
