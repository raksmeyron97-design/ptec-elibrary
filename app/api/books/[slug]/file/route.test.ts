import { describe, it, expect, vi, beforeEach } from "vitest";

// The book inline-preview route must NEVER serve an attachment download.
// Doing so bypasses the gated /download route, which is where the per-book
// download policy (allow_download, migration 0131) is enforced and where a
// download is counted. `?download=1` used to be answered here with
// `Content-Disposition: attachment` — this suite locks that bypass closed.

const {
  createServiceClient,
  createClient,
  getUser,
  zimaFetch,
  isVerifiedGoogleCrawler,
  maybeSingle,
  rateLimit,
  ratePolicy,
} = vi.hoisted(() => {
  const maybeSingle = vi.fn();
  const eqPublished = vi.fn(() => ({ maybeSingle }));
  const eqId = vi.fn(() => ({ eq: eqPublished }));
  const select = vi.fn(() => ({ eq: eqId }));
  const from = vi.fn(() => ({ select }));
  const createServiceClient = vi.fn(() => ({ from }));
  const getUser = vi.fn();
  const createClient = vi.fn(async () => ({ auth: { getUser } }));
  return {
    createServiceClient,
    createClient,
    getUser,
    zimaFetch: vi.fn(),
    isVerifiedGoogleCrawler: vi.fn(),
    maybeSingle,
    rateLimit: vi.fn(async (..._args: unknown[]) => ({ success: true, reset: 0 })),
    ratePolicy: vi.fn((..._args: unknown[]) => ({ limit: 100, windowMs: 60000 })),
  };
});

vi.mock("@/lib/supabase/server", () => ({ createServiceClient, createClient }));
vi.mock("@/lib/zima", () => ({ zimaFetch }));
vi.mock("@/lib/security/crawler", () => ({ isVerifiedGoogleCrawler }));
vi.mock("@/lib/client-ip", () => ({ clientIp: () => "203.0.113.9" }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit }));
vi.mock("@/lib/rate-limit-policy", () => ({ ratePolicy }));
vi.mock("@/lib/security-log", () => ({ logSecurityEvent }));
vi.mock("@/lib/security/lockdown", () => ({ lockdownResponse: () => null }));
// unstable_cache wraps the book lookup. In these tests it must be a
// pass-through so each case controls the row it gets back.
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
const { getMembershipViewer, logSecurityEvent } = vi.hoisted(() => ({
  getMembershipViewer: vi.fn(),
  logSecurityEvent: vi.fn(),
}));
vi.mock("@/lib/institutional/membership-server", () => ({ getMembershipViewer }));

import { GET } from "./route";

const req = (url: string) => new Request(new URL(url, "http://localhost"));
const params = (slug: string) => Promise.resolve({ slug });

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
  isVerifiedGoogleCrawler.mockResolvedValue(false);
  rateLimit.mockResolvedValue({ success: true, reset: 0 });
  ratePolicy.mockReturnValue({ limit: 100, windowMs: 60000 });
  maybeSingle.mockResolvedValue({
    data: {
      title: "A Book",
      book_files: [{ file_url: "https://cdn.example/a.pdf", format: "pdf" }],
    },
    error: null,
  });
  zimaFetch.mockResolvedValue({
    ok: true,
    status: 206,
    body: null,
    headers: new Headers({ "content-length": "1024", "content-range": "bytes 0-1023/9999" }),
  });
});

describe("GET /api/books/[slug]/file", () => {
  it("redirects ?download=1 to the gated /download route without touching storage", async () => {
    const res = await GET(req("/api/books/abc-123/file?download=1"), { params: params("abc-123") });

    expect(res.status).toBe(307);
    // RELATIVE, with no origin. An absolute Location built from `request.url`
    // resolves to whatever the server sees, which behind the Cloudflare Tunnel
    // is the container's own bind address — production briefly served
    // `Location: https://0.0.0.0:3000/...`, which no browser can follow.
    expect(res.headers.get("location")).toBe("/api/books/abc-123/download");
    expect(res.headers.get("location")).not.toMatch(/^https?:\/\//);
    // The bypass is closed: no auth round-trip, no DB read, no storage fetch,
    // and above all no bytes. The refusal costs nothing.
    expect(createServiceClient).not.toHaveBeenCalled();
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("redirects before the auth check, so an anonymous caller cannot probe it either", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const res = await GET(req("/api/books/abc-123/file?download=1"), { params: params("abc-123") });
    expect(res.status).toBe(307);
    // RELATIVE, with no origin. An absolute Location built from `request.url`
    // resolves to whatever the server sees, which behind the Cloudflare Tunnel
    // is the container's own bind address — production briefly served
    // `Location: https://0.0.0.0:3000/...`, which no browser can follow.
    expect(res.headers.get("location")).toBe("/api/books/abc-123/download");
    expect(res.headers.get("location")).not.toMatch(/^https?:\/\//);
  });

  it("still refuses an anonymous reader on the inline path", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(401);
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("has no crawler exception: a request that would pass the Google-crawler check is refused too (P3-1)", async () => {
    // Books publish no citation_pdf_url (SEO Phase 3), so nothing points a
    // crawler here; the exception that let one in without a session is gone.
    getUser.mockResolvedValue({ data: { user: null } });
    isVerifiedGoogleCrawler.mockResolvedValue(true);
    const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(401);
    expect(isVerifiedGoogleCrawler).not.toHaveBeenCalled();
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  // ── Large-PDF delivery (docs/LARGE-PDF-PERFORMANCE-AUDIT.md) ───────────
  //
  // pdf.js reads a book in byte ranges, so this route is hit many times for one
  // book. Metering every chunk as a fresh "file read" made a reader exceed
  // their own 30/min limit before the first page of a large book finished.

  it("meters a ranged continuation against fileRange, not fileRead", async () => {
    const res = await GET(
      new Request(new URL("/api/books/abc-123/file", "http://localhost"), {
        headers: { Range: "bytes=0-524287" },
      }),
      { params: params("abc-123") },
    );

    expect(ratePolicy).toHaveBeenCalledWith("fileRange");
    expect(ratePolicy).not.toHaveBeenCalledWith("fileRead");
    // A separate bucket, so range traffic cannot exhaust the open-document one.
    expect(String(rateLimit.mock.calls[0][0])).toMatch(/^book-file-range:/);
    expect(res.status).toBe(206);
  });

  it("meters opening the document against fileRead", async () => {
    zimaFetch.mockResolvedValue({
      ok: true,
      status: 200,
      body: null,
      headers: new Headers({ "content-length": "9999" }),
    });
    await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });

    expect(ratePolicy).toHaveBeenCalledWith("fileRead");
    expect(String(rateLimit.mock.calls[0][0])).toMatch(/^book-file:/);
  });

  it("forwards the Range header to storage rather than fetching the whole file", async () => {
    await GET(
      new Request(new URL("/api/books/abc-123/file", "http://localhost"), {
        headers: { Range: "bytes=1048576-1572863" },
      }),
      { params: params("abc-123") },
    );
    expect(zimaFetch).toHaveBeenCalledWith("https://cdn.example/a.pdf", "bytes=1048576-1572863");
  });

  it("passes 206 and Content-Range straight through — pdf.js needs both", async () => {
    const res = await GET(
      new Request(new URL("/api/books/abc-123/file", "http://localhost"), {
        headers: { Range: "bytes=0-1023" },
      }),
      { params: params("abc-123") },
    );
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-1023/9999");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
  });

  it("still refuses a ranged request when its own bucket is exhausted", async () => {
    rateLimit.mockResolvedValue({ success: false, reset: Date.now() + 1000 });
    const res = await GET(
      new Request(new URL("/api/books/abc-123/file", "http://localhost"), {
        headers: { Range: "bytes=0-1023" },
      }),
      { params: params("abc-123") },
    );
    expect(res.status).toBe(429);
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("never caches the session — auth is re-checked on every chunk", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const res = await GET(
      new Request(new URL("/api/books/abc-123/file", "http://localhost"), {
        headers: { Range: "bytes=0-1023" },
      }),
      { params: params("abc-123") },
    );
    expect(res.status).toBe(401);
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  // ── Legacy R2 records on a deployment with no R2 ──────────────────────────
  // The seeded book's file_url is a bare legacy key. Presigning it with an
  // empty bucket threw inside the AWS SDK and escaped as an unhandled 500,
  // which is how the one readable book on a fresh checkout answered.
  describe("a legacy R2 key when R2 is not configured", () => {
    beforeEach(() => {
      vi.stubEnv("R2_ACCOUNT_ID", "");
      vi.stubEnv("R2_BUCKET_NAME", "");
      vi.stubEnv("R2_ACCESS_KEY_ID", "");
      vi.spyOn(console, "warn").mockImplementation(() => {});
      maybeSingle.mockResolvedValue({
        data: {
          title: "Foundations of Education",
          book_files: [{ file_url: "books/seed/foundations-of-education.pdf", format: "pdf" }],
        },
        error: null,
      });
    });

    it("never throws and never answers 500", async () => {
      const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
      expect(res.status).not.toBe(500);
      expect(res.status).toBeLessThan(500);
    });

    it("answers an honest 404 when the development placeholder is switched off", async () => {
      vi.stubEnv("DEV_PLACEHOLDER_PDF", "off");
      const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("File not found in storage");
    });

    it("answers 404 in production, where the placeholder cannot exist", async () => {
      vi.stubEnv("NODE_ENV", "production");
      const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
      expect(res.status).toBe(404);
    });

    it("serves a labelled placeholder in development so the reader is openable", async () => {
      const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
      expect(res.status).toBe(200);
      expect(res.headers.get("x-ptec-placeholder")).toBe("development");
      expect(res.headers.get("content-type")).toBe("application/pdf");
      const body = Buffer.from(await res.arrayBuffer()).toString("latin1");
      expect(body.startsWith("%PDF")).toBe(true);
      expect(body).toContain("Development placeholder - not library content");
    });

    it("keeps the inline-only rule — a placeholder is still never an attachment", async () => {
      const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
      expect(res.headers.get("content-disposition")).toContain("inline");
      expect(res.headers.get("content-disposition")).not.toContain("attachment");
    });

    it("still refuses an anonymous reader before reaching storage at all", async () => {
      getUser.mockResolvedValue({ data: { user: null } });
      const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
      expect(res.status).toBe(401);
    });
  });

  it("never emits an attachment disposition — the source string is inline only", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const source = readFileSync(
      join(process.cwd(), "app/api/books/[slug]/file/route.ts"),
      "utf8",
    );
    // A source scan, because the only way back to a download here is someone
    // reintroducing the disposition. There is exactly one Content-Disposition
    // value built in this file and it must be `inline`.
    expect(source).not.toMatch(/attachment; filename/);
  });
});

// ── 0151: catalogue record only ─────────────────────────────────────────────
//
// Behavioural, because the source scans in
// lib/books/file-access-boundary.test.ts can only see a gate that is missing
// or misordered — not one that is present and neutered.
//
// This route is the one the VIEWER fetches, so a refusal here is what makes
// "no reader" true rather than merely undrawn.

describe("GET /api/books/[slug]/file — file_access = catalogue_only", () => {
  const catalogueOnly = () =>
    maybeSingle.mockResolvedValue({
      data: {
        title: "A Book",
        file_access: "catalogue_only",
        book_files: [{ file_url: "https://cdn.example/a.pdf", format: "pdf" }],
      },
      error: null,
    });

  it("refuses a SIGNED-IN reader with 403 and fetches no bytes", async () => {
    catalogueOnly();
    const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });

    expect(res.status).toBe(403);
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("refuses a request that would pass the Google-crawler check too", async () => {
    // There is no crawler exception any more (P3-1), and the catalogue-only
    // refusal sits above the session check regardless: a crawler fetching the
    // file would let a search engine host a cached copy of the very thing the
    // setting withholds.
    catalogueOnly();
    getUser.mockResolvedValue({ data: { user: null } });
    isVerifiedGoogleCrawler.mockResolvedValue(true);

    const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });

    expect(res.status).toBe(403);
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("gives an ANONYMOUS visitor the same 403, not a 401", async () => {
    // The policy is a property of the BOOK, not of who is asking, so the
    // answer must not depend on session state. A 401 here would tell an
    // anonymous caller that signing in might help. It would not.
    catalogueOnly();
    getUser.mockResolvedValue({ data: { user: null } });
    isVerifiedGoogleCrawler.mockResolvedValue(false);

    const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });

    expect(res.status).toBe(403);
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("does not even open a session for a withdrawn book", async () => {
    // The gate sits above the auth round-trip, so the refusal costs nothing.
    catalogueOnly();
    await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
    expect(getUser).not.toHaveBeenCalled();
  });

  it("still serves a read-online-only book — the viewer must keep working", async () => {
    // The distinction 0151 exists to make: read_online streams,
    // catalogue_only does not.
    maybeSingle.mockResolvedValue({
      data: {
        title: "A Book",
        file_access: "read_online",
        book_files: [{ file_url: "https://cdn.example/a.pdf", format: "pdf" }],
      },
      error: null,
    });
    const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(206);
    expect(zimaFetch).toHaveBeenCalled();
  });

  it("refuses ?offline=1 for a read-online-only book — it streams, it is not kept (Phase 6)", async () => {
    maybeSingle.mockResolvedValue({
      data: {
        title: "A Book",
        file_access: "read_online",
        book_files: [{ file_url: "https://cdn.example/a.pdf", format: "pdf" }],
      },
      error: null,
    });
    const res = await GET(req("/api/books/abc-123/file?offline=1"), { params: params("abc-123") });
    expect(res.status).toBe(403);
    expect((await res.json()).reason).toBe("offline-not-allowed");
    expect(zimaFetch).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "download_blocked" }));
  });

  it("still answers ?offline=1 for a book that may be kept", async () => {
    const res = await GET(req("/api/books/abc-123/file?offline=1"), { params: params("abc-123") });
    expect(res.status).toBe(206);
    expect(zimaFetch).toHaveBeenCalled();
  });

  it("still serves a book whose file_access is absent", async () => {
    // Already the default fixture, asserted explicitly: a pre-0151 row, or a
    // select that fell back, must never read as restricted.
    const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(206);
    expect(zimaFetch).toHaveBeenCalled();
  });
});

// ── Institutional Book Access, Phase 4: audience_scope (0187) ───────────────
//
// The membership is read on EVERY request, ranged or not, and never cached:
// suspending a member stops their next range request. Catalogue-only stays
// closed whatever the audience, and nothing members-only is saved offline.

describe("GET /api/books/[slug]/file — audience_scope (members-only)", () => {
  const book = (over: Record<string, unknown> = {}) =>
    maybeSingle.mockResolvedValue({
      data: {
        title: "A Book",
        file_access: "public",
        audience_scope: "ptec_members",
        book_files: [{ file_url: "https://cdn.example/a.pdf", format: "pdf" }],
        ...over,
      },
      error: null,
    });
  const active = (type = "student") => ({ kind: "signed_in", standing: { kind: "active", type, validUntil: null } });
  const ranged = (url: string) =>
    new Request(new URL(url, "http://localhost"), { headers: { range: "bytes=0-1023" } });

  beforeEach(() => {
    vi.stubEnv("INSTITUTIONAL_ACCESS", "on");
    getMembershipViewer.mockResolvedValue(active());
  });

  it("asks the database for the audience in the same cached read as the file", async () => {
    book();
    await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
    const select = (createServiceClient.mock.results[0].value as { from: (t: string) => { select: { mock: { calls: string[][] } } } }).from("books").select;
    expect(select.mock.calls[0][0]).toContain("audience_scope");
  });

  it("serves an active member, and reads the membership on every range request", async () => {
    book();
    expect((await GET(ranged("/api/books/abc-123/file"), { params: params("abc-123") })).status).toBe(206);
    expect((await GET(ranged("/api/books/abc-123/file"), { params: params("abc-123") })).status).toBe(206);
    expect(getMembershipViewer).toHaveBeenCalledTimes(2);
  });

  it("a member suspended between two range requests is refused the second", async () => {
    book();
    expect((await GET(ranged("/api/books/abc-123/file"), { params: params("abc-123") })).status).toBe(206);
    getMembershipViewer.mockResolvedValue({ kind: "signed_in", standing: { kind: "suspended" } });
    zimaFetch.mockClear();
    const res = await GET(ranged("/api/books/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ reason: "members-only", denial: "membership_suspended" });
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it.each([
    [{ kind: "signed_in", standing: { kind: "can_request" } }, "membership_not_found"],
    [{ kind: "signed_in", standing: { kind: "pending", requestedType: "student", requestedAt: "x" } }, "membership_pending"],
    [{ kind: "signed_in", standing: { kind: "expired", type: "student", validUntil: "x" } }, "membership_expired"],
    [{ kind: "signed_in", standing: { kind: "not_workspace", reason: "no_google_identity" } }, "workspace_identity_required"],
    [{ kind: "unavailable" }, "membership_unavailable"],
  ])("refuses %o with %s, before any storage call", async (viewer, denial) => {
    book();
    getMembershipViewer.mockResolvedValue(viewer);
    const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(403);
    expect((await res.json()).denial).toBe(denial);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(zimaFetch).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "download_blocked" }));
  });

  it("a student-only book refuses an active STAFF member", async () => {
    book({ audience_scope: "ptec_students" });
    getMembershipViewer.mockResolvedValue(active("staff"));
    const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(403);
    expect((await res.json()).denial).toBe("student_membership_required");
  });

  it("an anonymous visitor gets 401 — signing in may help, unlike catalogue-only", async () => {
    book();
    getUser.mockResolvedValue({ data: { user: null } });
    const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(401);
    expect(getMembershipViewer).not.toHaveBeenCalled();
  });

  it("with INSTITUTIONAL_ACCESS off the book is closed to everyone, and no membership is read", async () => {
    vi.stubEnv("INSTITUTIONAL_ACCESS", "off");
    book();
    const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(403);
    expect((await res.json()).denial).toBe("institutional_access_off");
    expect(getMembershipViewer).not.toHaveBeenCalled();
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("refuses ?offline=1 even to an active member — no offline copy of a members-only book", async () => {
    book();
    const res = await GET(req("/api/books/abc-123/file?offline=1"), { params: params("abc-123") });
    expect(res.status).toBe(403);
    expect((await res.json()).denial).toBe("offline_not_allowed");
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("an unrecognised audience admits nobody", async () => {
    book({ audience_scope: "everyone_really" });
    const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(403);
    expect((await res.json()).denial).toBe("audience_unrecognised");
  });

  it("catalogue-only stays closed to an active member, before the session is even read", async () => {
    book({ file_access: "catalogue_only" });
    const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(403);
    expect(getUser).not.toHaveBeenCalled();
    expect(getMembershipViewer).not.toHaveBeenCalled();
  });

  it("a public book never reads a membership — the hot path is unchanged", async () => {
    book({ audience_scope: "public" });
    expect((await GET(req("/api/books/abc-123/file"), { params: params("abc-123") })).status).toBe(206);
    expect(getMembershipViewer).not.toHaveBeenCalled();
  });

  it("falls back only when the audience column is MISSING, not on any error", async () => {
    // A transient error must not be retried without the column: the retry
    // would read a members-only book as public.
    maybeSingle.mockResolvedValueOnce({ data: null, error: { code: "57014", message: "statement timeout" } });
    const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(404);
    expect(maybeSingle).toHaveBeenCalledTimes(1);
  });

  it("a database without 0187 serves as before (no book can be members-only there)", async () => {
    maybeSingle
      .mockResolvedValueOnce({ data: null, error: { code: "42703", message: "column books.audience_scope does not exist" } })
      .mockResolvedValueOnce({
        data: { title: "A Book", file_access: "public", book_files: [{ file_url: "https://cdn.example/a.pdf", format: "pdf" }] },
        error: null,
      });
    const res = await GET(req("/api/books/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(206);
  });
});
