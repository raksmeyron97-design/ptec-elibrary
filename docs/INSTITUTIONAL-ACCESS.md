# PTEC Institutional Book Access

Verified PTEC students and staff, signed in with their PTEC Google Workspace
account, may read books reserved for the college. Built in gated phases; this
file describes what is live in the code and how it decides.

| Phase | What | State |
|---|---|---|
| 1a | Close anonymous discovery of file addresses (0176, 0177, 0180–0185) | shipped |
| 1b | `institutional_memberships` table (0179) — service role only | shipped |
| 2 | Workspace identity verification + reader's membership request | shipped |
| **3** | **Admin decisions (`memberships` permission resource)** | **this document** |
| 4 | Book audience (`books.audience_scope`) enforced in reader, file and download routes | not started |
| 5 | Search and AI exclusion of member-only text | not started |
| 6 | PWA restrictions, rollout | not started |

Everything is behind `INSTITUTIONAL_ACCESS=on` — **off unless set, in every
environment** (`lib/institutional/flag.ts`).

## Layer A — is this a PTEC Workspace identity?

`readWorkspaceIdentity(user.identities)` (`lib/institutional/identity.ts`,
pure). Read from GoTrue v2.195.0's source, not assumed:

- GoTrue verifies Google's ID token itself — signature, issuer, expiry, and an
  audience equal to PTEC's own Google client id — on both sign-in paths (the
  redirect flow and the id-token grant). It stores the claims in
  `auth.identities.identity_data`: `iss`, `sub`, `email`, `email_verified`
  (always present) and `custom_claims.hd` (only when Google sent one; personal
  Gmail has none).
- The same map is copied into `user_metadata`, which a user can rewrite with
  `auth.updateUser({ data })`. **Nothing here reads `user_metadata`** — the
  function is handed the identities array only, and
  `identity-boundary.test.ts` fails on any read of it.

A Google identity is a PTEC Workspace identity when **all** hold, else the
refusal is named:

| Check | Refusal |
|---|---|
| exactly one `provider = 'google'` identity | `no_google_identity`, `multiple_google_identities` |
| `iss` is Google's (`https://accounts.google.com` or scheme-less) — GoTrue's userinfo fallback writes another `iss` and no `hd` | `untrusted_issuer` |
| `email_verified === true` (the boolean, not the string) | `email_unverified` |
| `custom_claims.hd` present | `not_workspace` |
| `hd` lower-cased is **exactly** `ptec.edu.kh` — never a suffix match | `domain_not_allowed` |
| `sub` present and equal to the identity's provider id; an email | `malformed` |

The stable key is Google's `sub`, never the email: a Google address can change
while the `sub` stays, and the email follows it on the next sign-in.

An `@ptec.edu.kh` address alone proves nothing — an admin-invited password
account has the suffix and no Google identity, and is refused.

### When was the identity last proven? (the 180-day rule)

**Not `identities.last_sign_in_at`.** In GoTrue v2.195.0 a returning Google
sign-in (`AccountExists` in `api/external.go`) writes `identity_data` and
`last_sign_in_at` back with `UpdateOnly`, but never sets `LastSignInAt` first —
so the column keeps the identity's FIRST sign-in forever.
`users.last_sign_in_at` moves on token issue, which is not the same event.

The clock is the session's own **`amr` claim**: a Google sign-in creates a
session stamped `{ method: "oauth", timestamp }` (`models.AddClaimToSession`),
and a token refresh does not move it. It is read from **verified** claims
(`auth.getClaims()`, which falls back to GoTrue's `/user` for the box's
symmetric key), never from a decoded cookie. Google is the only OAuth provider
and manual identity linking is off (`infra/supabase/docker-compose.yml`,
`supabase/config.toml`), so an `oauth` session is a Google sign-in of this
user's one Google identity. A bare string `amr` carries no time and proves
nothing.

`institutional_memberships.identity_verified_at` stores the newest such proof:
written at request time, and moved forward by the sign-in callback on every
Google sign-in (`refreshMembershipIdentity`, only this user's row for this
`sub`, only forward, never throws).

## Layer B — where does this reader stand?

`resolveStanding()` (`lib/institutional/standing.ts`, pure) from the identity,
this session's Google sign-in time, and the row:

| Row | Standing |
|---|---|
| none, no PTEC identity | `not_workspace` (with the refusal) |
| none, PTEC identity, this session a Google sign-in within 180 days | `can_request` |
| none, PTEC identity, session not Google (password) or older | `google_sign_in_required` |
| `suspended` / `rejected` | that, and nothing more (the internal note never leaves) |
| row's `google_sub` ≠ the account's verified identity, or no verified identity | `identity_mismatch` |
| `pending` | `pending` (what was asked for, when) |
| `active`, `valid_until` passed (inclusive at the second) | `expired` — derived, never stored |
| `active`, newest proof older than 180 days | `reverify` |
| `active` otherwise | `active` |
| anything this code cannot read | `unknown` — a refusal |

`membershipGrantsAccess(standing)` is true only for `active`. It is the one
question Phase 4 will ask.

## The reader's surfaces

- **`GET /api/me/institutional-membership`** — the reader's own standing. No
  id parameter (session only), `private, no-store`, 404 while the switch is
  off. A failed row read is `unavailable`, never "no membership".
- **`requestInstitutionalMembership(type)`** (`app/actions/`) — the only input
  is the type asked for (`student` / `staff` / `other`). Switch → session →
  rate limit (`RL_MEMBERSHIP_REQUEST_PER_HOUR`, default 10) → insert. Creates a
  `pending`, `manual` row only from `can_request`; every identity column comes
  from GoTrue. A double press replays; a `sub` already backing another account
  is `identity_in_use`. Each attempt writes one `activity_events` row
  (`event_type = membership`, the code, no email or name).
- **Dashboard → PTEC membership** panel, rendered only when the switch is on.
  "Continue with PTEC Google account" calls Google sign-in with
  `hd=ptec.edu.kh` and `prompt=select_account` — a **hint** to Google's
  account chooser, which proves nothing; the server reads the verified claim.

Phase 2 writes nothing else: no type, status, validity or decision field, no
delete. Those are Phase 3's, made by a person.

## Phase 3 — a person decides

`/admin/memberships` (route policy `memberships.manage`, `memberships: read`)
lists every row, with tabs that are views over one read
(`lib/institutional/queue.ts`, pure): Waiting (oldest request first), Active,
Ending soon (≤ 30 days), Expired, Suspended, Not approved, All. Expired and
"ending soon" are derived from the clock on every render, never stored. A row
whose Google sign-in is older than 180 days is flagged, because the reader
must sign in again before an approved membership grants access. A failed or
cut-short read shows an error, never an empty queue. The page is a 404 while
the switch is off; so is the sidebar entry and its pending-count badge.

**Who decides (Q-B).** `memberships` is its own permission resource
(`0186_memberships_permission.sql`, mirrored in `DEFAULT_PERMISSIONS`):
librarian, admin and super_admin `write`; staff and reader `none`. It is not
`users`, because a librarian holds `users: none`. Every decision is the
action policy `memberships.decide`.

**One transition table** (`lib/institutional/decision.ts`, pure). The server
plans from it and the queue draws its buttons from it (`allowedActions`), so a
control and the action behind it cannot disagree:

| Action | From → to | Writes |
|---|---|---|
| approve | pending → active | type (defaults to the requested one), term, `valid_from`, `decided_by/at` |
| reject | pending → rejected | `decided_by/at` |
| suspend | active → suspended | `decided_by/at`; type and term are kept |
| reactivate | suspended → active | a fresh term |
| renew | active → active (in date or expired) | a fresh term |
| reopen | rejected → pending | clears type, term and decision (history is in the audit log) |

Rules on every decision:

- **Nobody decides their own membership.** The planner refuses it
  (`self_decision`), the queue omits the controls on your own row, and 0179's
  `decided_by <> user_id` CHECK makes it impossible underneath.
- **A student term ends at most 365 days after the decision (Q-F)** and
  defaults to exactly that. Staff and "other" may be open-ended; a date given
  for them must be within 10 years (a typo guard, not a policy). A term is a
  calendar date, ending 23:59:59 that day in Phnom Penh, and must be tomorrow
  at the earliest.
- **Compare-and-set.** Every decision names the `version` the page showed; a
  row another librarian decided since is refused as `stale` and the list
  reloads. Nothing is overwritten. (The sign-in refresh of Phase 2 moves only
  the identity columns and not `version`, so it never makes a decision stale.)
- **Identity is never written here.** `google_sub`, the institutional address,
  the domain and `identity_verified_at` come only from GoTrue's verified
  claims (Phase 2). Nothing inserts or deletes a membership.
- **Audited.** Each decision writes one `admin_audit_log` row,
  `membership.<action>`: from, to, requested type, type, term end, and whether
  the staff note changed — never the note's text, the address or a name.
- **The staff note is staff-only.** The reader's own view (Phase 2) never
  selects `internal_note` or `decided_by`.

Not in Phase 3: telling the reader by email or push when they are decided
(they see it on their dashboard), and bulk decisions.

## Rollout

1. Merge (CI). Nothing changes: the switch is off.
2. On the box, set `INSTITUTIONAL_ACCESS=on` in `.env`, restart.
3. Sign in with a real `@ptec.edu.kh` Google account → the panel offers a
   request. Sign in with Gmail → it explains the PTEC account is needed.
4. A request appears under **Admin → PTEC memberships → Waiting**. Approve it
   as another librarian; the reader's dashboard shows the membership as active.
   Approving your own request is refused.

Turning the switch off hides the panel and the route again; rows stay.
