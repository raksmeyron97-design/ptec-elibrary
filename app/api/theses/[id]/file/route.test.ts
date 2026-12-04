import { describe, it, expect, vi, beforeEach } from "vitest";

// The thesis inline-preview route must NEVER serve an attachment download: doing
// so bypasses the gated /download route (auth + Download Profile + Top-10/admin
// policy). It is also gated itself now — inline viewing requires an
// authenticated reader and enforces the same content restriction (Top-10 /
// admin-block) as the download route. These tests lock those invariants.

const {
  maybeSingle,
  createServiceClient,
  createClient,
  getUser,
  zimaFetch,
  evaluateThesisDownload,
  isVerifiedGoogleCrawler,
  getThesisLocation,
} = vi.hoisted(() => {
  const maybeSingle = vi.fn();
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  const createServiceClient = vi.fn(() => ({ from }));
  const getUser = vi.fn();
  const createClient = vi.fn(async () => ({ auth: { getUser } }));
  const zimaFetch = vi.fn();
  const evaluateThesisDownload = vi.fn();
  const isVerifiedGoogleCrawler = vi.fn();
  const getThesisLocation = vi.fn();
  return { maybeSingle, createServiceClient, createClient, getUser, zimaFetch, evaluateThesisDownload, isVerifiedGoogleCrawler, getThesisLocation };
});

vi.mock("@/lib/supabase/server", () => ({ createServiceClient, createClient }));
vi.mock("@/lib/zima", () => ({ zimaFetch }));
vi.mock("@/lib/theses/download-permission", () => ({ evaluateThesisDownload }));
vi.mock("@/lib/security/crawler", () => ({ isVerifiedGoogleCrawler }));
vi.mock("@/lib/client-ip", () => ({ clientIp: () => "203.0.113.9" }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ success: true, reset: 0 })) }));
vi.mock("@/lib/rate-limit-policy", () => ({ ratePolicy: () => ({ limit: 100, windowMs: 60000 }) }));
vi.mock("@/lib/security-log", () => ({ logSecurityEvent: vi.fn() }));
// 0181: the address lives in the service-only locations table.
vi.mock("@/lib/files/locations", () => ({ getThesisLocation }));

import { GET } from "./route";
import { NextRequest } from "next/server";

function req(url: string) {
  return new NextRequest(new URL(url, "http://localhost"));
}
const params = (id: string) => Promise.resolve({ id });

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
  maybeSingle.mockResolvedValue({
    data: {
      id: "abc-123",
      title: "A Thesis",
      has_file: true,
      is_published: true,
      status: "published",
      download_override: "inherit",
    },
    error: null,
  });
  evaluateThesisDownload.mockResolvedValue({ allowed: true, reason: "ALLOWED", effectivePolicy: "allowed" });
  getThesisLocation.mockResolvedValue({ fileUrl: "https://cdn.example/thesis.pdf", supplementaryFiles: [], contentHash: null });
  isVerifiedGoogleCrawler.mockResolvedValue(false);
  zimaFetch.mockResolvedValue({
    ok: true,
    status: 200,
    body: null,
    headers: new Headers({ "content-length": "10" }),
  });
});

describe("GET /api/theses/[id]/file", () => {
  it("redirects ?download=1 to the gated /download route without touching storage", async () => {
    const res = await GET(req("/api/theses/abc-123/file?download=1"), { params: params("abc-123") });
    expect(res.status).toBe(307);
    // Relative, with no origin — an absolute one built from `request.url`
    // resolves to the container's internal address behind the tunnel.
    expect(res.headers.get("location")).toBe("/api/theses/abc-123/download");
    expect(res.headers.get("location")).not.toMatch(/^https?:\/\//);
    // The bypass is closed: no DB read, no storage fetch, no file bytes served.
    expect(createServiceClient).not.toHaveBeenCalled();
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("rejects an anonymous inline request with 401 and never touches storage", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    const res = await GET(req("/api/theses/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(401);
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("has no crawler exception: a request that would pass the Google-crawler check is refused too (P3-1)", async () => {
    // Scholar is pointed at /theses/<slug>/fulltext.pdf, which serves an
    // OPEN-ACCESS thesis to every visitor alike. This route never asks.
    getUser.mockResolvedValue({ data: { user: null } });
    isVerifiedGoogleCrawler.mockResolvedValue(true);
    const res = await GET(req("/api/theses/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(401);
    expect(isVerifiedGoogleCrawler).not.toHaveBeenCalled();
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("blocks a content-restricted (Top-10 / admin-block) thesis with 403", async () => {
    evaluateThesisDownload.mockResolvedValue({
      allowed: false,
      reason: "TOP_TEN_RESTRICTED",
      effectivePolicy: "blocked",
    });
    const res = await GET(req("/api/theses/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(403);
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("returns 404 for an unpublished thesis", async () => {
    evaluateThesisDownload.mockResolvedValue({
      allowed: false,
      reason: "THESIS_UNPUBLISHED",
      effectivePolicy: "allowed",
    });
    const res = await GET(req("/api/theses/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(404);
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("serves the inline preview to an authed reader as a non-cacheable stream", async () => {
    const res = await GET(req("/api/theses/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toContain("inline");
    // Thesis PDFs must never enter a shared/CDN cache.
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(res.headers.get("cache-control")).toContain("private");
  });

  it("allows viewing even when the download profile is incomplete (view is not a download)", async () => {
    evaluateThesisDownload.mockResolvedValue({
      allowed: false,
      reason: "PROFILE_INCOMPLETE",
      effectivePolicy: "allowed",
    });
    const res = await GET(req("/api/theses/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(200);
  });

  // 0181 (option B): the row says whether there is a file; the ADDRESS comes
  // from the service-only locations table, read only for a cleared reader.
  it("answers 404 for a thesis without a file, without reading any address", async () => {
    maybeSingle.mockResolvedValueOnce({
      data: { id: "abc-123", title: "A Thesis", has_file: false, is_published: true, status: "published" },
      error: null,
    });
    const res = await GET(req("/api/theses/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(404);
    expect(getThesisLocation).not.toHaveBeenCalled();
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("answers 503, never 404, when the address cannot be read", async () => {
    getThesisLocation.mockRejectedValueOnce(new Error("db down"));
    const res = await GET(req("/api/theses/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(503);
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("streams from the address the locations table holds", async () => {
    const res = await GET(req("/api/theses/abc-123/file"), { params: params("abc-123") });
    expect(res.status).toBe(200);
    expect(zimaFetch).toHaveBeenCalledWith("https://cdn.example/thesis.pdf", null);
  });
});
