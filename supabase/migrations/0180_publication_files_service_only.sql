-- 0180_publication_files_service_only.sql
--
-- publication_files becomes service-role only (Institutional Book Access,
-- publication_files option A).
--
-- A publication's attachments carry `file_url`, a storage address Zima serves
-- without credentials. 0117 granted SELECT on the whole table to anon and
-- authenticated (row policy: attachments of published publications), and
-- Supabase's default privileges had also given both roles every write
-- privilege — none of it used.
--
-- No public surface renders attachments. The one non-service reader that
-- embedded them — the public article page, getPublicationBySlug — stopped
-- asking for them in the preceding PR (PUBLICATION_PUBLIC_DETAIL_SELECT,
-- pinned by lib/publications/files-boundary.test.ts). Every remaining reader
-- and writer (admin editor, authoring workspace, cite route, publish and
-- delete actions, save_publication_atomic — SECURITY DEFINER) uses the
-- service role. So, unlike book_files (0177), nothing needs a column back:
-- the table is revoked outright.
--
-- DEPLOY ORDER: the public-select change must be live first. Against this
-- revoke, the OLD public select is refused (measured locally: 401) and would
-- take every article page that has attachments down with it.
--
-- This stops the database from disclosing attachment addresses; it does not
-- make a stored object private.
--
-- Rollback (restores 0117's read access only; writes deliberately not):
--   grant select on public.publication_files to anon, authenticated;

set local lock_timeout = '2s';

revoke all on table public.publication_files from public, anon, authenticated;
