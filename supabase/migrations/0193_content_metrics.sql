-- 0193_content_metrics.sql
--
-- The data behind "how is this book read" (docs/CONTENT-METRICS.md): one row
-- per record per day, and which records the same readers opened. No page reads
-- these tables yet; they start filling now because nothing recorded later can
-- be recovered for an earlier day.
--
-- WHY A NEW DAILY TABLE beside daily_content_views (0072). That one counts
-- EVERY view, repeats included, by trigger. A page that says "one person counts
-- once a day" cannot be drawn from it, and a trigger cannot know whether it is
-- looking at a repeat without reading the log back. This one is computed from
-- the logs once a night, so the rule lives in one query.
--
--   viewers       distinct people that day: the account when signed in, else
--                 the daily session hash (0090), else the row itself for rows
--                 older than both.
--   by_*          the same viewers, split by how their FIRST view that day
--                 arrived. Keys are closed lists or a two-letter country code;
--                 a viewer with nothing recorded is absent, never "unknown", so
--                 sum(by_country) < viewers means "not recorded for the rest".
--
-- The day is Asia/Phnom_Penh, like every other daily table. The session hash
-- rotates at 00:00 UTC = 07:00 in Phnom Penh, so an anonymous reader who comes
-- back across that hour counts twice that day.
--
-- Two new columns on view_logs: a country (Cloudflare's two-letter code) and a
-- device class (phone / tablet / computer). Never an address, a city, a
-- User-Agent or a model. VIEW_AUDIENCE=off stops writing both.
--
-- Additive. Nothing is deleted and no existing reader changes.
--
-- Rollback:
--   drop function if exists public.refresh_content_co_readers(integer, integer);
--   drop function if exists public.refresh_content_daily_metrics(date, date);
--   drop table if exists public.content_co_readers;
--   drop table if exists public.content_daily_metrics;
--   alter table public.view_logs drop column if exists country,
--     drop column if exists device;

set local lock_timeout = '10s';

-- ── 1. What a view may say about its reader ─────────────────────────────────
-- NOT VALID then VALIDATE, for the same reason as 0173: view_logs is large and
-- a plain ADD CONSTRAINT holds its lock for the whole scan.

alter table public.view_logs add column if not exists country text;
alter table public.view_logs add column if not exists device text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'view_logs_country_check' and conrelid = 'public.view_logs'::regclass
  ) then
    alter table public.view_logs
      add constraint view_logs_country_check check (country ~ '^[A-Z]{2}$') not valid;
  end if;
  if not exists (
    select 1 from pg_constraint
     where conname = 'view_logs_device_check' and conrelid = 'public.view_logs'::regclass
  ) then
    alter table public.view_logs
      add constraint view_logs_device_check
      check (device in ('phone', 'tablet', 'computer')) not valid;
  end if;
end $$;

alter table public.view_logs validate constraint view_logs_country_check;
alter table public.view_logs validate constraint view_logs_device_check;

-- ── 2. One row per record per day ───────────────────────────────────────────

create table if not exists public.content_daily_metrics (
  content_type text        not null check (content_type in ('book', 'research_report', 'publication')),
  content_id   uuid        not null,
  date         date        not null,
  viewers      integer     not null default 0,
  views        integer     not null default 0,
  reader_opens integer     not null default 0,
  downloads    integer     not null default 0,
  by_entry     jsonb       not null default '{}'::jsonb,
  by_country   jsonb       not null default '{}'::jsonb,
  by_device    jsonb       not null default '{}'::jsonb,
  by_locale    jsonb       not null default '{}'::jsonb,
  refreshed_at timestamptz not null default now(),
  primary key (content_type, content_id, date)
);
create index if not exists content_daily_metrics_date_idx
  on public.content_daily_metrics (date);

alter table public.content_daily_metrics enable row level security;
revoke all on table public.content_daily_metrics from public, anon, authenticated;
grant select, insert, update, delete on table public.content_daily_metrics to service_role;

-- ── 3. Records opened by the same readers ───────────────────────────────────
-- Counts only. A pair is stored only from p_min_readers readers up, so a row
-- can never say what one person read.

create table if not exists public.content_co_readers (
  content_type text        not null check (content_type in ('book', 'research_report', 'publication')),
  content_id   uuid        not null,
  other_type   text        not null check (other_type in ('book', 'research_report', 'publication')),
  other_id     uuid        not null,
  readers      integer     not null check (readers > 0),
  refreshed_at timestamptz not null default now(),
  primary key (content_type, content_id, other_type, other_id)
);

alter table public.content_co_readers enable row level security;
revoke all on table public.content_co_readers from public, anon, authenticated;
grant select, insert, update, delete on table public.content_co_readers to service_role;

-- ── 4. The nightly computation ──────────────────────────────────────────────
-- Recomputes whole days and overwrites them, so running it twice, or after a
-- missed night, gives the same answer. A day with no log rows left is not
-- touched: once raw logs older than a year are reduced (docs/DATA-GOVERNANCE.md
-- §2) these rows ARE the history, so never call it for days already reduced.

create or replace function public.refresh_content_daily_metrics(p_from date, p_to date)
returns integer
language plpgsql
set search_path = public
as $$
declare
  v_from timestamptz := p_from::timestamp at time zone 'Asia/Phnom_Penh';
  v_to   timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Phnom_Penh';
  v_rows integer;
begin
  with v as (
    select content_type, content_id,
           (viewed_at at time zone 'Asia/Phnom_Penh')::date as day,
           coalesce(user_id::text, session_hash, id::text) as viewer,
           viewed_at, id, entry_class, country, device,
           case when locale in ('en', 'km') then locale end as locale
      from public.view_logs
     where viewed_at >= v_from and viewed_at < v_to
       and content_type in ('book', 'research_report', 'publication')
  ),
  totals as (
    select content_type, content_id, day, count(*)::int as views
      from v group by 1, 2, 3
  ),
  firsts as (
    select distinct on (content_type, content_id, day, viewer) *
      from v
     order by content_type, content_id, day, viewer, viewed_at, id
  ),
  people as (
    select content_type, content_id, day, count(*)::int as viewers
      from firsts group by 1, 2, 3
  ),
  split as (
    select f.content_type, f.content_id, f.day, d.dim, d.val, count(*)::int as n
      from firsts f
     cross join lateral (values
        ('entry', f.entry_class), ('country', f.country),
        ('device', f.device), ('locale', f.locale)
      ) as d(dim, val)
     where d.val is not null
     group by 1, 2, 3, 4, 5
  ),
  splits as (
    select content_type, content_id, day,
           jsonb_object_agg(val, n) filter (where dim = 'entry')   as by_entry,
           jsonb_object_agg(val, n) filter (where dim = 'country') as by_country,
           jsonb_object_agg(val, n) filter (where dim = 'device')  as by_device,
           jsonb_object_agg(val, n) filter (where dim = 'locale')  as by_locale
      from split group by 1, 2, 3
  ),
  opens as (
    select content_type, content_id, (opened_at at time zone 'Asia/Phnom_Penh')::date as day,
           count(distinct coalesce(user_id::text, session_hash, id::text))::int as n
      from public.reader_open_logs
     where opened_at >= v_from and opened_at < v_to
     group by 1, 2, 3
  ),
  -- Books log to download_logs, theses to research_report_downloads (0093).
  dl as (
    select content_type, content_id, day, count(distinct who)::int as n
      from (
        select content_type, content_id,
               (downloaded_at at time zone 'Asia/Phnom_Penh')::date as day,
               coalesce(user_id::text, session_hash, id::text) as who
          from public.download_logs
         where downloaded_at >= v_from and downloaded_at < v_to
           and content_type in ('book', 'publication') and content_id is not null
        union all
        select 'research_report', report_id,
               (downloaded_at at time zone 'Asia/Phnom_Penh')::date,
               coalesce(user_id::text, id::text)
          from public.research_report_downloads
         where downloaded_at >= v_from and downloaded_at < v_to
      ) x
     group by 1, 2, 3
  ),
  days as (
    select content_type, content_id, day from totals
    union select content_type, content_id, day from opens
    union select content_type, content_id, day from dl
  )
  insert into public.content_daily_metrics as m
    (content_type, content_id, date, viewers, views, reader_opens, downloads,
     by_entry, by_country, by_device, by_locale, refreshed_at)
  select k.content_type, k.content_id, k.day,
         coalesce(p.viewers, 0), coalesce(t.views, 0), coalesce(o.n, 0), coalesce(d.n, 0),
         coalesce(s.by_entry, '{}'::jsonb), coalesce(s.by_country, '{}'::jsonb),
         coalesce(s.by_device, '{}'::jsonb), coalesce(s.by_locale, '{}'::jsonb), now()
    from days k
    left join people p using (content_type, content_id, day)
    left join totals t using (content_type, content_id, day)
    left join splits s using (content_type, content_id, day)
    left join opens  o using (content_type, content_id, day)
    left join dl     d using (content_type, content_id, day)
  on conflict (content_type, content_id, date) do update
     set viewers = excluded.viewers, views = excluded.views,
         reader_opens = excluded.reader_opens, downloads = excluded.downloads,
         by_entry = excluded.by_entry, by_country = excluded.by_country,
         by_device = excluded.by_device, by_locale = excluded.by_locale,
         refreshed_at = excluded.refreshed_at;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

-- A signed-in reader is one reader across the window; an anonymous one is one
-- reader per day, because the hash is. Anyone who opened more than 40 records
-- is left out: that is a cataloguer or a crawler, and it would pair everything
-- with everything.
create or replace function public.refresh_content_co_readers(
  p_days integer default 180, p_min_readers integer default 3
)
returns integer
language plpgsql
set search_path = public
as $$
declare
  v_rows integer;
begin
  -- The predicate is always true; the API role refuses a DELETE without one.
  delete from public.content_co_readers where readers > 0;

  with seen as (
    select distinct coalesce(user_id::text, session_hash) as viewer, content_type, content_id
      from public.view_logs
     where viewed_at >= now() - make_interval(days => p_days)
       and content_type in ('book', 'research_report', 'publication')
       and coalesce(user_id::text, session_hash) is not null
  ),
  kept as (
    select * from (select s.*, count(*) over (partition by viewer) as n from seen s) x
     where n between 2 and 40
  ),
  pairs as (
    select a.content_type, a.content_id, b.content_type as other_type, b.content_id as other_id,
           count(*)::int as readers
      from kept a
      join kept b on b.viewer = a.viewer
                 and (b.content_type, b.content_id) <> (a.content_type, a.content_id)
     group by 1, 2, 3, 4
    having count(*) >= greatest(p_min_readers, 3)
  ),
  ranked as (
    select *, row_number() over (
             partition by content_type, content_id order by readers desc, other_type, other_id
           ) as place
      from pairs
  )
  insert into public.content_co_readers
    (content_type, content_id, other_type, other_id, readers)
  select content_type, content_id, other_type, other_id, readers from ranked where place <= 24;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

revoke all on function public.refresh_content_daily_metrics(date, date) from public, anon, authenticated;
revoke all on function public.refresh_content_co_readers(integer, integer) from public, anon, authenticated;
grant execute on function public.refresh_content_daily_metrics(date, date) to service_role;
grant execute on function public.refresh_content_co_readers(integer, integer) to service_role;

-- ── 5. Everything already in the logs ───────────────────────────────────────

select public.refresh_content_daily_metrics(date '2020-01-01', (now() at time zone 'Asia/Phnom_Penh')::date);
select public.refresh_content_co_readers();
