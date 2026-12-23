-- 0192_conflicts_without_endless_retry.sql
--
-- Three functions refuse a stale page with SQLSTATE 40001: an article saved by
-- someone else since it was opened (save_publication_atomic), and an order that
-- no longer names the current set (set_featured_book_order,
-- set_issue_article_order). 40001 is serialization_failure, which means "run
-- this transaction again", and PostgREST does so, without a limit. A stale page
-- stays stale, so the request never answered and the database ran the same
-- refusal thousands of times a second.
--
-- They now raise P0001 (raise_exception), which PostgREST returns at once as
-- HTTP 400. The messages are unchanged, and the Server Actions already
-- recognise each refusal by its message, so the build that is running when this
-- is applied needs no change.
--
-- The bodies are the live definitions (pg_get_functiondef) with only the
-- errcode changed. CREATE OR REPLACE keeps the owner and the grants, so all
-- three stay service-role only.
--
-- Rule for later functions: never raise 40001 or 40P01 for a refusal
-- (lib/db/no-retryable-refusals.test.ts).
--
-- Rollback: recreate the functions from 0184, 0149 and 0166.

set local lock_timeout = '2s';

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
        errcode = 'P0001',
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

CREATE OR REPLACE FUNCTION public.set_featured_book_order(p_ids uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  featured_count integer;
  named_count    integer;
  supplied       integer := coalesce(array_length(p_ids, 1), 0);
begin
  select count(*) into featured_count from public.books where featured_at is not null;

  select count(*) into named_count
    from public.books b
   where b.featured_at is not null
     and b.id = any (p_ids);

  -- Three readings of one requirement: no book missing from the order, no
  -- book in the order that is not on the shelf, and no id listed twice.
  if featured_count <> supplied or named_count <> supplied then
    raise exception 'featured_set_changed' using errcode = 'P0001';
  end if;

  if supplied = 0 then
    return 0;
  end if;

  -- Park, then place. A single UPDATE that swaps two positions trips the
  -- unique index mid-statement (it is a plain index, so it cannot be
  -- deferred); negating first moves every live row out of the target range.
  update public.books
     set featured_position = -featured_position
   where featured_at is not null
     and featured_position > 0;

  update public.books b
     set featured_position = o.pos
    from unnest(p_ids) with ordinality as o(id, pos)
   where b.id = o.id
     and b.featured_at is not null;

  return supplied;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_issue_article_order(p_issue uuid, p_ids uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  in_issue integer;
  named    integer;
  supplied integer := coalesce(array_length(p_ids, 1), 0);
begin
  select count(*) into in_issue from public.publications where issue_id = p_issue;
  select count(distinct p.id) into named
    from public.publications p
   where p.issue_id = p_issue
     and p.id = any (p_ids);

  if in_issue <> supplied or named <> supplied then
    raise exception 'issue_set_changed' using errcode = 'P0001';
  end if;

  update public.publications p
     set issue_position = o.pos
    from unnest(p_ids) with ordinality as o(id, pos)
   where p.id = o.id
     and p.issue_id = p_issue;

  return supplied;
end;
$function$;
