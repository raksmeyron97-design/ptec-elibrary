-- 0196_books_publication_year_confirmed.sql
--
-- "This year is real": a librarian's word on a book's publication year.
--
-- Until SEO Phase 1 (D11) a blank year was saved as the current one, so
-- `YYYY-01-01` with YYYY = the year the record was created reads as an import
-- placeholder and is never published (lib/seo/dates.ts). That rule cannot tell
-- a placeholder from a book that really came out the year it was added, so a
-- new PTEC Library Press title was cited as "(n.d.)" and nothing in the admin
-- form could change it. This flag is the missing answer.
--
-- Additive. Every existing row reads `false`, so nothing newly appears until a
-- librarian confirms a year on the edit form. Books saved with a year from now
-- on are confirmed at creation: no form fills the year in by itself any more.
--
-- Rollback (manual, after reverting the code):
--   alter table public.books drop column if exists publication_year_confirmed;

alter table public.books
  add column if not exists publication_year_confirmed boolean not null default false;

comment on column public.books.publication_year_confirmed is
  'A librarian entered or confirmed the year in published_at (0196). When false, 1 January of the '
  'record''s creation year is read as an import placeholder and is not shown or cited.';
