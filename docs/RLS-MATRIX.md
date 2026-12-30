# Supabase RLS & Authorization Matrix

_Audited 2026-07-11 against the migration history (squashed baseline + 0053–0084)
and verified behaviorally against the hosted database (`lib/rls.test.ts`)._

## Role model

DB role helpers (SECURITY DEFINER, read `profiles.role` for `auth.uid()`):

| Helper | True for roles |
|---|---|
| `is_staff()` | staff, librarian, admin, super_admin |
| `is_librarian()` | librarian, admin, super_admin |
| `is_admin()` | admin, super_admin |
| `is_super_admin_role()` | super_admin |

PostgREST clients: `anon` (no session), `authenticated` (any signed-in user —
role differentiation happens **inside policies** via the helpers above, not
via separate Postgres roles), `service_role` (bypasses RLS entirely).

**Server-side enforcement**: every admin Server Action calls a guard from
`lib/auth-guards.ts` (`requireStaff/Librarian/Admin/SuperAdmin`,
`requirePermission(resource, level)`) before using `createServiceClient()`.
The service key exists only in server env (`SUPABASE_SERVICE_ROLE_KEY`, never
`NEXT_PUBLIC_`); `lib/supabase/server.ts` imports `server-only`. Admin panel
access additionally requires MFA/AAL2 (`app/(admin)/admin/(protected)/layout.tsx`).
High-impact admin actions are audit-logged to `admin_audit_log` via
`app/actions/audit.ts`.

## Matrix

Legend: ✅ allowed · own = only rows where `user_id = auth.uid()` ·
pub = only rows with `is_published = true` (or equivalent) · svc = service-role
only (RLS enabled, no client policies — PostgREST returns zero rows / 42501).

### Content (public catalog)

| Table | anon SELECT | auth SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|---|
| books | pub | pub (+all if admin) | admin | admin | admin |
| book_files | pub (via parent book) — **columns** `id, book_id, format, file_size_kb, has_file` only (0177); `file_url`, `content_hash`, `download_count`, `created_at` are 42501 | same | svc | svc | svc |
| catalog_books | ✅ all | ✅ all | admin | admin | admin |
| catalog_copies | ✅ all | ✅ all | admin | admin | admin |
| research_reports (theses) | pub | pub (+all if admin) | admin | admin | admin |
| publications (+authors/affiliations/authorships) | pub | pub (+admin) | svc | svc | svc |
| publication_files | ✗ no grant (0180) — attachment storage addresses | ✗ no grant (0180) | svc | svc | svc |
| publication_figures, publication_tables (0191) | pub (via parent article) | same (+admin) | svc | svc | svc |
| posts | pub ∧ visibility≠admin_only | same (+admin) | admin | admin | admin |
| learning_paths / modules / steps | pub | pub (+librarian all) | librarian | librarian | librarian |
| authors, categories, departments | ✅ all | ✅ all | admin | admin | admin |
| research_programs / faculties / cohorts / academic_years | ✅ all | ✅ all | admin | admin | admin |
| team_sections | ✅ all | ✅ all | svc | svc | svc |
| team_members | svc (0071 closed anon; page reads via service role) | admin | svc/admin | svc/admin | svc/admin |

### User-private data (owner-scoped)

| Table | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| profiles | own (+admin all) | — (signup trigger) | own, **columns full_name+avatar_url only** (grant) | — |
| saved_books | own | own | — | own |
| reading_progress | own | own | own | own |
| reading_lists | own + public lists | own | own | own |
| reading_list_books | own-list + public-list read | own-list | own-list | own-list |
| book_notes / book_annotations | own (ALL policy) | own | own | own |
| reviews | ✅ everyone | own | own | own |
| publication_reviews | pub-parent | own | own | own |
| post_likes / post_saves | own | own | — | own |
| comment_likes | ✅ everyone | own | — | own or admin |
| post_comments | non-deleted (everyone) | own (authed) | own body | own or admin |
| content_subscriptions | own | own | own | own |
| push_subscriptions | own (0081) | own | own | own |
| learning_path_enrollments / step_progress | own | own | own | own |
| book_requests | own (+service) | own | svc | svc |
| ai_usage | own read | svc | svc | svc |
| notification_reads | own | own | — | — |
| notifications | broadcast rows (authed) + admin all | svc | svc | svc |

### Logs, analytics & ops (service-role only unless noted)

| Table | Client access |
|---|---|
| download_logs | own INSERT+SELECT; admin SELECT all |
| view_logs | own SELECT; admin SELECT/DELETE; svc INSERT |
| search_queries | **svc only — RLS added in 0084** (live DB already enforced via dashboard; fresh envs were exposed before 0084) |
| search_result_clicks | svc |
| rate_limit | no RLS, but ALL revoked from anon/authenticated (42501 verified) |
| contact_messages / notes / replies / drafts / audit_logs / rate_limit | svc (RLS enabled, no policies) |
| admin_audit_log | admin SELECT/INSERT; svc |
| daily_content_views / downloads / user_signups | admin SELECT; svc write |
| content_daily_metrics / content_co_readers (0193) | **svc only** — RLS enabled, no policies, ALL revoked |
| file_health | librarian |
| role_permissions | admin SELECT; svc write |
| post_drafts / thesis_drafts | admin (ALL) |
| book_pages / book_chunks | svc (RLS enabled, no policies) |
| announcements / announcement_delivery_jobs / announcement_push_deliveries / announcement_status_history / announcement_templates | svc only — RLS enabled, no anon/authenticated policies (0100). All reads/writes go through admin Server Actions (`requirePermission("announcements"\|"announcements_push", ...)`) and the `/api/cron/publish-scheduled` sweep, both service-role. Public banner reads go through a separate cached service-role helper (`lib/announcements-public.ts`), never client-side. |
| book_rights | svc only — RLS enabled, all revoked from public/anon/authenticated, no view, no column grant (0174). Rights material: read and written only by `app/actions/book-rights.ts` (`requireAction("books.rights.review")`) and `/admin/data-quality/rights`; `lib/books/rights-boundary.test.ts` fails on any other reference. |
| book_classification_drafts | svc only — RLS enabled, all revoked (0175). Rule-read drafts of type/grade/part; `books` is anon-readable, so a draft lives here until `confirmBookClassification` (`requireAction("books.classification.review")`) writes the public columns. |
| url_redirects | anon/authenticated SELECT on the COLUMNS `old_path, target_path, status` only (column grant + `using (true)` policy, 0170) — the edge's redirect decision; `reason` is not granted (it can say `rights_removal`). No client writes: the only writer is `upsert_url_redirect()`, revoked from public/anon/authenticated (service role). |
| retired_url_queue | svc only — RLS enabled, all revoked from public/anon/authenticated (0170). Titles of removed works stay internal; read and written by `/admin/books/retired-urls` through `requireAction("books.retiredUrls.*")`. |
| ai_answer_reports | svc only — RLS enabled, all revoked from public/anon/authenticated (0197). A reader's own words, kept only when they report an answer; written by `/api/ai/report`, read at `/admin/assistant-reports` without the reader's name, deleted after 180 days. |

## Key protections verified

- **No role self-elevation**: `authenticated` UPDATE on `profiles` is revoked
  and re-granted for `full_name, avatar_url` **only**; the
  `tr_prevent_role_update` trigger is defence-in-depth on top.
- **No client-provided identity**: server actions derive `user_id` from the
  session (`auth.getUser()`), never from form input (audited 2026-07-07).
- **Service key containment**: `createServiceClient` is server-only; grep for
  `SUPABASE_SERVICE_ROLE_KEY` shows no `NEXT_PUBLIC_` leakage; the browser
  bundle only ever sees the anon key.
- **Storage**: files live in Zima Storage/R2 behind server routes
  (`/api/books/[slug]/download`, `/api/theses/[id]/file`) — download
  authorization + logging happen server-side; Supabase Storage buckets are
  not used for book files (avatars use Vercel Blob).

## Findings from this audit (2026-07-11)

1. **search_queries had no RLS in the migration history** (0058). Live DB was
   already protected (dashboard drift — anon saw 0/257 rows), but a fresh
   environment built from migrations would expose raw search terms to anon
   read/write. Fixed: migration **0084** (`ENABLE ROW LEVEL SECURITY` +
   `REVOKE ALL … FROM public, anon, authenticated`). **Pending apply** —
   safe anytime, no app change needed.
2. Everything else in the behavioral probe suite passed on the first run:
   17 sensitive tables expose zero rows to anon, 8 content tables reject
   anon inserts with 42501, `rate_limit` is grant-denied.

## Automated tests

`lib/rls.test.ts` — opt-in behavioral probes against a real instance:

```bash
set -a; source .env; set +a
RLS_PROBE=1 npx vitest run lib/rls.test.ts          # anon-level matrix
RLS_PROBE=1 RLS_PROBE_USER_JWT=<jwt> npx vitest run lib/rls.test.ts  # + authed
```

Design guarantees the suite is production-safe: reads only, plus
write-denial probes that POST an **empty object** — the request is either
rejected by RLS/grants (42501, pass) or by NOT NULL constraints (fail →
flags a real gap); no row can ever be created.

### Minting a probe JWT (authenticated-reader tests)

On the **local stack** (`supabase start`), an **ephemeral staging project**
(there is no permanent staging environment — see RUNBOOKS.md §M6 for when to
spin one up), or with a throwaway account on production:
1. `POST {SUPABASE_URL}/auth/v1/admin/generate_link` (service key) with
   `{"type":"magiclink","email":"<probe user>"}` → returns `token_hash`.
2. `POST {SUPABASE_URL}/auth/v1/verify` (anon key) with
   `{"type":"magiclink","token_hash":"…"}` → returns `access_token`.
3. Export it as `RLS_PROBE_USER_JWT`. Delete the throwaway user afterwards.

Role-differentiated cases (staff/librarian/admin/suspended) exercise the
same policies through `is_*()` helpers; test them on the local stack or an
ephemeral staging project by setting the probe user's `profiles.role` and
re-running — never mutate roles on production for testing.

### Canonical resource tables (migrations 0104–0109)

Additive consolidation layer (see `docs/CANONICAL-RESOURCES.md`). Authority
tables are public-read/admin-write like `authors`; polymorphic link tables are
public **only when the linked resource is published** (an inlined
`EXISTS(... AND is_published)` per `resource_type`, mirroring
`publication_authorships`); admins (`is_admin()`) see all.

| Table | anon SELECT | auth SELECT | write |
|---|---|---|---|
| organizations | ✅ | ✅ | super_admin |
| contributors | ✅ | ✅ | admin |
| resource_contributors | pub (of linked resource) | pub (+all if admin) | admin |
| storage_objects | ✗ no grant (0177) — 42501 | ✗ no grant (0177) | svc |
| resource_files | pub (of linked resource) | pub (+all if admin) | admin |
| subjects | ✅ (status=active) | ✅ | admin |
| resource_subjects | pub (of linked resource) | pub (+all if admin) | admin |
| resource_keywords | pub (of linked resource) | pub (+all if admin) | admin |
| resource_references | pub (of linked resource) | pub (+all if admin) | admin |
| resource_relations | pub (of source resource) | pub (+all if admin) | admin |
| `canonical_backfill_health` (view) | svc | svc | — |

`organization_id` was added to books/research_reports/publications/
catalog_books/learning_paths/posts; their existing single-tenant policies are
**unchanged** (org-scoping is deferred until a second tenant exists).

## Maintenance rule

Every migration that `CREATE TABLE`s in `public` MUST either
`ENABLE ROW LEVEL SECURITY` (+ policies) or `REVOKE ALL … FROM public, anon,
authenticated` in the same file. "Only server code touches it" is not a
protection — PostgREST exposes all public-schema tables by default.
