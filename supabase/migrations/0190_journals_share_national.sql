-- 0190_journals_share_national.sql
--
-- "Share with the national website": whether a librarian allows a journal to
-- be offered to Cambodia's national journal website once the two are
-- connected (journals redesign, API step B).
--
-- It changes nothing for readers. No public page, sitemap, search or export
-- reads it; the admin form is the only reader and writer. A Cambodian journal
-- is an editorial decision, so every existing row starts at false and nothing
-- is inferred from the journal's country.
--
-- Additive. The code reads the column on its own and tolerates a database
-- without it, so either may be deployed first.
--
-- Rollback (manual, after reverting the code):
--   alter table public.journals drop column if exists share_national;

alter table public.journals
  add column if not exists share_national boolean not null default false;

comment on column public.journals.share_national is
  'A librarian allows this journal to be shared with the national journal website (0190). '
  'Read and written by the admin form only; it changes nothing for readers.';
