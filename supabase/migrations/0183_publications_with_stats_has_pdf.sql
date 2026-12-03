-- 0183_publications_with_stats_has_pdf.sql
--
-- Option B, step 2b: publications_with_stats stops exposing the hosted PDF's
-- storage address and exposes has_pdf (0181) instead.
--
-- The view is anon-readable (the public search reads it) and carried
-- `pdf_url` — an address Zima serves without credentials — alongside the
-- publications table itself. Its column list was expanded from `p.*` when it
-- was created, so it never picked up 0181's has_pdf either.
--
-- A view's columns cannot be removed by CREATE OR REPLACE, so it is dropped
-- and recreated in this one transaction (nothing depends on it). The body is
-- the view's definition as the database holds it (pg_get_viewdef), with
-- `pdf_url` replaced by `has_pdf` and nothing else changed.
--
-- Grants: the old view held every privilege for anon and authenticated
-- (Supabase default privileges — INSERT/UPDATE/DELETE included, on what is an
-- auto-updatable single-table view; RLS on publications refused the writes).
-- It is recreated with exactly SELECT for them.
--
-- This must deploy with the code that reads has_pdf from it
-- (lib/search/native-search.ts); the box applies migrations immediately before
-- rolling that image.
--
-- Rollback: drop the view and recreate it from 0167 (still valid while
-- publications.pdf_url exists), with its original grants.

set local lock_timeout = '2s';

drop view public.publications_with_stats;

create view public.publications_with_stats
  with (security_invoker = true) as
 SELECT id,
    slug,
    title,
    title_km,
    article_type,
    journal_name,
    volume,
    issue_no,
    page_start,
    page_end,
    article_no,
    doi,
    publication_date,
    abstract,
    abstract_km,
    keywords,
    license,
    copyright,
    language,
    cover_url,
    has_pdf,
    "references",
    is_published,
    published_at,
    view_count,
    download_count,
    embedding,
    created_by,
    created_at,
    updated_at,
    publisher,
    isbn,
    subjects,
    table_of_contents,
    learning_outcomes,
    faqs,
    content_revision,
    updated_by,
    issn,
    metadata_verified,
    metadata_verified_at,
    metadata_verified_by,
    metadata_source,
    fulltext_redistributable,
    rights_source,
    organization_id,
    seo_title,
    seo_description,
    og_image,
    allow_download,
    download_disabled_reason,
    journal_id,
    volume_id,
    issue_id,
    issue_position,
    source_url,
    ( SELECT string_agg(pa.full_name, ', '::text ORDER BY pas.author_order) AS string_agg
           FROM publication_authorships pas
             JOIN publication_authors pa ON pa.id = pas.author_id
          WHERE pas.publication_id = p.id) AS author_names
   FROM publications p;

revoke all on table public.publications_with_stats from public, anon, authenticated;
grant select on table public.publications_with_stats to anon, authenticated;
