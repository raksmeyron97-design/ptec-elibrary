-- 0184_file_locations_step3.sql
--
-- Option B, step 3 of 4: WRITERS move to the locations tables, and the public
-- has_* flags follow the locations tables instead of the parent columns.
--
-- After this, nothing writes research_reports.file_url / supplementary_files /
-- content_hash or publications.pdf_url:
--   * the app's thesis and publication actions write addresses through
--     lib/files/locations.ts (setThesisLocation / setPublicationPdfUrl);
--   * save_publication_atomic writes publication_locations in the same
--     transaction instead of publications.pdf_url (recreated below from its
--     live definition — pg_get_functiondef — with only those writes changed).
--
-- FLAGS. 0181 set has_file / has_supplementary / has_pdf with a BEFORE trigger
-- on the PARENT, from the parent's own address columns. Those columns are now
-- stale by design (step 4 drops them), so that trigger would recompute the
-- flags from a stale value on every unrelated edit. It is retired, and the
-- flags are set instead by a trigger on the LOCATIONS table, which is where an
-- address now changes.
--
-- KEPT until step 4: 0181's parent→locations sync triggers. They fire only when
-- a parent address column changes, which nothing does any more — except an
-- image still running the previous build during the seconds between this
-- migration and the new image rolling. If that build writes a parent address,
-- the sync carries it into the locations table, whose trigger then sets the
-- flags, so the window cannot leave the two disagreeing.
--
-- Rollback: FIRST copy the locations tables back onto the parent columns
-- (update research_reports / publications … from the locations tables), since
-- addresses written after this migration exist only there and a restored
-- parent trigger would recompute the flags from the stale parent values. Then
-- recreate 0181's two flag triggers and save_publication_atomic from 0167, and
-- drop the two locations flag triggers and research_report_locations_content_hash_key.

set local lock_timeout = '2s';

-- ── 1. Flags follow the locations tables ───────────────────────────────────

create function public.research_report_locations_set_flags()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id       uuid;
  v_has_file boolean;
  v_has_supp boolean;
begin
  if tg_op = 'DELETE' then
    v_id := old.research_report_id;
    v_has_file := false;
    v_has_supp := false;
  else
    v_id := new.research_report_id;
    v_has_file := coalesce(btrim(new.file_url), '') <> '';
    -- CASE, not AND (see 0181).
    v_has_supp := case when jsonb_typeof(new.supplementary_files) = 'array'
                       then jsonb_array_length(new.supplementary_files) > 0
                       else false end;
  end if;
  -- Only when a flag actually changes, so an address write that does not
  -- change presence does not touch the thesis row (or its updated_at).
  update public.research_reports
     set has_file = v_has_file,
         has_supplementary = v_has_supp
   where id = v_id
     and (has_file is distinct from v_has_file or has_supplementary is distinct from v_has_supp);
  return null;
end;
$$;

create function public.publication_locations_set_flags()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id      uuid;
  v_has_pdf boolean;
begin
  if tg_op = 'DELETE' then
    v_id := old.publication_id;
    v_has_pdf := false;
  else
    v_id := new.publication_id;
    v_has_pdf := coalesce(btrim(new.pdf_url), '') <> '';
  end if;
  update public.publications
     set has_pdf = v_has_pdf
   where id = v_id
     and has_pdf is distinct from v_has_pdf;
  return null;
end;
$$;

revoke execute on function public.research_report_locations_set_flags() from public, anon, authenticated;
revoke execute on function public.publication_locations_set_flags()     from public, anon, authenticated;

create trigger research_report_locations_set_flags
  after insert or update or delete on public.research_report_locations
  for each row execute function public.research_report_locations_set_flags();
create trigger publication_locations_set_flags
  after insert or update or delete on public.publication_locations
  for each row execute function public.publication_locations_set_flags();

-- ── 2. Retire the parent-side flag triggers (0181) ─────────────────────────

drop trigger if exists research_reports_set_file_flags on public.research_reports;
drop trigger if exists publications_set_file_flags     on public.publications;
drop function if exists public.research_reports_set_file_flags();
drop function if exists public.publications_set_file_flags();

-- ── 2b. The duplicate-PDF backstop moves with the hash ─────────────────────
--
-- 0060's partial unique index research_reports_content_hash_key is the race
-- backstop behind the upload route's duplicate check: one PDF, one thesis.
-- From here the hash is written to research_report_locations only, so without
-- the same index there the backstop would silently stop applying. The
-- locations rows were backfilled from (and, until now, synced from) a column
-- that index already kept unique, so this cannot meet an existing duplicate.
-- 0060's index stays until step 4 drops the column with it.

create unique index if not exists research_report_locations_content_hash_key
  on public.research_report_locations (content_hash)
  where content_hash is not null;

-- ── 3. The atomic publication save writes the locations table ──────────────

CREATE OR REPLACE FUNCTION public.save_publication_atomic(p_publication jsonb, p_authorships jsonb DEFAULT '[]'::jsonb, p_files jsonb DEFAULT '[]'::jsonb, p_publication_id uuid DEFAULT NULL::uuid, p_expected_revision bigint DEFAULT NULL::bigint, p_actor_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_id                uuid;
  v_current_revision  bigint;
  v_revision          bigint;
  v_updated_at        timestamptz;
  v_slug              text;
  v_title             text;
  v_keywords          text[];
  v_subjects          text[];
  v_learning_outcomes text[];
  v_references        jsonb;
  v_table_of_contents jsonb;
  v_faqs              jsonb;
begin
  if p_publication is null or jsonb_typeof(p_publication) <> 'object' then
    raise exception using
      errcode = '22023',
      message = 'publication_payload_must_be_an_object';
  end if;

  if p_publication ?| array[
    'id', 'is_published', 'published_at', 'view_count', 'download_count',
    'embedding', 'created_by', 'created_at', 'updated_at', 'content_revision'
  ] then
    raise exception using
      errcode = '22023',
      message = 'publication_payload_contains_server_owned_fields';
  end if;

  if p_authorships is null or jsonb_typeof(p_authorships) <> 'array' then
    raise exception using errcode = '22023', message = 'authorships_must_be_an_array';
  end if;
  if p_files is null or jsonb_typeof(p_files) <> 'array' then
    raise exception using errcode = '22023', message = 'files_must_be_an_array';
  end if;
  if jsonb_array_length(p_authorships) > 100 then
    raise exception using errcode = '22023', message = 'too_many_publication_authorships';
  end if;
  if jsonb_array_length(p_files) > 100 then
    raise exception using errcode = '22023', message = 'too_many_publication_files';
  end if;

  if p_publication ? 'keywords'
     and jsonb_typeof(p_publication -> 'keywords') <> 'array' then
    raise exception using errcode = '22023', message = 'publication_keywords_must_be_an_array';
  end if;
  if p_publication ? 'subjects'
     and jsonb_typeof(p_publication -> 'subjects') <> 'array' then
    raise exception using errcode = '22023', message = 'publication_subjects_must_be_an_array';
  end if;
  if p_publication ? 'learning_outcomes'
     and jsonb_typeof(p_publication -> 'learning_outcomes') <> 'array' then
    raise exception using errcode = '22023', message = 'publication_learning_outcomes_must_be_an_array';
  end if;
  if p_publication ? 'references'
     and jsonb_typeof(p_publication -> 'references') <> 'array' then
    raise exception using errcode = '22023', message = 'publication_references_must_be_an_array';
  end if;
  if p_publication ? 'table_of_contents'
     and jsonb_typeof(p_publication -> 'table_of_contents') <> 'array' then
    raise exception using errcode = '22023', message = 'publication_table_of_contents_must_be_an_array';
  end if;
  if p_publication ? 'faqs'
     and jsonb_typeof(p_publication -> 'faqs') <> 'array' then
    raise exception using errcode = '22023', message = 'publication_faqs_must_be_an_array';
  end if;

  v_slug := btrim(coalesce(p_publication ->> 'slug', ''));
  v_title := btrim(coalesce(p_publication ->> 'title', ''));
  if v_slug = '' then
    raise exception using errcode = '23502', message = 'publication_slug_is_required';
  end if;
  if v_title = '' then
    raise exception using errcode = '23502', message = 'publication_title_is_required';
  end if;

  select coalesce(array_agg(value order by ordinal), '{}'::text[])
    into v_keywords
  from jsonb_array_elements_text(
    case when jsonb_typeof(p_publication -> 'keywords') = 'array'
      then p_publication -> 'keywords' else '[]'::jsonb end
  ) with ordinality as items(value, ordinal);

  select coalesce(array_agg(value order by ordinal), '{}'::text[])
    into v_subjects
  from jsonb_array_elements_text(
    case when jsonb_typeof(p_publication -> 'subjects') = 'array'
      then p_publication -> 'subjects' else '[]'::jsonb end
  ) with ordinality as items(value, ordinal);

  select coalesce(array_agg(value order by ordinal), '{}'::text[])
    into v_learning_outcomes
  from jsonb_array_elements_text(
    case when jsonb_typeof(p_publication -> 'learning_outcomes') = 'array'
      then p_publication -> 'learning_outcomes' else '[]'::jsonb end
  ) with ordinality as items(value, ordinal);

  v_references := case when jsonb_typeof(p_publication -> 'references') = 'array'
    then p_publication -> 'references' else '[]'::jsonb end;
  v_table_of_contents := case when jsonb_typeof(p_publication -> 'table_of_contents') = 'array'
    then p_publication -> 'table_of_contents' else '[]'::jsonb end;
  v_faqs := case when jsonb_typeof(p_publication -> 'faqs') = 'array'
    then p_publication -> 'faqs' else '[]'::jsonb end;

  if jsonb_array_length(v_references) > 250 then
    raise exception using errcode = '22023', message = 'too_many_publication_references';
  end if;

  -- Validate relationship object shapes before changing any row. Cast/FK/PK
  -- failures below also roll the entire function invocation back atomically.
  if exists (
    select 1
    from jsonb_array_elements(p_authorships) as rows(item)
    where jsonb_typeof(item) <> 'object'
       or nullif(btrim(item ->> 'author_id'), '') is null
       or (item ? 'affiliation_ids' and jsonb_typeof(item -> 'affiliation_ids') <> 'array')
  ) then
    raise exception using errcode = '22023', message = 'invalid_publication_authorship';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_files) as rows(item)
    where jsonb_typeof(item) <> 'object'
       or nullif(btrim(item ->> 'label'), '') is null
       or nullif(btrim(item ->> 'file_url'), '') is null
  ) then
    raise exception using errcode = '22023', message = 'invalid_publication_file';
  end if;

  if p_publication_id is null then
    if p_expected_revision is not null and p_expected_revision <> 0 then
      raise exception using errcode = '22023', message = 'new_publication_expected_revision_must_be_zero';
    end if;

    insert into public.publications (
      slug, title, title_km, article_type, journal_name, volume, issue_no,
      page_start, page_end, article_no, doi, publication_date, abstract,
      abstract_km, keywords, publisher, isbn, subjects, table_of_contents,
      learning_outcomes, faqs, license, copyright, language, cover_url,
      source_url, "references", allow_download, download_disabled_reason,
      created_by, content_revision
    ) values (
      v_slug,
      v_title,
      nullif(btrim(p_publication ->> 'title_km'), ''),
      coalesce(nullif(btrim(p_publication ->> 'article_type'), ''), 'article'),
      nullif(btrim(p_publication ->> 'journal_name'), ''),
      nullif(btrim(p_publication ->> 'volume'), ''),
      nullif(btrim(p_publication ->> 'issue_no'), ''),
      nullif(btrim(p_publication ->> 'page_start'), ''),
      nullif(btrim(p_publication ->> 'page_end'), ''),
      nullif(btrim(p_publication ->> 'article_no'), ''),
      nullif(btrim(p_publication ->> 'doi'), ''),
      nullif(p_publication ->> 'publication_date', '')::date,
      nullif(btrim(p_publication ->> 'abstract'), ''),
      nullif(btrim(p_publication ->> 'abstract_km'), ''),
      v_keywords,
      nullif(btrim(p_publication ->> 'publisher'), ''),
      nullif(btrim(p_publication ->> 'isbn'), ''),
      v_subjects,
      v_table_of_contents,
      v_learning_outcomes,
      v_faqs,
      nullif(btrim(p_publication ->> 'license'), ''),
      nullif(btrim(p_publication ->> 'copyright'), ''),
      coalesce(nullif(btrim(p_publication ->> 'language'), ''), 'en'),
      nullif(btrim(p_publication ->> 'cover_url'), ''),
      nullif(btrim(p_publication ->> 'source_url'), ''),
      v_references,
      -- Absent key => column default (true). A record saved by an older client
      -- must not have its download policy silently reset.
      coalesce((p_publication ->> 'allow_download')::boolean, true),
      nullif(btrim(p_publication ->> 'download_disabled_reason'), ''),
      p_actor_id,
      1
    )
    returning id, content_revision, updated_at
      into v_id, v_revision, v_updated_at;
  else
    if p_expected_revision is null or p_expected_revision < 1 then
      raise exception using errcode = '22023', message = 'expected_publication_revision_is_required';
    end if;

    select content_revision
      into v_current_revision
    from public.publications
    where id = p_publication_id
    for update;

    if not found then
      raise exception using errcode = 'P0002', message = 'publication_not_found';
    end if;
    if v_current_revision <> p_expected_revision then
      raise exception using
        errcode = '40001',
        message = 'publication_revision_conflict',
        detail = format('expected=%s current=%s', p_expected_revision, v_current_revision);
    end if;

    update public.publications
    set slug = v_slug,
        title = v_title,
        title_km = nullif(btrim(p_publication ->> 'title_km'), ''),
        article_type = coalesce(nullif(btrim(p_publication ->> 'article_type'), ''), 'article'),
        journal_name = nullif(btrim(p_publication ->> 'journal_name'), ''),
        volume = nullif(btrim(p_publication ->> 'volume'), ''),
        issue_no = nullif(btrim(p_publication ->> 'issue_no'), ''),
        page_start = nullif(btrim(p_publication ->> 'page_start'), ''),
        page_end = nullif(btrim(p_publication ->> 'page_end'), ''),
        article_no = nullif(btrim(p_publication ->> 'article_no'), ''),
        doi = nullif(btrim(p_publication ->> 'doi'), ''),
        publication_date = nullif(p_publication ->> 'publication_date', '')::date,
        abstract = nullif(btrim(p_publication ->> 'abstract'), ''),
        abstract_km = nullif(btrim(p_publication ->> 'abstract_km'), ''),
        keywords = v_keywords,
        publisher = nullif(btrim(p_publication ->> 'publisher'), ''),
        isbn = nullif(btrim(p_publication ->> 'isbn'), ''),
        subjects = v_subjects,
        table_of_contents = v_table_of_contents,
        learning_outcomes = v_learning_outcomes,
        faqs = v_faqs,
        license = nullif(btrim(p_publication ->> 'license'), ''),
        copyright = nullif(btrim(p_publication ->> 'copyright'), ''),
        language = coalesce(nullif(btrim(p_publication ->> 'language'), ''), 'en'),
        cover_url = nullif(btrim(p_publication ->> 'cover_url'), ''),
        -- Only when the payload carries it: a caller that does not know the
        -- 0167 column must not erase it.
        source_url = case when p_publication ? 'source_url'
          then nullif(btrim(p_publication ->> 'source_url'), '')
          else source_url end,
        -- coalesce to the CURRENT value, not to true: a client that does not
        -- send the key (an older build, or the recovery-draft path) must leave
        -- the librarian's setting exactly as it found it.
        allow_download = coalesce(
          (p_publication ->> 'allow_download')::boolean,
          publications.allow_download
        ),
        download_disabled_reason = case
          when p_publication ? 'download_disabled_reason'
            then nullif(btrim(p_publication ->> 'download_disabled_reason'), '')
          else publications.download_disabled_reason
        end,
        "references" = v_references,
        content_revision = v_current_revision + 1
    where id = p_publication_id
    returning id, content_revision, updated_at
      into v_id, v_revision, v_updated_at;
  end if;

  -- 0184 (option B, step 3): the hosted PDF's address lives in the service-only
  -- locations table, written in this same transaction. Same semantics as the
  -- column it replaces: the payload's pdf_url, blank meaning none.
  insert into public.publication_locations (publication_id, pdf_url)
  values (v_id, nullif(btrim(p_publication ->> 'pdf_url'), ''))
  on conflict (publication_id) do update
    set pdf_url    = excluded.pdf_url,
        updated_at = now();

  delete from public.publication_authorships where publication_id = v_id;
  insert into public.publication_authorships (
    publication_id, author_id, author_order, is_corresponding, affiliation_ids
  )
  select
    v_id,
    (item ->> 'author_id')::uuid,
    coalesce(nullif(item ->> 'author_order', '')::integer, ordinal::integer),
    coalesce(nullif(item ->> 'is_corresponding', '')::boolean, false),
    array(
      select affiliation_id::uuid
      from jsonb_array_elements_text(
        case when jsonb_typeof(item -> 'affiliation_ids') = 'array'
          then item -> 'affiliation_ids' else '[]'::jsonb end
      ) as affiliations(affiliation_id)
    )
  from jsonb_array_elements(p_authorships) with ordinality as rows(item, ordinal);

  delete from public.publication_files where publication_id = v_id;
  insert into public.publication_files (
    publication_id, label, file_url, file_type, size_bytes, sort_order
  )
  select
    v_id,
    btrim(item ->> 'label'),
    btrim(item ->> 'file_url'),
    nullif(btrim(item ->> 'file_type'), ''),
    nullif(item ->> 'size_bytes', '')::bigint,
    coalesce(nullif(item ->> 'sort_order', '')::integer, ordinal::integer - 1)
  from jsonb_array_elements(p_files) with ordinality as rows(item, ordinal);

  return jsonb_build_object(
    'id', v_id,
    'revision', v_revision,
    'updated_at', v_updated_at
  );
end;
$function$;
