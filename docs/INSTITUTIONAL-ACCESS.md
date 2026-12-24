# PTEC Institutional Book Access

Verified PTEC students and staff, signed in with their PTEC Google Workspace
account, may read books reserved for the college. Built in gated phases; this
file describes what is live in the code and how it decides.

| Phase | What | State |
|---|---|---|
| 1a | Close anonymous discovery of file addresses (0176, 0177, 0180–0185) | shipped |
| 1b | `institutional_memberships` table (0179) — service role only | shipped |
| 2 | Workspace identity verification + reader's membership request | shipped |
| 3 | Admin decisions (`memberships` permission resource) | shipped |
| 4 | Book audience (`books.audience_scope`, 0187) enforced in reader, file and download routes | shipped |
| 5 | Search and AI exclusion of member-only text | shipped (with 4) |
| 6 | Offline copies follow the book's current rules; rollout runbook | shipped |
| **Q-C** | **Protected storage: a members-only book's file needs a key** | **this document; needs the storage server release first** |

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

## Phases 4 + 5 — who a book is for

`books.audience_scope` (0187): `public` (default) | `ptec_members` |
`ptec_students` | `ptec_staff`. It ships with its enforcement in one release
— the column never exists without it.

**One decision, built on the old one.** `resolveBookAccess()`
(`lib/books/audience.ts`, pure) takes `resolveBookDownloadAccess()`'s answer
unchanged and only ever NARROWS it: every `can*` flag is the file policy's
flag AND the audience rule, and `lib/books/audience.test.ts` checks that over
every combination of file policy, legacy flag, file presence, audience, viewer
and switch. Nothing outside `lib/books` may call `resolveBookDownloadAccess()`
directly (`lib/books/audience-boundary.test.ts`).

| file_access ↓ / audience → | public | members-only, admitted member | members-only, anyone else |
|---|---|---|---|
| `public` | as before | read online only | catalogue record + notice |
| `read_online` | as before | read online | catalogue record + notice |
| `catalogue_only` | catalogue record | **catalogue record** — membership never unlocks it | catalogue record |
| no file | catalogue record | catalogue record | catalogue record |

- **Who is admitted.** `ptec_members`: an active membership of any type
  (student, staff or other). `ptec_students`: student. `ptec_staff`: staff.
  "Active" is Phase 2's `membershipGrantsAccess()` — in date, and the
  Workspace identity proven within 180 days.
- **Members read online, and nothing more** (owner decision Q3): no download,
  no offline save, no file pointer for Scholar/OAI, and the text is not quoted
  by search or the assistant — for members too. No DRM is claimed: an admitted
  member's browser receives the bytes it renders.
- **Fail closed.** An unknown audience value admits nobody (the opposite of
  `file_access`, where unknown means public, because an audience is an opt-in
  restriction). A surface that does not know the viewer (`neutral`: the
  prerendered parts of the book page, search, exports, JSON-LD) admits nobody.
  With `INSTITUTIONAL_ACCESS` off, a members-only book is closed to everyone —
  the switch turns the membership check off, never the restriction.
- **An absent column is public** — a database before 0187, where no book can
  be restricted. Every fallback select drops one column only when the database
  says it is MISSING (42703/PGRST204); falling back on any other error would
  read a members-only book as public on a bad moment.

### Where it is enforced

- **`/api/books/[id]/file`** — the boundary. Catalogue-only is still refused
  for everyone before the session is read. Then, for a members-only book, on
  EVERY request, ranged or not, and before any storage call: the membership is
  read fresh (`getMembershipViewer()`, never cached), so a member suspended
  between two range requests is refused the second. `?offline=1` (the Save
  offline fetch) is refused for a members-only book whoever asks. A public
  book reads no membership — the hot path is unchanged. Refusals log
  `download_blocked` (not `auth_forbidden`, which feeds the admin
  authorization detector).
- **`/api/books/[slug|id]/download`** — a members-only book is refused for
  everyone, BEFORE the librarian override is consulted; the override exists
  for read-online-only books and is not a way round the audience. No
  membership is read: nobody downloads a members-only book. Staff who need
  the file use `/api/admin/books/[id]/file`, unchanged.
- **`/books/[slug]/read`** — an admitted member gets the reader with no
  Download action; anyone else gets a notice saying what they can do next
  (sign in, request a membership, wait for a librarian) instead of a viewer.
- **`/books/[slug]`** — the shared parts stay viewer-neutral: no embedded
  preview, no quick-nav Read link, no resume banner, no offline button. The
  per-viewer actions section (already dynamic) asks the file route's question
  for this reader and shows the Read link to an admitted member, the notice
  to anyone else.
- **Search, OAI-PMH/exports, JSON-LD** — neutral: no Read action, no download,
  no file pointer. The record stays findable by title. (Search labels a
  members-only book like a catalogue record; it has no per-viewer state.)
- **Phase 5: the restricted set.** `lib/books/restricted.ts` now restricts
  `file_access = 'catalogue_only' OR audience_scope <> 'public'`. That one set
  already gates every assistant evidence leg and every search snippet path
  before text is fetched, and because it excludes member-only text for
  EVERYONE it stays viewer-neutral, so the shared search caches stay correct.
  A database without 0187 falls back to the catalogue-only question — never
  to "nothing is restricted", which would have switched catalogue-only
  protection off with it (the trap recorded at Gate 1).
- **Caches.** Every cached book read that gained the column has a new key
  (`book-file-record-v2`, `book-read-v2`, `book-meta-v4`, `book-detail-v3`,
  `ai-restricted-book-ids-v2`): an entry stored before the deploy carries no
  audience, which would read as public.

### Choosing an audience

Admin → edit a book → **Reader access → Audience**. Offered only while
`INSTITUTIONAL_ACCESS=on`, or when the book already carries an audience (so it
can always be set back to Everyone). The server refuses any non-public value
while the switch is off, refuses a restriction on a database without 0187
rather than saving the rest, and audits each change as
`book.audience_changed` (from, to). The form posts the audience only when it
was changed.

**A members-only book's file is kept in protected storage (owner decision Q-C,
next section).** The save moves it there and refuses the audience if it cannot.
A copy a reader saved to their device while the book was public is
removed by the app the next time that device opens its offline library or
offline reader online (Phase 6, below) — bytes already on a device can still
be copied out of browser storage by anyone who looks; this is not DRM.

## Protected storage (Q-C) — the file, not only the page

Everything under the storage server's `/files` is public. The app's routes
refuse a non-member, but before this the file itself opened for anyone who had
its address. The storage server now has one category that is not public:

| Address | Answer |
|---|---|
| `/files/books/…` | the file, to anyone (as before) |
| `/files/protected/books/…` | refused for everyone, even with a valid key |
| `/api/protected-files/books/…` | the file, only with the library's key; `no-store` |

`/files/protected` refuses keyed requests too because Cloudflare may cache
`/files/*`: a copy cached from the library's own read could be served to
anyone. An address that never returns the bytes leaves nothing to cache.

- **The stored address stays `/files/protected/…`.** `storageReadUrl()`
  (`lib/zima.ts`) is the one place that sends the request to the keyed route,
  and `zimaFetch()` uses it, so every reader of stored files goes through
  `zimaFetch()`, the indexer and the OCR scripts included.
- **Restricting** (`updateBook()`, `lib/books/protected-file.ts`): the file
  moves first, then the audience is saved. If the move fails, the audience is
  refused and the book stays as it was. A file outside PTEC storage (an old R2
  or Drive link), or one another book also uses, is refused with the reason.
- **Lifting**: the audience is saved first, then the file moves back. If that
  move fails the book is open and still readable through the app; the audit row
  says `fileLeftInProtectedStorage`.
- **Replacing the PDF** of a members-only book protects the new file before any
  row names it.
- **An interrupted save** is finished by saving again: a file missing at its old
  place is looked for at its new one. If a librarian sees "did not confirm the
  move", that is what to do.
- **Restoring an old version** of a book no longer writes the audience. Before,
  it could have reopened a members-only book.
- **The file manager** refuses to move or copy a file into or out of
  `protected/`.
- **Changes apply to the next request.** The records that decide access carry
  their own cache tag (`lib/books/access-tag.ts`), expired at once; the
  `books` tag serves the old entry one more time.
- **Covers stay public**, as the catalogue record does.

**The old address can work for up to a day.** Moving a file does not empty
Cloudflare's cache, so someone who already had the old link may still get the
cached copy until the edge TTL ends (1 day by default). To close it at once:
Cloudflare → Caching → Purge → Custom purge → the old address, which the
storage server's `file-moved` audit event records as `fromKey`.

**Do not roll the storage server back** to a version without this category while
any book is members-only: the old version would serve `protected/` to anyone.
Set those books back to Everyone first.

Pinned by `lib/books/protected-file.test.ts`,
`lib/books/protected-file-boundary.test.ts`, `lib/storage/protected-key.test.ts`
and `lib/zima.test.ts`; the storage half by its own `test/protectedFiles.test.js`.

## Phase 6 — a saved copy follows the book's current rules

A save is checked once, online, when the reader presses **Save offline**. The
KEEPING was never checked: the service worker answers `/api/books/<id>/file`
cache-first, and `/offline-reader` reads Cache Storage directly, so a book
saved while it was public stayed readable from the device after it became
members-only, read-online-only or catalogue-only, or was withdrawn.

- **The rule** is `canSaveOffline` from `resolveBookAccess()` for a NEUTRAL
  viewer (`lib/books/offline-eligibility.ts`, pure). Neutral is exact, not an
  approximation: no viewer may keep a members-only book offline (Q3), so the
  answer is a fact about the book.
- **`GET /api/books/offline-status?ids=…`** (up to 20 book ids — a device's
  whole library) answers `{ id, keep, reason }` per book. No session, no
  membership read, no cache (it exists to notice a change the `books` cache
  may not have caught up with); rate-limited per IP (`RL_OFFLINE_STATUS_PER_MIN`,
  default 60 — a college lab is many readers behind one address). A book absent
  from a SUCCESSFUL read of published books is `not-found` and goes; a failed
  read is a 503 carrying no verdicts, never an empty list. The policy columns
  are dropped only when the database says they are missing.
- **The device acts** (`revalidateOfflineBooks()`, `lib/offline.ts`) when
  `/offline-books` or `/offline-reader` opens online: every copy answered
  `keep: false` is removed, bytes and record, and the reader is told how many
  (library) or why (reader, with a link to the book page). **It removes only
  on an answer**: offline, a 5-second timeout, a 4xx/5xx or a body it does not
  recognise removes nothing, so an outage cannot empty a reader's library. The
  reader asks alongside the cache read, so an online open costs one short
  request and an offline open costs nothing.
- **`?offline=1` is refused for every book that may not be kept** — members-only
  (Phase 4) and now read-online-only too. The detail page never offered the
  button for either; this is the server saying the same thing to a request
  made by hand. A refused save shows its own message with no "Try again".
- **What it does not do, stated:** a copy stays readable OFFLINE until the
  device next opens one of those two pages online — the device cannot be told
  anything while it has no network. Nothing reaches into Cache Storage from
  the server. The shared-device rule is unchanged: a different account signing
  in removes the previous reader's copies; sign-out removes nothing.
- **Pinned by** `lib/books/offline-eligibility.test.ts` (the rule equals
  `canSaveOffline` over every file policy × audience × legacy flag),
  `app/api/books/offline-status/route.test.ts`, `lib/offline.test.ts` (removes
  only on `keep: false`; nothing on a failure, a timeout, a malformed or
  self-contradicting answer), the Phase 6 block of
  `lib/books/audience-boundary.test.ts`, and end to end by
  `e2e/institutional-offline.spec.ts` against a local stack (seeded member
  `member@ptec.local` with a Workspace identity and an active membership).

## Rollout

1. Merge (CI). Nothing changes: the switch is off.
2. On the box, set `INSTITUTIONAL_ACCESS=on` in `.env`, restart.
3. Sign in with a real `@ptec.edu.kh` Google account → the panel offers a
   request. Sign in with Gmail → it explains the PTEC account is needed.
4. A request appears under **Admin → PTEC memberships → Waiting**. Approve it
   as another librarian; the reader's dashboard shows the membership as active.
   Approving your own request is refused.

Turning the switch off hides the panel and the route again; rows stay.

Phases 4 + 5: migration 0187 is applied with the release. Every book reads
`public`, so nothing changes until a librarian chooses an audience — which
needs protected storage deployed (Q-C, above). To verify on the box with a TEST book only: set its
audience to PTEC members, then read it as an approved member (reader, no
Download), as a signed-in non-member (notice), signed out (sign-in notice),
and confirm `/api/books/<id>/download` answers 403 for both; set it back to
Everyone.

Phase 6 needs no migration and no switch: the status route answers whatever
`INSTITUTIONAL_ACCESS` says.

### Runbook — from switched off to the first members-only book

Do these in order. Each step can be stopped at, and each has its own way back.

| # | Step | Check before going on | Back out |
|---|------|------------------------|----------|
| 1 | Deploy with the switch off | `/api/me/institutional-membership` answers 404; every book page unchanged | — |
| 2 | Set `INSTITUTIONAL_ACCESS=on`, restart | Dashboard panel shows for a `@ptec.edu.kh` Google sign-in; a Gmail sign-in is told why not | Unset, restart. Rows stay |
| 3 | Approve one real request (a second librarian) | Reader's dashboard reads "active"; approving your own request is refused | Suspend the membership |
| 4 | **Q-C: deploy the storage server release, then this app.** If the keys in `ZIMA_API_KEY` and `STORAGE_SERVICE_TOKEN` are limited to folders, add `protected` to both | `curl -i https://storage-ptec.online/files/protected/x.pdf` → 403; `curl -i https://storage-ptec.online/api/protected-files/x.pdf` → 401 (a 404 on either means the old version is still running) | Roll back the app first, then the storage server; no book is members-only yet |
| 5 | Copy the test book's file address, then make ONE test book members-only | The old address, opened in a private window, is refused once Cloudflare's copy is purged or a day has passed. Member: reader, no Download, no Save offline. Non-member: notice. Signed out: sign-in notice. `/download` → 403 for all. `/api/books/<id>/file?offline=1` → 403 for the member | Set the audience back to Everyone (audited) |
| 6 | Offline check with that book | On a device that saved it while public: open Downloaded books online → "can no longer be kept offline", the row is gone; offline first → still listed (expected), removed on the next online open | As step 5 |
| 7 | Suspend the test member | Their next file request → 403 (`membership_suspended`), within the same reading session | Reactivate |
| 8 | Real books, a few at a time | Each save succeeds (a file that cannot be protected is refused); treat a book as protected a day after saving, or after a purge | Per book: back to Everyone |

**Turning everything off.** Unset `INSTITUTIONAL_ACCESS` and restart: the panel
and the membership route disappear and every members-only book is closed to
everyone (the switch never opens a restriction). To reopen a book to everyone,
set its audience back to Everyone. No migration needs reverting; 0187's column
defaults every book to `public`.
