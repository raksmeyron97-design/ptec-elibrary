-- 0185_file_locations_step4.sql
--
-- Option B, step 4 of 4: the file ADDRESS columns leave the parent rows.
--
--   research_reports.file_url, .supplementary_files, .content_hash
--   publications.pdf_url
--
-- After 0181 (homes), 0182/0183 (readers) and 0184 (writers), nothing reads or
-- writes these columns: addresses live only in the service-only
-- research_report_locations / publication_locations tables, and the public
-- side has has_file / has_supplementary / has_pdf, set by those tables'
-- triggers (0184). Both parent tables are anon-readable, so this is the step
-- that actually takes the addresses out of the public schema's reach.
--
-- Also retired: 0181's parent→locations sync triggers. 0184 kept them only for
-- the deploy window in which an image of the previous build could still write
-- a parent address; that build is gone, and with the columns gone there is
-- nothing left for them to watch. Dropping content_hash also drops 0060's
-- research_reports_content_hash_key — its one-PDF-one-thesis rule is enforced
-- by research_report_locations_content_hash_key since 0184.
--
-- SAFETY CHECK. Before anything is dropped, every thesis / publication whose
-- parent row still holds an address must have a locations row. 0181 backfilled
-- one for every row and its sync trigger created one on every insert since, so
-- this should find nothing; if it does, an address exists ONLY on the parent
-- and the migration aborts rather than delete it. (A locations row whose value
-- DIFFERS from the parent is expected and not an error: since 0184 the
-- locations value is the current one and the parent value is stale.)
--
-- Views: none reads these columns (0182 and 0183 moved them); a view that did
-- would make DROP COLUMN fail rather than silently lose it, so no CASCADE.
--
-- Rollback: re-add the four columns (nullable, same types: text, jsonb, text,
-- text), copy the values back from the locations tables, recreate 0060's
-- unique index on research_reports (content_hash) where content_hash is not
-- null, and recreate 0181 §4's two sync functions and triggers. No reader or
-- writer of the current build needs them back.

set local lock_timeout = '2s';

-- ── 1. Nothing exists only on a parent row ─────────────────────────────────

do $$
declare
  orphan_theses        integer;
  orphan_publications  integer;
begin
  select count(*) into orphan_theses
    from public.research_reports r
   where (coalesce(btrim(r.file_url), '') <> ''
          or r.content_hash is not null
          or (jsonb_typeof(r.supplementary_files) = 'array'
              and jsonb_array_length(r.supplementary_files) > 0))
     and not exists (select 1 from public.research_report_locations l
                      where l.research_report_id = r.id);

  select count(*) into orphan_publications
    from public.publications p
   where coalesce(btrim(p.pdf_url), '') <> ''
     and not exists (select 1 from public.publication_locations l
                      where l.publication_id = p.id);

  if orphan_theses > 0 or orphan_publications > 0 then
    raise exception
      '0185: % thesis and % publication address(es) exist only on the parent row; not dropping',
      orphan_theses, orphan_publications;
  end if;
end
$$;

-- ── 2. The transition triggers ─────────────────────────────────────────────

drop trigger if exists research_reports_sync_location on public.research_reports;
drop trigger if exists publications_sync_location     on public.publications;
drop function if exists public.research_reports_sync_location();
drop function if exists public.publications_sync_location();

-- ── 3. The columns ─────────────────────────────────────────────────────────

drop index if exists public.research_reports_content_hash_key;

alter table public.research_reports
  drop column file_url,
  drop column supplementary_files,
  drop column content_hash;

alter table public.publications
  drop column pdf_url;
