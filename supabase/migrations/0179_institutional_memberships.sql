-- 0179_institutional_memberships.sql
--
-- Institutional Book Access, Phase 1b: the membership record. SCHEMA ONLY —
-- nothing reads or writes this table yet, and this migration inserts no row.
--
-- WHAT IT RECORDS
--
-- Whether a verified PTEC Google Workspace identity is currently an approved
-- member (student / staff / other), as decided by a person. It is NOT the
-- identity proof itself: that is Google's `hd` claim, read server-side from
-- `auth.identities.identity_data.custom_claims.hd` (never from user_metadata,
-- which the user can edit) at the moment a membership is requested or
-- re-verified. This row stores what was observed and when.
--
-- One row per user (the primary key), and one row per Google identity
-- (`google_sub` is unique): a Workspace account cannot back two memberships,
-- and a user cannot hold two. History — who approved, suspended or
-- reactivated, and when — lives in admin_actions, written by the actions
-- that change this row (Phase 3).
--
-- DECISIONS ENCODED AS CONSTRAINTS (owner answers, 2026-12-03)
--
--   * Nobody decides their own membership: `decided_by <> user_id`. The admin
--     actions refuse it too; the constraint is what makes it impossible.
--   * An ACTIVE student membership always has an expiry (`valid_until`).
--     The default term — 365 days from approval — is applied by the approve
--     action, not as a column default, because a default would also stamp
--     staff and "other" memberships, which may legitimately be open-ended.
--   * `expired` is not a status. A membership is expired when it is active
--     and `valid_until` has passed — derived on every read, so it can never
--     disagree with the clock (the same rule as index staleness, 0133).
--   * Workspace re-verification (180 days) is enforced by the access decision
--     against `identity_verified_at`; this table only stores the timestamp.
--
-- WHO MAY TOUCH IT
--
-- Service role only. RLS is enabled with NO policies, and every privilege is
-- revoked from public, anon and authenticated — the same posture as
-- koha_patron_links (0159) and catalog_review_state (0169). A reader learns
-- their own status through a server route keyed by their session; nobody can
-- write their own type or status through the Data API.
--
-- Rollback: `drop table public.institutional_memberships;` — safe while no
-- code reads it (true until Phase 2).

set local lock_timeout = '2s';

create table public.institutional_memberships (
  user_id              uuid primary key references public.profiles (id) on delete cascade,

  -- The verified Workspace identity, as observed from auth.identities.
  google_sub           text not null unique check (char_length(google_sub) between 1 and 255),
  workspace_domain     text not null check (workspace_domain = lower(workspace_domain) and char_length(workspace_domain) between 3 and 253),
  institutional_email  text not null check (char_length(institutional_email) between 3 and 320 and position('@' in institutional_email) > 1),
  identity_verified_at timestamptz not null,

  -- What the reader asked to be, and what a person decided.
  requested_type       text check (requested_type in ('student', 'staff', 'other')),
  membership_type      text check (membership_type in ('student', 'staff', 'other')),
  status               text not null default 'pending'
                         check (status in ('pending', 'active', 'suspended', 'rejected')),

  -- Where the decision came from. Only 'manual' is written until PTEC
  -- confirms an authoritative roster source (Phase 7).
  source               text not null default 'manual'
                         check (source in ('manual', 'koha', 'roster_import', 'workspace_group')),
  source_reference     text check (char_length(source_reference) <= 200),

  valid_from           timestamptz,
  valid_until          timestamptz,

  decided_by           uuid references public.profiles (id) on delete set null,
  decided_at           timestamptz,
  -- Staff-only context. Never shown to the reader.
  internal_note        text check (char_length(internal_note) <= 1000),

  -- Compare-and-set for every transition (as catalog_review_state, 0169).
  version              integer not null default 1 check (version >= 1),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),

  constraint institutional_memberships_no_self_decision
    check (decided_by is null or decided_by <> user_id),
  constraint institutional_memberships_active_is_decided
    check (status <> 'active' or (membership_type is not null and decided_at is not null)),
  constraint institutional_memberships_active_student_expires
    check (status <> 'active' or membership_type <> 'student' or valid_until is not null),
  constraint institutional_memberships_validity_order
    check (valid_from is null or valid_until is null or valid_until > valid_from)
);

comment on table public.institutional_memberships is
  'Institutional Book Access: one approved-or-pending PTEC membership per user and per Google Workspace identity (google_sub). Service role only. Expired = active and valid_until in the past (derived, never stored). 0179.';

-- The review queue: oldest pending first.
create index institutional_memberships_pending_idx
  on public.institutional_memberships (created_at)
  where status = 'pending';

-- "Expiring soon" on the dashboard, and the expiry sweep.
create index institutional_memberships_active_expiry_idx
  on public.institutional_memberships (valid_until)
  where status = 'active' and valid_until is not null;

create trigger institutional_memberships_set_updated_at
  before update on public.institutional_memberships
  for each row execute function public.set_updated_at();

alter table public.institutional_memberships enable row level security;
revoke all on table public.institutional_memberships from public, anon, authenticated;
