import { describe, it, expect, vi, beforeEach } from "vitest";

// 0181 (option B, step 2b): the publication row says WHETHER there is a hosted
// PDF (has_pdf); the ADDRESS comes from the service-only locations table,
// read only after the access decision, and before a download is counted.

const { single, rpc, createServiceClient, zimaFetch, getPublicationPdfUrl } = vi.hoisted(() => {
  const single = vi.fn();
  const eq2 = vi.fn(() => ({ single }));
  const eq1 = vi.fn(() => ({ eq: eq2 }));
  const select = vi.fn(() => ({ eq: eq1 }));
  const from = vi.fn(() => ({ select }));
  const rpc = vi.fn(() => Promise.resolve({ error: null }));
  const createServiceClient = vi.fn(() => ({ from, rpc }));
  const zimaFetch = vi.fn();
  const getPublicationPdfUrl = vi.fn();
  return { single, rpc, createServiceClient, zimaFetch, getPublicationPdfUrl };
});

vi.mock("@/lib/supabase/server", () => ({ createServiceClient }));
vi.mock("@/lib/zima", () => ({ zimaFetch }));
vi.mock("@/lib/files/locations", () => ({ getPublicationPdfUrl }));
vi.mock("@/lib/client-ip", () => ({ clientIp: () => "203.0.113.9" }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ success: true, reset: 0 })) }));
vi.mock("@/lib/rate-limit-policy", () => ({ ratePolicy: () => ({ limit: 100, windowMs: 60000 }) }));
vi.mock("@/lib/security-log", () => ({ logSecurityEvent: vi.fn() }));
vi.mock("@/lib/security/lockdown", () => ({ lockdownResponse: () => null }));

import { GET } from "./route";
import { NextRequest } from "next/server";

const req = (url: string) => new NextRequest(new URL(url, "http://localhost"));
const params = (slug: string) => Promise.resolve({ slug });
const ADDRESS = "https://api.storage-ptec.online/files/publications/a/article.pdf";

beforeEach(() => {
  vi.clearAllMocks();
  single.mockResolvedValue({
    data: {
      id: "pub-1",
      slug: "an-article",
      title: "An Article",
      has_pdf: true,
      license: "CC BY 4.0",
      allow_download: true,
      fulltext_redistributable: true,
    },
    error: null,
  });
  getPublicationPdfUrl.mockResolvedValue(ADDRESS);
  zimaFetch.mockResolvedValue({ ok: true, status: 200, body: null, headers: new Headers({ "content-length": "10" }) });
});

describe("GET /api/publications/[slug]/file", () => {
  it("answers 404 for a record without a hosted PDF, without reading any address", async () => {
    single.mockResolvedValueOnce({ data: { id: "pub-1", slug: "an-article", title: "A", has_pdf: false }, error: null });
    const res = await GET(req("/api/publications/an-article/file"), { params: params("an-article") });
    expect(res.status).toBe(404);
    expect(getPublicationPdfUrl).not.toHaveBeenCalled();
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("streams from the address the locations table holds", async () => {
    const res = await GET(req("/api/publications/an-article/file"), { params: params("an-article") });
    expect(res.status).toBe(200);
    expect(getPublicationPdfUrl).toHaveBeenCalledWith("pub-1", expect.anything());
    expect(zimaFetch).toHaveBeenCalledWith(ADDRESS, null);
  });

  it("answers 503, never 404, when the address cannot be read — and counts no download", async () => {
    getPublicationPdfUrl.mockRejectedValueOnce(new Error("db down"));
    const res = await GET(req("/api/publications/an-article/file?download=1"), { params: params("an-article") });
    expect(res.status).toBe(503);
    expect(rpc).not.toHaveBeenCalled();
    expect(zimaFetch).not.toHaveBeenCalled();
  });

  it("answers 404 when has_pdf is set but no address is stored", async () => {
    getPublicationPdfUrl.mockResolvedValueOnce(null);
    const res = await GET(req("/api/publications/an-article/file"), { params: params("an-article") });
    expect(res.status).toBe(404);
    expect(zimaFetch).not.toHaveBeenCalled();
  });
});
