-- 0187_books_audience_scope.sql
--
-- Institutional Book Access, Phases 4 + 5: WHO a book's file is for.
--
--   public         everyone the file policy (0151) already allows   (default)
--   ptec_members   active PTEC members of any type
--   ptec_students  active PTEC student members
--   ptec_staff     active PTEC college-staff members
--
-- A second axis beside `file_access`, never a fourth value of it: the file
-- policy says what may be done with the bytes at all, the audience says who
-- may do it, and the code (lib/books/audience.ts) only ever NARROWS the file
-- decision with this one. A catalogue_only book stays closed whatever its
-- audience — membership never unlocks it.
--
-- Ships in the same release as its enforcement (the design's rule: the column
-- never exists without it): the file, download and reader routes refuse a
-- non-member, and lib/books/restricted.ts adds `audience_scope <> 'public'`
-- to the set whose text search and the assistant may not quote.
--
-- Additive. Every existing row reads `public`, so nothing changes until a
-- librarian chooses an audience — and the admin form only offers one while
-- INSTITUTIONAL_ACCESS=on.
--
-- Rollback (manual, after reverting the code):
--   drop index if exists public.books_audience_scope_restricted_idx;
--   alter table public.books drop column if exists audience_scope;

alter table public.books
  add column if not exists audience_scope text not null default 'public';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'books_audience_scope_check'
  ) then
    alter table public.books
      add constraint books_audience_scope_check
      check (audience_scope in ('public', 'ptec_members', 'ptec_students', 'ptec_staff'));
  end if;
end
$$;

comment on column public.books.audience_scope is
  'Who may read this book''s file (0187): public | ptec_members | ptec_students | ptec_staff. '
  'Narrows file_access, never widens it. Non-public books are online-read only for an admitted '
  'member, and their text is excluded from search and the assistant for everyone.';

-- The restricted-set read (lib/books/restricted.ts) asks for the few books
-- that are NOT public; a partial index keeps that a lookup, not a scan.
create index if not exists books_audience_scope_restricted_idx
  on public.books (audience_scope)
  where audience_scope <> 'public';
