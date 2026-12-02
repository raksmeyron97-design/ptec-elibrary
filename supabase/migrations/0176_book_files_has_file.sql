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
-- path has to remember it. On PostgreSQL 17 this REWRITES the table and its
-- indexes under AccessExclusiveLock, held until commit (measured locally:
-- 9 ms at 2k rows, 78 ms at 20k, 612 ms at 200k). `book_files` is one row per
-- book, so the rewrite itself is brief.
--
-- `lock_timeout` does NOT bound the rewrite. It bounds how long this statement
-- WAITS to acquire the lock — and while it waits, every new reader of
-- `book_files` queues behind it (measured: a plain SELECT stalled for the
-- whole wait behind a long-running transaction). So it is kept short: if the
-- lock is not free within 2 s the migration fails cleanly, nothing is
-- applied, and it is simply re-run.
--
-- Rollback: `alter table public.book_files drop column if exists has_file;`
-- after reverting the code (which falls back to `file_url` when the column is
-- absent, so the order of the two is not load-bearing).

set local lock_timeout = '2s';

alter table public.book_files
  add column if not exists has_file boolean
  generated always as (coalesce(btrim(file_url), '') <> '') stored;

comment on column public.book_files.has_file is
  'Derived: true when file_url holds a non-blank address. What public and session readers select instead of file_url (0176).';
