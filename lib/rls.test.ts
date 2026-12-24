/**
 * Behavioral RLS probes — verify the live PostgREST surface enforces the
 * policies documented in docs/RLS-MATRIX.md.
 *
 * Opt-in: these tests hit a real Supabase instance, so the normal unit run
 * skips them. Run with:
 *
 *   RLS_PROBE=1 npx vitest run lib/rls.test.ts
 *
 * Environment: NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY
 * (read from process.env; `npx dotenv -e .env -- …` or export them first).
 * Optionally RLS_PROBE_USER_JWT — an access token for a normal signed-in
 * reader — enables the authenticated-user assertions (see docs/RLS-MATRIX.md
 * §"Minting a probe JWT" for how to create one safely).
 *
 * Safety: every probe is read-only except the write-denial probes, which
 * POST an EMPTY object. Outcomes are either 42501 (RLS/grant denial — pass)
 * or a NOT NULL constraint violation (23502 — fail, flags a policy gap);
 * neither can persist a row. Safe against production.
 */
import { describe, it, expect } from "vitest";

const RUN = !!process.env.RLS_PROBE;
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const USER_JWT = process.env.RLS_PROBE_USER_JWT ?? "";

function headers(token: string) {
  return {
    apikey: ANON,
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

async function rowsVisible(table: string, token: string): Promise<number> {
  const res = await fetch(`${URL_}/rest/v1/${table}?limit=1`, {
    headers: { ...headers(token), Prefer: "count=exact" },
  });
  if (res.status === 401 || res.status === 403) return 0; // grant-level denial
  const range = res.headers.get("content-range") ?? "*/0";
  return Number(range.split("/")[1] ?? 0);
}

async function insertDenied(table: string, token: string): Promise<boolean> {
  const res = await fetch(`${URL_}/rest/v1/${table}`, {
    method: "POST",
    headers: headers(token),
    body: "{}",
  });
  if (res.ok) return false; // would be a real policy gap
  const body = (await res.json().catch(() => ({}))) as { code?: string };
  // 42501 = RLS / privilege denial. Anything else (e.g. 23502 NOT NULL)
  // means the request was *allowed* past authorization and only failed on
  // data constraints — that is a gap, so report it as not-denied.
  return body.code === "42501";
}

// Tables that must expose ZERO rows to anonymous clients.
const ANON_ZERO_TABLES = [
  "profiles",
  "contact_messages",
  "search_queries",
  "push_subscriptions",
  "ai_usage",
  "admin_audit_log",
  "book_notes",
  "book_annotations",
  "reading_progress",
  "saved_books",
  "download_logs",
  "view_logs",
  // 0193 — per-record daily figures and same-reader pairs; service role only.
  "content_daily_metrics",
  "content_co_readers",
  "book_requests",
  "notifications",
  "search_result_clicks",
  // 0071 closed anon reads; 0144 reopened them with a base-table policy that
  // exposed private phone numbers; 0178 closed them again. The public
  // directory is team_members_public (positive control below).
  "team_members",
  "team_members_with_email", // admin view (security_invoker) — 0178

  "role_permissions",
  // 0100 Announcement Center — service-role only, no anon/authenticated policies.
  "announcements",
  "announcement_delivery_jobs",
  "announcement_push_deliveries",
  "announcement_status_history",
  "announcement_templates",
  // 0177 — storage addresses (url/object_key) Zima serves without
  // credentials; no anon/authenticated privilege at all.
  "storage_objects",
  // 0179 — institutional memberships; service role only, no policies.
  "institutional_memberships",
  // 0180 — publication attachments (file_url); service role only.
  "publication_files",
  // 0181 — thesis / publication file addresses (option B); service role only.
  "research_report_locations",
  "publication_locations",
];

// Tables anonymous users must NOT be able to write to (content tables).
const ANON_WRITE_DENIED = [
  "books",
  "posts",
  "research_reports",
  "publications",
  "reviews",
  "profiles",
  "categories",
  "departments",
  // Canonical resource model (0104–0108) — public SELECT is intentional
  // (published-scoped policies + explicit grants), EXCEPT storage_objects,
  // which 0177 closed entirely (it is also in ANON_ZERO_TABLES and stays here
  // because the write invariant still holds). These belong here, not in
  // ANON_ZERO_TABLES: the invariant is that anon can never WRITE them.
  "organizations",
  "contributors",
  "resource_contributors",
  "storage_objects",
  "resource_files",
  "subjects",
  "resource_keywords",
  "resource_references",
  // 0085/0125 — public read of published figures; writes are admin-only.
  "publication_figures",
  // 0191 — the same rule as the figures.
  "publication_tables",
];

describe.skipIf(!RUN)("RLS behavioral probes (live PostgREST)", () => {
  it("has probe configuration", () => {
    expect(URL_, "NEXT_PUBLIC_SUPABASE_URL missing").toBeTruthy();
    expect(ANON, "NEXT_PUBLIC_SUPABASE_ANON_KEY missing").toBeTruthy();
  });

  describe("anonymous", () => {
    it.each(ANON_ZERO_TABLES)("%s exposes zero rows", async (table) => {
      expect(await rowsVisible(table, ANON)).toBe(0);
    });

    it("published content is readable (positive control)", async () => {
      // Guards against the suite "passing" because the API is down.
      expect(await rowsVisible("books", ANON)).toBeGreaterThan(0);
      expect(await rowsVisible("categories", ANON)).toBeGreaterThan(0);
    });

    it("rate_limit is denied at the grant level", async () => {
      const res = await fetch(`${URL_}/rest/v1/rate_limit?limit=1`, {
        headers: headers(ANON),
      });
      expect([401, 403]).toContain(res.status);
    });

    it.each(ANON_WRITE_DENIED)("cannot insert into %s", async (table) => {
      expect(await insertDenied(table, ANON)).toBe(true);
    });

    // 0178 — the team directory still answers through the masked public
    // view; without this, "team_members exposes zero rows" would also pass
    // if the view itself broke and the About pages emptied.
    it("team_members_public still answers anon (positive control for 0178)", async () => {
      expect(await rowsVisible("team_members_public", ANON)).toBeGreaterThan(0);
    });

    // 0177 — book_files is readable by named columns only. A storage address
    // (file_url) is a grant-level denial, directly or through an embed; the
    // columns public readers use still answer. The positive half guards
    // against the probe "passing" because the whole table is closed.
    it("book_files answers the granted columns, including has_file", async () => {
      const res = await fetch(`${URL_}/rest/v1/book_files?select=id,book_id,format,file_size_kb,has_file&limit=1`, {
        headers: headers(ANON),
      });
      expect(res.status).toBe(200);
    });

    it.each([
      ["book_files?select=file_url&limit=1"],
      ["book_files?select=*&limit=1"],
      ["book_files?select=content_hash&limit=1"],
      ["books?select=id,book_files(file_url)&limit=1"],
      ["books_with_stats?select=id,book_files(format,file_url)&limit=1"],
    ])("%s is denied at the grant level", async (path) => {
      const res = await fetch(`${URL_}/rest/v1/${path}`, { headers: headers(ANON) });
      expect([401, 403]).toContain(res.status);
      const body = (await res.json().catch(() => ({}))) as { code?: string };
      expect(body.code).toBe("42501");
    });
  });

  describe.skipIf(!USER_JWT)("authenticated reader", () => {
    it("still cannot read other users' private tables beyond own rows", async () => {
      // A fresh probe user owns no rows anywhere, so visible-count must be 0.
      for (const table of [
        "contact_messages",
        "admin_audit_log",
        "search_queries",
        "role_permissions",
      ]) {
        expect(await rowsVisible(table, USER_JWT), table).toBe(0);
      }
    });

    it("cannot read a storage address (0177)", async () => {
      for (const path of ["book_files?select=file_url&limit=1", "storage_objects?select=url&limit=1"]) {
        const res = await fetch(`${URL_}/rest/v1/${path}`, { headers: headers(USER_JWT) });
        expect(res.ok, path).toBe(false);
        const body = (await res.json().catch(() => ({}))) as { code?: string };
        expect(body.code, path).toBe("42501");
      }
    });

    it("cannot write to content tables", async () => {
      for (const table of ["books", "posts", "research_reports", "categories"]) {
        expect(await insertDenied(table, USER_JWT), table).toBe(true);
      }
    });

    it("cannot self-elevate via profiles.role", async () => {
      // Column grants limit authenticated UPDATE to full_name/avatar_url;
      // PATCHing role must be rejected (42501) — never applied.
      //
      // Aimed at the caller's OWN row (the `sub` of their token). This used
      // to send `id=eq.self`, which is not a uuid: PostgREST refused it with
      // 22P02 before any privilege was checked, so the probe could never
      // observe the denial it exists to prove.
      const sub = JSON.parse(Buffer.from(USER_JWT.split(".")[1], "base64url").toString("utf8")).sub as string;
      expect(sub, "token has no sub").toMatch(/^[0-9a-f-]{36}$/i);
      const res = await fetch(`${URL_}/rest/v1/profiles?id=eq.${sub}`, {
        method: "PATCH",
        headers: headers(USER_JWT),
        body: JSON.stringify({ role: "super_admin" }),
      });
      expect(res.ok).toBe(false);
      const body = (await res.json().catch(() => ({}))) as { code?: string };
      // 42501 privilege denial (column grant) — the filter never even runs.
      expect(body.code).toBe("42501");
    });
  });
});
