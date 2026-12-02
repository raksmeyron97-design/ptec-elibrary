-- 0177_book_files_least_privilege.sql
--
-- Least privilege for book file locations (Institutional Book Access, PR 1a-ii).
--
-- `book_files.file_url` and `storage_objects.url` / `object_key` are storage
-- addresses Zima serves without credentials (docs/BOOK-DOWNLOAD-PERMISSION.md
-- §4). The app stopped handing them to browsers long ago, and 0176 gave public
-- readers `book_files.has_file` so they no longer need to ask for them. What
-- remained was the database itself: `anon` and `authenticated` held SELECT on
-- the whole of both tables, so the addresses were readable straight through
-- the Data API with the public anon key — for every published book, including
-- catalogue-only ones.
--
-- WHY THIS SHAPE, AND NOT A COLUMN REVOKE
--
-- A role may read a column if it holds SELECT on that column OR ON THE TABLE.
-- `revoke select (file_url) …` leaves a table-level grant untouched, so it
-- would change nothing (PostgreSQL GRANT docs; demonstrated against a local
-- stack before this was written). The table grant itself has to go, and the
-- columns public readers actually use are granted back by name.
--
-- Measured on a fresh local stack built from this chain: through Supabase's
-- default privileges both roles held EVERY table privilege on both tables —
-- SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER — with RLS
-- deciding rows. TRUNCATE is not subject to RLS. None of it is used: every
-- write to these tables goes through the service role (requirePermission()
-- returns a service client), and both callers of increment_download_count()
-- are service-role. So everything is revoked and only SELECT on named columns
-- comes back.
--
-- WHAT EACH ROLE KEEPS
--
--   book_files       anon, authenticated: SELECT (id, book_id, format,
--                    file_size_kb, has_file) — exactly what the public
--                    listing, the dashboard and the admin upload form select
--                    with a non-service client (pinned by the inventory in
--                    lib/books/file-presence.test.ts). RLS still limits the
--                    ROWS to published books; that policy is unchanged.
--                    Withheld: file_url, content_hash, download_count,
--                    created_at.
--   storage_objects  anon, authenticated: nothing. No public surface reads it;
--                    the one reader, lib/resources/files.ts, now uses the
--                    service role.
--   service_role, postgres (owner): unchanged.
--
-- `public` is included in each revoke as a guard: the chain grants nothing to
-- PUBLIC, but a database with drift might, and a PUBLIC grant would reopen
-- exactly what this closes.
--
-- WHAT THIS DOES NOT DO
--
-- It stops the DATABASE from disclosing file addresses. It does not make a
-- storage object private: an address that was already readable stays
-- fetchable from Zima by anyone who holds it. That is a storage-side change
-- (Zima private reads, or rotating an object's path) and is out of scope.
--
-- DEPLOY ORDER
--
-- The code that selects has_file instead of file_url (PR #341, 0176) must be
-- live before this applies, or the public /books listing and the dashboard
-- shelves are refused for the moment between this migration and the new
-- image. On the self-hosted box deploy.sh applies migrations immediately
-- before rolling the image, so that window is short — but it is only zero if
-- #341's image is already running.
--
-- Rollback (restores the read access 0117 granted; write grants are
-- deliberately not restored):
--   grant select on public.book_files to anon, authenticated;
--   grant select on public.storage_objects to anon, authenticated;

set local lock_timeout = '2s';

revoke all on table public.book_files from public, anon, authenticated;
grant select (id, book_id, format, file_size_kb, has_file)
  on table public.book_files to anon, authenticated;

revoke all on table public.storage_objects from public, anon, authenticated;
