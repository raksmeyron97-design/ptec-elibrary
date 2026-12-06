import { beforeEach, describe, expect, it, vi } from "vitest";

// /api/books/offline-status — the device deletes saved copies on this answer,
// so the suite pins the three things that make that safe: viewer-neutral
// (no session read), fresh (no cache), and a failed read is a 503 with no
// verdicts — never an empty list a client would read as "every book is gone".

const { createServiceClient, createClient, rateLimit, query, select, inIds, eqPublished, logSecurityEvent } =
  vi.hoisted(() => {
    const query = vi.fn();
    const eqPublished = vi.fn(() => query());
    const inIds = vi.fn(() => ({ eq: eqPublished }));
    const select = vi.fn(() => ({ in: inIds }));
    const from = vi.fn(() => ({ select }));
    return {
      createServiceClient: vi.fn(() => ({ from })),
      createClient: vi.fn(),
      rateLimit: vi.fn(),
      query,
      select,
      inIds,
      eqPublished,
      logSecurityEvent: vi.fn(),
    };
  });

vi.mock("@/lib/supabase/server", () => ({ createServiceClient, createClient }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit }));
vi.mock("@/lib/rate-limit-policy", () => ({ ratePolicy: () => ({ limit: 60, windowMs: 60_000 }) }));
vi.mock("@/lib/client-ip", () => ({ clientIp: () => "203.0.113.9" }));
vi.mock("@/lib/security-log", () => ({ logSecurityEvent }));

import { GET } from "./route";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ask = (ids: string) => GET(new Request(`http://localhost/api/books/offline-status?ids=${ids}`));
const files = [{ file_url: "books/x/a.pdf", format: "pdf" }];

beforeEach(() => {
  vi.clearAllMocks();
  rateLimit.mockResolvedValue({ success: true });
  query.mockResolvedValue({
    data: [
      { id: A, file_access: "public", allow_download: true, audience_scope: "public", book_files: files },
      { id: B, file_access: "public", allow_download: true, audience_scope: "ptec_members", book_files: files },
    ],
    error: null,
  });
});

describe("GET /api/books/offline-status", () => {
  it("answers per book: keep the public one, remove the members-only one and the unpublished one", async () => {
    const res = await ask(`${A},${B},${C}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect((await res.json()).books).toEqual([
      { id: A, keep: true, reason: "allowed" },
      { id: B, keep: false, reason: "members-only" },
      { id: C, keep: false, reason: "not-found" },
    ]);
    expect(inIds).toHaveBeenCalledWith("id", [A, B, C]);
    expect(eqPublished).toHaveBeenCalledWith("is_published", true);
  });

  it("is viewer-neutral: it never opens a session", async () => {
    await ask(A);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("a failed read is a 503 with NO verdicts — never an empty list", async () => {
    query.mockResolvedValue({ data: null, error: { code: "57014", message: "statement timeout" } });
    const res = await ask(`${A},${B}`);
    expect(res.status).toBe(503);
    expect((await res.json()).books).toBeUndefined();
    // Not retried without a column: only a MISSING column is a certainty.
    expect(select).toHaveBeenCalledTimes(1);
  });

  it("drops a policy column only when the database says it is missing", async () => {
    query
      .mockResolvedValueOnce({ data: null, error: { code: "42703", message: "column books.audience_scope does not exist" } })
      .mockResolvedValueOnce({
        data: [{ id: A, file_access: "read_online", allow_download: false, book_files: files }],
        error: null,
      });
    const res = await ask(A);
    expect(res.status).toBe(200);
    expect((await res.json()).books).toEqual([{ id: A, keep: false, reason: "read-online-only" }]);
    expect(String((select.mock.calls[0] as unknown[])[0])).toContain("audience_scope");
    expect(String((select.mock.calls[1] as unknown[])[0])).not.toContain("audience_scope");
  });

  it("refuses a request it does not answer, before any read", async () => {
    for (const ids of ["", "foundations-of-education", `${A},not-a-uuid`]) {
      expect((await ask(ids)).status).toBe(400);
    }
    expect(createServiceClient).not.toHaveBeenCalled();
  });

  it("is rate limited, and a refusal reads nothing", async () => {
    rateLimit.mockResolvedValue({ success: false });
    expect((await ask(A)).status).toBe(429);
    expect(createServiceClient).not.toHaveBeenCalled();
    expect(logSecurityEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "rate_limited" }));
  });
});
