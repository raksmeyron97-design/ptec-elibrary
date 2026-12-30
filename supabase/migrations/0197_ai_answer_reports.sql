-- 0197_ai_answer_reports.sql
-- ─────────────────────────────────────────────────────────────────────────────
-- Three things the redesigned AI assistant needs from the database.
--
--   1. ai_answer_reports: one row each time a reader presses "Not correct" on
--      an answer and says why. Library staff read them at
--      /admin/assistant-reports. Before this a wrong answer could be seen by
--      the reader and by nobody else.
--   2. refund_ai_usage(): gives a question back when OUR side failed. The
--      daily allowance is charged before the answer is written (so an error
--      cannot be used to get round it), which also charged a reader one of
--      their ten questions for "The assistant is not available".
--   3. app_events accepts kind 'ai_feedback', so "Helpful" and the reasons a
--      reader gives can be counted without counting them as questions.
--
-- PRIVACY
-- The question and the answer are stored ONLY when a reader chooses to report
-- that answer; the form says staff will read it. Nothing else the assistant
-- does writes a question anywhere (lib/ai/telemetry.ts: counts and enums
-- only). Rows are deleted after 180 days by /api/cron/cleanup, and the reader's
-- id is cleared if the account goes.
--
-- SECURITY POSTURE
-- Service-role only, like 0127 and 0189: RLS on with no policies, revoked from
-- anon and authenticated. The app inserts through /api/ai/report, which takes
-- the reader from the session. refund_ai_usage() is service-role only as
-- increment_ai_usage() is; a reader able to call it would have no limit.
--
-- DEPLOY ORDER
-- Safe either way. Without the table a report is answered "could not send";
-- without the function a failed question stays charged, as it is today.
--
-- ROLLBACK (loses the reports; nothing else references them):
--   drop function if exists public.refund_ai_usage(uuid);
--   drop table if exists public.ai_answer_reports;
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.ai_answer_reports (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  user_id      uuid        references public.profiles(id) on delete set null,
  reason       text        not null,
  question     text        not null,
  answer       text        not null,
  locale       text        not null default 'en',
  record_type  text,
  record_slug  text,
  record_title text,
  -- The pages the answer cited: [{ "title", "page", "url" }].
  sources      jsonb       not null default '[]'::jsonb,
  status       text        not null default 'open',
  reviewed_by  uuid        references public.profiles(id) on delete set null,
  reviewed_at  timestamptz,
  constraint ai_answer_reports_reason   check (reason in ('facts', 'page', 'language', 'off_topic')),
  constraint ai_answer_reports_status   check (status in ('open', 'resolved')),
  constraint ai_answer_reports_locale   check (locale in ('en', 'km')),
  constraint ai_answer_reports_question check (char_length(question) between 1 and 500),
  constraint ai_answer_reports_answer   check (char_length(answer) between 1 and 6000),
  constraint ai_answer_reports_record   check (record_type is null or record_type in ('book', 'research', 'publication')),
  constraint ai_answer_reports_sources  check (jsonb_typeof(sources) = 'array' and pg_column_size(sources) <= 8192)
);

comment on table public.ai_answer_reports is
  'Assistant answers readers reported as wrong (0197). Reviewed at /admin/assistant-reports. Service role only; purged after 180 days.';

create index if not exists ai_answer_reports_queue_idx
  on public.ai_answer_reports (status, created_at desc, id);

alter table public.ai_answer_reports enable row level security;
revoke all on table public.ai_answer_reports from public, anon, authenticated;
grant select, insert, update, delete on table public.ai_answer_reports to service_role;

create or replace function public.refund_ai_usage(p_user_id uuid)
returns int
language sql
security definer
set search_path = public
as $$
  -- Never below zero, and only today's row: a question that fails just after
  -- midnight must not lengthen the new day.
  update public.ai_usage
     set count = count - 1, updated_at = now()
   where user_id = p_user_id
     and used_on = (now() at time zone 'Asia/Phnom_Penh')::date
     and count > 0
  returning count;
$$;

comment on function public.refund_ai_usage(uuid) is
  'Give back one assistant question after a failure on our side (0197). Returns today''s count, or null when there was nothing to give back.';

revoke all on function public.refund_ai_usage(uuid) from public, anon, authenticated;
grant execute on function public.refund_ai_usage(uuid) to service_role;

-- A reader's verdict is counted as its own kind of event. Counted as
-- 'ai_request' it would raise the number of questions asked.
alter table public.app_events drop constraint if exists app_events_kind_check;
alter table public.app_events
  add constraint app_events_kind_check
  check (kind in ('ai_request', 'storage_operation', 'notification', 'export', 'reader_event', 'ai_feedback'));
