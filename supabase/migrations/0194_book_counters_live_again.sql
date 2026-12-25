-- 0194_book_counters_live_again.sql
--
-- MAKE THE BOOK COUNTERS MOVE ON THE LIVE DATABASE.
--
-- The app calls increment_view_count(row_id) and increment_download_count(row_id),
-- the names the initial schema declares. The live database declared both with
-- `book_id` instead (drift from before the migration chain was squashed), and
-- PostgREST finds a function BY ARGUMENT NAME, so every call answered:
--
--   Could not find the function public.increment_view_count(row_id)
--   in the schema cache
--
-- 0155 repaired the past but left the functions alone ("no function"), so the
-- numbers stood still again from the day it ran. Read on 2026-12-25: 2,045
-- views and 196 downloads in books, against 22,611 and 3,591 logged in 30 days.
--
-- WHAT THIS DOES
--
--   1. Recreates both functions with `row_id`. An argument cannot be renamed by
--      CREATE OR REPLACE, so each is dropped first. The signature (uuid) is the
--      same under both names, so this also works on a database without the drift.
--   2. Lets only service_role run them. EXECUTE was open to anon, and the live
--      increment_download_count was SECURITY DEFINER: anyone holding the public
--      key could raise a book's download number. Both callers are service-role.
--   3. Stops a counter from touching books.updated_at. A reader opening a book
--      is not an edit, and a working counter would otherwise mark every viewed
--      book as just updated.
--   4. Replays the logs again with the rule of 0155: one event per reader per
--      rolling 24 hours, unidentified rows skipped, a counter only ever raised.
--      Running it twice changes nothing.
--
-- Rollback: none needed for the numbers (they are what the logs prove).
--   create or replace trigger books_set_updated_at before update on public.books
--     for each row execute function public.set_updated_at();
--   drop function if exists public.books_touch_updated_at();

set local lock_timeout = '10s';

-- ── 1 and 2. The functions ──────────────────────────────────────────────────

drop function if exists public.increment_view_count(uuid);
create function public.increment_view_count(row_id uuid)
returns void
language sql
set search_path = ''
as $$
  update public.books set view_count = coalesce(view_count, 0) + 1 where id = row_id;
$$;

drop function if exists public.increment_download_count(uuid);
create function public.increment_download_count(row_id uuid)
returns void
language sql
set search_path = ''
as $$
  update public.books set download_count = coalesce(download_count, 0) + 1 where id = row_id;
  update public.book_files set download_count = coalesce(download_count, 0) + 1 where book_id = row_id;
$$;

revoke all on function public.increment_view_count(uuid) from public, anon, authenticated;
revoke all on function public.increment_download_count(uuid) from public, anon, authenticated;
grant execute on function public.increment_view_count(uuid) to service_role;
grant execute on function public.increment_download_count(uuid) to service_role;

-- ── 3. A counter is not an edit ─────────────────────────────────────────────

create or replace function public.books_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  counters constant text[] := array['view_count', 'download_count'];
begin
  if to_jsonb(new) - counters is distinct from to_jsonb(old) - counters then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

create or replace trigger books_set_updated_at
  before update on public.books
  for each row execute function public.books_touch_updated_at();

-- ── 4. Replay the logs (the rule of 0155) ───────────────────────────────────

do $$
declare
  r          record;
  book       uuid;
  viewer     text;
  last_at    timestamptz;
  views      jsonb := '{}';
  downloads  jsonb := '{}';
  running    bigint := 0;
begin
  for r in
    select l.content_id, coalesce(l.user_id::text, 'session:' || l.session_hash) as who, l.viewed_at as at
      from public.view_logs l
     where l.content_type = 'book'
       and l.viewed_at is not null
       and (l.user_id is not null or l.session_hash is not null)
     order by 1, 2, 3
  loop
    if book is distinct from r.content_id then
      if book is not null then views := views || jsonb_build_object(book::text, running); end if;
      book := r.content_id; viewer := null; running := 0;
    end if;
    if viewer is distinct from r.who then viewer := r.who; last_at := null; end if;
    if last_at is null or r.at >= last_at + interval '24 hours' then
      running := running + 1; last_at := r.at;
    end if;
  end loop;
  if book is not null then views := views || jsonb_build_object(book::text, running); end if;

  book := null; viewer := null; running := 0;
  for r in
    select l.content_id, l.user_id::text as who, l.downloaded_at as at
      from public.download_logs l
     where l.content_type = 'book'
       and l.content_id is not null
       and l.user_id is not null
       and l.downloaded_at is not null
     order by 1, 2, 3
  loop
    if book is distinct from r.content_id then
      if book is not null then downloads := downloads || jsonb_build_object(book::text, running); end if;
      book := r.content_id; viewer := null; running := 0;
    end if;
    if viewer is distinct from r.who then viewer := r.who; last_at := null; end if;
    if last_at is null or r.at >= last_at + interval '24 hours' then
      running := running + 1; last_at := r.at;
    end if;
  end loop;
  if book is not null then downloads := downloads || jsonb_build_object(book::text, running); end if;

  update public.books b
     set view_count     = greatest(coalesce(b.view_count, 0),     coalesce((views     ->> b.id::text)::bigint, 0)),
         download_count = greatest(coalesce(b.download_count, 0), coalesce((downloads ->> b.id::text)::bigint, 0))
   where (views     ->> b.id::text)::bigint > coalesce(b.view_count, 0)
      or (downloads ->> b.id::text)::bigint > coalesce(b.download_count, 0);
end;
$$;

-- PostgREST keeps its own list of functions; tell it to read them again.
notify pgrst, 'reload schema';
