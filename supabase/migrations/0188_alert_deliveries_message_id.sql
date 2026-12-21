-- 0188_alert_deliveries_message_id.sql
-- ─────────────────────────────────────────────────────────────────────────────
-- Remember which Telegram message announced an incident, so the alert can be
-- EDITED in place and later messages can REPLY to it.
--
-- WHY THIS EXISTS
-- docs/plans/SECURITY-ALERT-BOT-PLAN.md §4 item 1.6. Before this, an incident
-- produced a message on first detection, silence while it continued, and an
-- unrelated new message on recovery: the chat could not show how an incident
-- developed, and nothing tied the recovery to the alarm it ended. With the id
-- of the original message the detection pass edits it (event count, status,
-- "last seen", related incidents) at most once per pass, and sends escalation
-- and recovery as replies to it. Edits notify nobody.
--
-- WHAT CHANGES
-- One nullable column on alert_deliveries (0127). Existing rows keep NULL,
-- which the app reads as "no message to edit" — incidents announced before
-- this migration simply are not edited. Nothing else changes: no new table, no
-- new policy, no data rewrite.
--
-- The app runs safely AHEAD of this migration: lib/security/notify/telegram.ts
-- retries the delivery insert without the column when PostgREST reports it
-- missing (42703 / PGRST204), so a deploy that lands first loses only the
-- edit-in-place behaviour, never a delivery record.
--
-- PRIVACY
-- A Telegram message id is a small integer scoped to one chat. It identifies a
-- message the bot itself sent, not a person.
--
-- SECURITY POSTURE
-- Unchanged from 0127: alert_deliveries is RLS-enabled with no policies and
-- revoked from anon/authenticated. Re-asserted below so this file is correct
-- on its own (idempotent).
--
-- ROLLBACK (non-destructive to incident history; edits stop working):
--   alter table public.alert_deliveries drop column if exists telegram_message_id;
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.alert_deliveries
  add column if not exists telegram_message_id bigint;

comment on column public.alert_deliveries.telegram_message_id is
  'Telegram message_id of a sent alert/escalation/recovery. Used to edit the original alert in place and to reply to it (0188). NULL for failed/skipped deliveries and for rows before 0188.';

-- The edit pass looks up the FIRST sent message per incident.
create index if not exists alert_deliveries_incident_message_idx
  on public.alert_deliveries (incident_id, created_at)
  where telegram_message_id is not null;

alter table public.alert_deliveries enable row level security;
revoke all on table public.alert_deliveries from public, anon, authenticated;
