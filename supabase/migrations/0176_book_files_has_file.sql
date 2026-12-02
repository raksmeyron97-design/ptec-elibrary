-- 0176_book_files_has_file.sql
--
-- Whether a book has a file, as a fact a public reader may be given INSTEAD of
-- the file's address (Institutional Book Access, PR 1a-i).
--
-- `book_files.file_url` is a storage URL that Zima serves to anonymous callers
-- (docs/BOOK-DOWNLOAD-PERMISSION.md §4). The app never hands it to a browser,
-- but two public reads still ASK for it — the /books listing (anon client) and
-- the dashboard shelves (the reader's session) — only to learn whether a PDF
-- exists. `mapRowToBook()` then turns that into the proxy href. Those reads
-- are the reason `anon` and `authenticated` still need SELECT on the column.
--
-- This migration gives them a column that answers the only question they have.
-- It widens nothing: the column is derived from `file_url`, carries no part of
-- it, and is covered by the table-level SELECT 0117 already grants. It changes
-- NO privilege — the least-privilege grant that withdraws `file_url` itself is
-- a separate, later migration that can only ship once the code reading
-- `has_file` is live everywhere.
--
-- The rule is the same one TypeScript applies (`bookFileExists()` in
-- lib/books/file-presence.ts): an empty or whitespace-only address is no file.
--
-- Generated + STORED so it can never disagree with `file_url` and no write
-- path has to remember it. `book_files` is small (one row per book), so the
-- table rewrite the stored column implies is brief; the lock timeout bounds it.
--
-- Rollback: `alter table public.book_files drop column if exists has_file;`
-- after reverting the code (which falls back to `file_url` when the column is
-- absent, so the order of the two is not load-bearing).

set local lock_timeout = '10s';

alter table public.book_files
  add column if not exists has_file boolean
  generated always as (coalesce(btrim(file_url), '') <> '') stored;

comment on column public.book_files.has_file is
  'Derived: true when file_url holds a non-blank address. What public and session readers select instead of file_url (0176).';
