-- 0181_file_locations_step1.sql
--
-- Option B, step 1 of 4: give thesis and publication file ADDRESSES a home
-- that only the service role can read. Nothing is removed and no reader
-- changes yet; anonymous access is exactly what it was until step 4.
--
-- WHY A SEPARATE TABLE
--
-- research_reports (theses, 62 columns) and publications (56 columns) are read
-- by the public site — publications with `select *` — so a column-level grant
-- cannot withhold `file_url` / `supplementary_files` / `content_hash` /
-- `pdf_url` without breaking those reads (a `*` over a column you may not see
-- is a 42501) and without making every future `add column` a grant to
-- remember. These are storage addresses Zima serves without credentials, so
-- they move out instead:
--
--   research_report_locations  (research_report_id → research_reports, cascade)
--     file_url, supplementary_files, content_hash
--   publication_locations      (publication_id → publications, cascade)
--     pdf_url
--
-- Real foreign keys, not one polymorphic table: deleting a thesis or an article
-- removes its addresses with no cleanup code at any delete site.
--
-- WHAT THE PUBLIC SIDE GETS INSTEAD
--
-- research_reports.has_file, research_reports.has_supplementary and
-- publications.has_pdf — plain booleans, so they survive step 4 dropping the
-- address columns (a generated column would pin them). Readers move onto them
-- in step 2.
--
-- KEEPING THE TWO IN STEP DURING THE TRANSITION
--
-- Until step 3 moves the writers, the app still writes the address columns on
-- the parent rows. Two triggers per table keep everything consistent:
--   * BEFORE INSERT/UPDATE sets the has_* flags from the row's own columns;
--   * AFTER INSERT/UPDATE upserts the row's addresses into its locations row.
-- The AFTER trigger function is SECURITY DEFINER (owner rights): whoever writes
-- the parent row — the service role today — must not need any privilege on a
-- table that is closed to everyone else. Its EXECUTE is revoked from callers.
--
-- THE BACKFILL
--
-- Every existing thesis and publication gets its locations row, and its flags
-- are set. Setting flags is an UPDATE of the parent, so it fires the parent's
-- triggers; all of them were checked: the URL-permanence triggers are WHEN-
-- guarded on slug / publish state, the publish-status and journal-ref triggers
-- are no-ops when their columns do not change, and content-version capture
-- skips volatile columns (the flags are added to that list here). Only the
-- `updated_at` triggers would act — stamping every row with today's date,
-- which would rewrite sitemap lastmod for the whole collection — so exactly
-- those two are disabled for the backfill and re-enabled before commit.
-- (DISABLE TRIGGER blocks writes to the table for the transaction, not reads.)
--
-- Rollback (nothing reads these yet):
--   drop trigger … (4); drop function … (4);
--   drop table public.research_report_locations, public.publication_locations;
--   alter table public.research_reports drop column has_file, drop column has_supplementary;
--   alter table public.publications drop column has_pdf;
--   and restore capture_content_version's volatile list (0166).

set local lock_timeout = '2s';

-- ── 1. The locations tables (service role only) ────────────────────────────

create table public.research_report_locations (
  research_report_id   uuid primary key references public.research_reports (id) on delete cascade,
  file_url             text,
  supplementary_files  jsonb,
  content_hash         text,
  updated_at           timestamptz not null default now()
);

create table public.publication_locations (
  publication_id  uuid primary key references public.publications (id) on delete cascade,
  pdf_url         text,
  updated_at      timestamptz not null default now()
);

comment on table public.research_report_locations is
  'Storage addresses of a thesis (file_url, supplementary_files) and its file fingerprint. Service role only — Zima serves these without credentials. Option B step 1 (0181).';
comment on table public.publication_locations is
  'Storage address of a publication''s main PDF (pdf_url). Service role only. Option B step 1 (0181).';

alter table public.research_report_locations enable row level security;
alter table public.publication_locations     enable row level security;
revoke all on table public.research_report_locations from public, anon, authenticated;
revoke all on table public.publication_locations     from public, anon, authenticated;

-- ── 2. The public flags ────────────────────────────────────────────────────

alter table public.research_reports
  add column has_file          boolean not null default false,
  add column has_supplementary boolean not null default false;
alter table public.publications
  add column has_pdf           boolean not null default false;

comment on column public.research_reports.has_file is
  'Whether the thesis has a PDF. What public readers ask instead of file_url (0181).';
comment on column public.research_reports.has_supplementary is
  'Whether the thesis has supplementary files. What public readers ask instead of supplementary_files (0181).';
comment on column public.publications.has_pdf is
  'Whether the publication has a hosted PDF. What public readers ask instead of pdf_url (0181).';

-- ── 3. Content-version capture: the flags are derived, never content ───────
-- Same function as 0166, with three names added to volatile_cols.

create or replace function public.capture_content_version()
returns trigger
language plpgsql
as $$
declare
  volatile_cols constant text[] := array[
    'view_count', 'download_count', 'rating', 'embedding', 'updated_at',
    'updated_by', 'last_health_check',
    'featured_at', 'featured_by', 'featured_position',
    'issue_position',
    'has_file', 'has_supplementary', 'has_pdf'
  ];
  old_cmp jsonb := to_jsonb(old) - volatile_cols;
  new_cmp jsonb := to_jsonb(new) - volatile_cols;
begin
  if old_cmp = new_cmp then
    return new;
  end if;

  insert into public.content_versions
    (table_name, record_id, snapshot, changed_by, status_from, status_to)
  values (
    tg_table_name,
    old.id,
    to_jsonb(old) - 'embedding',
    nullif(to_jsonb(new) ->> 'updated_by', '')::uuid,
    to_jsonb(old) ->> 'status',
    to_jsonb(new) ->> 'status'
  );
  return new;
end;
$$;

-- ── 4. Transition triggers ─────────────────────────────────────────────────

create function public.research_reports_set_file_flags()
returns trigger
language plpgsql
as $$
begin
  new.has_file := coalesce(btrim(new.file_url), '') <> '';
  -- CASE, not AND: SQL does not promise short-circuit evaluation, and
  -- jsonb_typeof(NULL) = 'array' is NULL, which the NOT NULL flag rejects.
  new.has_supplementary := case when jsonb_typeof(new.supplementary_files) = 'array'
                                then jsonb_array_length(new.supplementary_files) > 0
                                else false end;
  return new;
end;
$$;

create function public.publications_set_file_flags()
returns trigger
language plpgsql
as $$
begin
  new.has_pdf := coalesce(btrim(new.pdf_url), '') <> '';
  return new;
end;
$$;

create function public.research_reports_sync_location()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and new.file_url            is not distinct from old.file_url
     and new.supplementary_files is not distinct from old.supplementary_files
     and new.content_hash        is not distinct from old.content_hash then
    return null;
  end if;
  insert into public.research_report_locations as l
    (research_report_id, file_url, supplementary_files, content_hash)
  values (new.id, new.file_url, new.supplementary_files, new.content_hash)
  on conflict (research_report_id) do update
    set file_url            = excluded.file_url,
        supplementary_files = excluded.supplementary_files,
        content_hash        = excluded.content_hash,
        updated_at          = now();
  return null;
end;
$$;

create function public.publications_sync_location()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.pdf_url is not distinct from old.pdf_url then
    return null;
  end if;
  insert into public.publication_locations as l (publication_id, pdf_url)
  values (new.id, new.pdf_url)
  on conflict (publication_id) do update
    set pdf_url    = excluded.pdf_url,
        updated_at = now();
  return null;
end;
$$;

revoke execute on function public.research_reports_set_file_flags() from public, anon, authenticated;
revoke execute on function public.publications_set_file_flags()     from public, anon, authenticated;
revoke execute on function public.research_reports_sync_location()  from public, anon, authenticated;
revoke execute on function public.publications_sync_location()      from public, anon, authenticated;

create trigger research_reports_set_file_flags
  before insert or update on public.research_reports
  for each row execute function public.research_reports_set_file_flags();
create trigger publications_set_file_flags
  before insert or update on public.publications
  for each row execute function public.publications_set_file_flags();
create trigger research_reports_sync_location
  after insert or update on public.research_reports
  for each row execute function public.research_reports_sync_location();
create trigger publications_sync_location
  after insert or update on public.publications
  for each row execute function public.publications_sync_location();

-- ── 5. Backfill ────────────────────────────────────────────────────────────

insert into public.research_report_locations (research_report_id, file_url, supplementary_files, content_hash)
select id, file_url, supplementary_files, content_hash from public.research_reports
on conflict (research_report_id) do nothing;

insert into public.publication_locations (publication_id, pdf_url)
select id, pdf_url from public.publications
on conflict (publication_id) do nothing;

-- Flags: an UPDATE of the parent. Only the updated_at triggers would act on a
-- flags-only change (see header), so they sit out the backfill.
alter table public.research_reports disable trigger research_reports_updated_at;
alter table public.publications     disable trigger trg_publications_updated_at;

update public.research_reports
   set has_file          = coalesce(btrim(file_url), '') <> '',
       has_supplementary = case when jsonb_typeof(supplementary_files) = 'array' then jsonb_array_length(supplementary_files) > 0 else false end
 where has_file is distinct from (coalesce(btrim(file_url), '') <> '')
    or has_supplementary is distinct from (case when jsonb_typeof(supplementary_files) = 'array' then jsonb_array_length(supplementary_files) > 0 else false end);

update public.publications
   set has_pdf = coalesce(btrim(pdf_url), '') <> ''
 where has_pdf is distinct from (coalesce(btrim(pdf_url), '') <> '');

alter table public.research_reports enable trigger research_reports_updated_at;
alter table public.publications     enable trigger trg_publications_updated_at;
