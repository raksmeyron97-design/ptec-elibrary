import { beforeEach, describe, expect, it, vi } from "vitest";
import { getPublicBookMetrics, getPublicMetricsBook } from "@/lib/metrics/public-book";
import BookMetricsPage, { generateMetadata } from "./page";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); },
}));
vi.mock("next-intl/server", () => ({ setRequestLocale: () => {}, getTranslations: async () => (key: string) => key }));
vi.mock("@/i18n/navigation", () => ({ Link: () => null }));
vi.mock("@/lib/resources/connections", () => ({ resolveSubjectLinks: async () => [], hubLinkLabel: () => "" }));
vi.mock("@/lib/system-settings/config", () => ({ getOrgIdentity: async () => ({ siteName: "PTEC Library" }) }));
vi.mock("@/lib/metrics/public-book", () => ({
  getPublicMetricsBook: vi.fn(),
  getPublicBookMetrics: vi.fn(),
  getBookRank: vi.fn(async () => null),
}));

const props = (slug: string, locale = "en") => ({ params: Promise.resolve({ slug, locale }) });
const book = { id: "b", title: "A book", slug: "a-book", coverUrl: null, author: null, category: null, addedAt: "2026-01-01", readable: true };

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("/books/[slug]/metrics", () => {
  it("is not found while the switch is off, and reads nothing", async () => {
    vi.stubEnv("PUBLIC_METRICS", "");
    vi.mocked(getPublicMetricsBook).mockResolvedValue(book);
    await expect(BookMetricsPage(props("a-book"))).rejects.toThrow("NOT_FOUND");
    expect(await generateMetadata(props("a-book"))).toEqual({ robots: { index: false } });
    expect(getPublicMetricsBook).not.toHaveBeenCalled();
  });

  it("is not found for a book that is not published", async () => {
    vi.stubEnv("PUBLIC_METRICS", "on");
    vi.mocked(getPublicMetricsBook).mockResolvedValue(null);
    await expect(BookMetricsPage(props("hidden"))).rejects.toThrow("NOT_FOUND");
    expect(getPublicBookMetrics).not.toHaveBeenCalled();
  });

  it("is noindex, follow, and canonical to itself in its own language", async () => {
    vi.stubEnv("PUBLIC_METRICS", "on");
    vi.mocked(getPublicMetricsBook).mockResolvedValue(book);
    const km = await generateMetadata(props("a-book", "km"));
    expect(km.robots).toEqual({ index: false, follow: true });
    expect(km.alternates?.canonical).toMatch(/\/km\/books\/a-book\/metrics$/);
    expect(km.alternates).not.toHaveProperty("languages");
  });
});
