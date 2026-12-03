-- 0182_views_read_file_locations.sql
--
-- Option B, step 2a: the two views that read thesis / publication file
-- ADDRESSES read them from the service-only locations tables (0181) instead of
-- the parent rows, so step 4 can drop the parent columns.
--
--   public_resource_index_health  — the staleness check hashes the address it
--     indexed (encode(digest(file_url,'sha256'),'hex')); it now takes that
--     address from research_report_locations / publication_locations. The
--     value is identical (0181's triggers keep both in step), so no record
--     reads as stale because of this change, and the digest still matches
--     sourceDigest() in TypeScript (lib/indexing/reconcile.test.ts).
--   canonical_backfill_health     — the thesis_pdf legacy count.
--
-- Each body below is the view's definition as the database holds it after
-- 0181 (pg_get_viewdef), changed only where it read an address. Both views
-- stay security_invoker and service-only; CREATE OR REPLACE keeps their
-- grants and output columns.
--
-- Rollback: re-run the definitions from 0134 (index health) and 0109
-- (backfill health) — both still valid while the parent columns exist.

set local lock_timeout = '2s';

create or replace view public.public_resource_index_health
  with (security_invoker = true) as
 WITH published AS (
         SELECT 'book'::text AS record_type,
            b.id AS record_id,
            ( SELECT f.file_url
                   FROM book_files f
                  WHERE f.book_id = b.id AND f.file_url IS NOT NULL
                  ORDER BY f.file_url
                 LIMIT 1) AS file_url
           FROM books b
          WHERE b.is_published = true
        UNION ALL
         SELECT 'research'::text,
            r.id,
            l.file_url
           FROM research_reports r
             LEFT JOIN research_report_locations l ON l.research_report_id = r.id
          WHERE r.is_published = true
        UNION ALL
         SELECT 'publication'::text,
            p.id,
            pl.pdf_url
           FROM publications p
             LEFT JOIN publication_locations pl ON pl.publication_id = p.id
          WHERE p.is_published = true
        ), joined AS (
         SELECT p.record_type,
            s.record_id AS state_id,
            s.status,
            s.failure_kind,
            s.pages,
            s.chunks,
            s.status = 'indexed'::text AND s.source_digest IS NOT NULL AND p.file_url IS NOT NULL AND s.source_digest IS DISTINCT FROM encode(digest(p.file_url, 'sha256'::text), 'hex'::text) AS is_stale
           FROM published p
             LEFT JOIN resource_index_state s ON s.record_type = p.record_type AND s.record_id = p.record_id
        )
 SELECT record_type,
    count(*) AS published,
    count(*) FILTER (WHERE status = 'indexed'::text AND NOT is_stale) AS indexed,
    count(*) FILTER (WHERE status = 'indexed'::text AND is_stale) AS stale,
    count(*) FILTER (WHERE status = 'no_text_layer'::text) AS no_text_layer,
    count(*) FILTER (WHERE status = 'unfetchable'::text) AS unfetchable,
    count(*) FILTER (WHERE status = 'failed'::text) AS failed,
    count(*) FILTER (WHERE status = 'running'::text) AS running,
    count(*) FILTER (WHERE state_id IS NULL) AS never_attempted,
    count(*) FILTER (WHERE failure_kind = 'transient'::text) AS failed_transient,
    count(*) FILTER (WHERE failure_kind = 'permanent'::text) AS failed_permanent,
    count(*) FILTER (WHERE failure_kind = 'config'::text) AS failed_config,
    COALESCE(sum(pages) FILTER (WHERE status = 'indexed'::text), 0::bigint) AS total_pages,
    COALESCE(sum(chunks) FILTER (WHERE status = 'indexed'::text), 0::bigint) AS total_chunks
   FROM joined
  GROUP BY record_type;

create or replace view public.canonical_backfill_health
  with (security_invoker = true) as
 SELECT 'book_authors'::text AS domain,
    ( SELECT count(*) AS count
           FROM books
          WHERE books.author_id IS NOT NULL) AS legacy_count,
    ( SELECT count(DISTINCT resource_contributors.resource_id) AS count
           FROM resource_contributors
          WHERE resource_contributors.resource_type = 'book'::text AND resource_contributors.role = 'author'::text) AS canonical_count
UNION ALL
 SELECT 'publication_authorships'::text AS domain,
    ( SELECT count(*) AS count
           FROM publication_authorships) AS legacy_count,
    ( SELECT count(*) AS count
           FROM resource_contributors
          WHERE resource_contributors.resource_type = 'publication'::text AND resource_contributors.role = 'author'::text) AS canonical_count
UNION ALL
 SELECT 'thesis_with_authors'::text AS domain,
    ( SELECT count(*) AS count
           FROM research_reports
          WHERE COALESCE(btrim(research_reports.author_names), ''::text) <> ''::text) AS legacy_count,
    ( SELECT count(DISTINCT resource_contributors.resource_id) AS count
           FROM resource_contributors
          WHERE resource_contributors.resource_type = 'thesis'::text AND resource_contributors.role = 'author'::text) AS canonical_count
UNION ALL
 SELECT 'book_files'::text AS domain,
    ( SELECT count(*) AS count
           FROM book_files
          WHERE COALESCE(btrim(book_files.file_url), ''::text) <> ''::text) AS legacy_count,
    ( SELECT count(*) AS count
           FROM resource_files
          WHERE resource_files.resource_type = 'book'::text AND resource_files.legacy_book_file_id IS NOT NULL) AS canonical_count
UNION ALL
 SELECT 'publication_files'::text AS domain,
    ( SELECT count(*) AS count
           FROM publication_files
          WHERE COALESCE(btrim(publication_files.file_url), ''::text) <> ''::text) AS legacy_count,
    ( SELECT count(*) AS count
           FROM resource_files
          WHERE resource_files.resource_type = 'publication'::text AND resource_files.legacy_publication_file_id IS NOT NULL) AS canonical_count
UNION ALL
 SELECT 'thesis_pdf'::text AS domain,
    ( SELECT count(*) AS count
           FROM research_report_locations
          WHERE COALESCE(btrim(research_report_locations.file_url), ''::text) <> ''::text) AS legacy_count,
    ( SELECT count(*) AS count
           FROM resource_files
          WHERE resource_files.resource_type = 'thesis'::text AND resource_files.file_role = 'primary_pdf'::text) AS canonical_count
UNION ALL
 SELECT 'book_categories'::text AS domain,
    ( SELECT count(*) AS count
           FROM books
          WHERE books.category_id IS NOT NULL) AS legacy_count,
    ( SELECT count(DISTINCT resource_subjects.resource_id) AS count
           FROM resource_subjects
          WHERE resource_subjects.resource_type = 'book'::text) AS canonical_count
UNION ALL
 SELECT 'publications_with_refs'::text AS domain,
    ( SELECT count(*) AS count
           FROM publications
          WHERE jsonb_array_length(
                CASE
                    WHEN jsonb_typeof(COALESCE(publications."references", '[]'::jsonb)) = 'array'::text THEN publications."references"
                    ELSE '[]'::jsonb
                END) > 0) AS legacy_count,
    ( SELECT count(DISTINCT resource_references.resource_id) AS count
           FROM resource_references
          WHERE resource_references.resource_type = 'publication'::text) AS canonical_count;
