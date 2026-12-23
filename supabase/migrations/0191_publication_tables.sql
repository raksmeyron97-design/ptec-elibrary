-- 0191: tables inside a journal article (journals redesign, step 6a).
--
-- One row per table, modelled on publication_figures (0125): same visibility
-- (exactly when the parent article is published), same grants, no public write.
--
-- header: a JSON array of strings, one per column.
-- rows:   a JSON array of rows, each a JSON array of strings as long as header.
-- Cells are PLAIN TEXT. They are never HTML, here or on the page.
--
-- lib/publications/tables.ts is the full validator, run on every save and again
-- on every read. The checks below are the backstop: a write that skipped it
-- still cannot store another shape, or a row large enough to hurt the page.
--
-- Rollback:
--   drop table public.publication_tables;

create table if not exists public.publication_tables (
  id             uuid        primary key default gen_random_uuid(),
  publication_id uuid        not null references public.publications (id) on delete cascade,
  caption        text,
  caption_km     text,
  notes          text,
  credit         text,
  header         jsonb       not null,
  rows           jsonb       not null,
  sort_order     integer     not null default 0,
  created_at     timestamptz not null default now(),
  -- CASE, not AND: Postgres may evaluate AND in any order, and
  -- jsonb_array_length raises on a value that is not an array.
  constraint publication_tables_header_shape check (
    case when jsonb_typeof(header) = 'array'
      then jsonb_array_length(header) between 1 and 20 else false end
  ),
  constraint publication_tables_rows_shape check (
    case when jsonb_typeof(rows) = 'array'
      then jsonb_array_length(rows) between 1 and 200 else false end
  ),
  constraint publication_tables_size check (
    octet_length(header::text) + octet_length(rows::text) <= 400000
  )
);

create index if not exists publication_tables_publication_idx
  on public.publication_tables (publication_id, sort_order);

alter table public.publication_tables enable row level security;
revoke all on table public.publication_tables from public, anon, authenticated;
grant select on table public.publication_tables to anon, authenticated;

drop policy if exists "Public can view tables of published publications" on public.publication_tables;
create policy "Public can view tables of published publications"
  on public.publication_tables for select
  using (
    exists (
      select 1 from public.publications
      where id = publication_id and is_published = true
    )
    or public.is_admin()
  );

-- Writes go through savePublicationTables() on the service-role client, after
-- requirePermission('publications', 'write'), so no write policy exists.

comment on table public.publication_tables is
  'Tables printed in a journal article: caption, notes, credit and plain-text cells. One row per table (0191).';
