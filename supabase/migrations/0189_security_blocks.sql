-- 0189_security_blocks.sql
-- ─────────────────────────────────────────────────────────────────────────────
-- Let an administrator refuse one client for a few hours, from the incident
-- page, without touching Cloudflare.
--
-- WHY THIS EXISTS
-- docs/plans/SECURITY-ALERT-BOT-PLAN.md §5 item 2.4. A storm alert names its
-- top client by a four-character handle, but until now the only way to act on
-- it was the Cloudflare dashboard. A block here is small, temporary, audited
-- and reversible in one click.
--
-- WHAT IT ADDS
--   1. security_blocks — one row per block. Kept after it ends, for review.
--   2. check_rate_limit_and_block() — the existing rate-limit check and the
--      block lookup in ONE call, so enforcement costs no extra round trip on
--      any request. A blocked client is answered before its request is
--      counted, so a block never spends anybody's quota.
--
-- WHY A BLOCK ENDS WITH THE UTC DAY
-- The key is security_events.ip_hash, a keyed hash that rotates at 00:00 UTC
-- (07:00 in Phnom Penh). After that the same visitor has a different hash, so
-- a longer block would match nobody. The CHECK below makes the row say what is
-- true instead of promising a duration the key cannot deliver.
--
-- PRIVACY
-- No address is stored: ip_hash is the same daily keyed HMAC as 0127, and
-- cannot be reversed or correlated with another day. The allow-list
-- (SECURITY_BLOCK_ALLOWLIST) is compared in the app before hashing and is never
-- written here. created_by / revoked_by are internal profile UUIDs, like
-- security_incidents.acknowledged_by.
--
-- SECURITY POSTURE
-- Service-role only, matching 0127: RLS enabled with no policies, revoked from
-- anon/authenticated. The function is executable by service_role alone; it
-- would otherwise tell an anonymous caller whether a hash is blocked and let
-- them fill rate-limit buckets.
--
-- DEPLOY ORDER
-- Safe either way. The app falls back to check_rate_limit() while this
-- function is missing (blocks are then not enforced), and this migration
-- changes nothing the current app reads.
--
-- ROLLBACK (loses block history; nothing else references it):
--   drop function if exists public.check_rate_limit_and_block(text, int, bigint, text);
--   drop table if exists public.security_blocks;
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.security_blocks (
  id           uuid primary key default gen_random_uuid(),
  ip_hash      text        not null,
  reason       text        not null,
  incident_id  uuid        references public.security_incidents(id) on delete set null,
  created_by   uuid        not null,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  revoked_at   timestamptz,
  revoked_by   uuid,
  constraint security_blocks_ip_hash_shape check (ip_hash ~ '^[0-9a-f]{16}$'),
  constraint security_blocks_reason_length check (char_length(reason) between 1 and 200),
  constraint security_blocks_expires_after_creation check (expires_at > created_at),
  constraint security_blocks_within_hash_day check (
    expires_at <= (date_trunc('day', created_at at time zone 'UTC') + interval '1 day') at time zone 'UTC'
  )
);

comment on table public.security_blocks is
  'Temporary app-level blocks, keyed by the daily ip_hash (0189). Created and removed by administrators at /admin/security. Service role only.';
comment on column public.security_blocks.ip_hash is
  'Daily keyed hash of the client address, the same value as security_events.ip_hash. Never an address.';
comment on column public.security_blocks.expires_at is
  'Never later than the end of the UTC day of created_at: the hash rotates then.';

-- The enforcement lookup, on every metered public request.
create index if not exists security_blocks_active_idx
  on public.security_blocks (ip_hash, expires_at)
  where revoked_at is null;

create index if not exists security_blocks_incident_idx
  on public.security_blocks (incident_id);

-- Retention (/api/cron/cleanup) and the "active now" list.
create index if not exists security_blocks_expires_idx
  on public.security_blocks (expires_at);

alter table public.security_blocks enable row level security;
revoke all on table public.security_blocks from public, anon, authenticated;
grant select, insert, update, delete on table public.security_blocks to service_role;

-- ── The check the rate limiter makes ────────────────────────────────────────
create or replace function public.check_rate_limit_and_block(
  p_key         text,
  p_limit       int,
  p_window_ms   bigint,
  p_client_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_until timestamptz;
begin
  select max(b.expires_at)
    into v_until
    from public.security_blocks b
   where b.ip_hash = p_client_hash
     and b.revoked_at is null
     and b.expires_at > now();

  -- Answered before the limiter counts the request: the request is refused
  -- for a reason other than its volume.
  if v_until is not null then
    return jsonb_build_object('allowed', false, 'blocked_until', v_until);
  end if;

  return jsonb_build_object(
    'allowed', public.check_rate_limit(p_key, p_limit, p_window_ms),
    'blocked_until', null
  );
end;
$$;

comment on function public.check_rate_limit_and_block(text, int, bigint, text) is
  'check_rate_limit() plus the security_blocks lookup in one round trip (0189). Service role only.';

revoke all on function public.check_rate_limit_and_block(text, int, bigint, text) from public, anon, authenticated;
grant execute on function public.check_rate_limit_and_block(text, int, bigint, text) to service_role;
