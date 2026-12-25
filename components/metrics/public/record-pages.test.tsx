import { beforeEach, describe, expect, it, vi } from "vitest";
import ThesisPage, { generateMetadata as thesisMeta } from "@/app/[locale]/(public)/theses/[slug]/metrics/page";
import JournalPage, { generateMetadata as journalMeta } from "@/app/[locale]/(public)/journals/[slug]/metrics/page";
import ArticlePage, { generateMetadata as articleMeta } from "@/app/[locale]/(public)/journals/articles/[slug]/metrics/page";
import { getJournalBySlug } from "@/lib/journals/data";
import { getPublicMetricsArticle } from "@/lib/metrics/public-article";
import { getPublicJournalMetrics } from "@/lib/metrics/public-journal";
import { getPublicArticleMetrics, getPublicThesisMetrics } from "@/lib/metrics/public-read";
import { readThesisBySlug } from "@/lib/theses/record.server";
import MetricsLink from "./MetricsLink";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); },
}));
vi.mock("next-intl/server", () => ({ setRequestLocale: () => {}, getTranslations: async () => (key: string) => key }));
vi.mock("@/i18n/navigation", () => ({ Link: () => null }));
vi.mock("@/lib/url-redirect-gate", () => ({ urlRedirectsEnabled: () => false, gateUrlRedirect: vi.fn(), redirectLocation: vi.fn() }));
vi.mock("@/lib/system-settings/config", () => ({ getOrgIdentity: async () => ({ siteName: "PTEC Library" }) }));
vi.mock("@/app/actions/theses", () => ({ getThesisPrograms: vi.fn() }));
vi.mock("@/lib/theses/record.server", () => ({
  readThesisBySlug: vi.fn(), readThesisById: vi.fn(), readThesisContributors: vi.fn(), anonymousThesisDecision: vi.fn(),
}));
vi.mock("@/lib/journals/data", () => ({ getJournalBySlug: vi.fn(), getPublicJournals: vi.fn() }));
vi.mock("@/lib/metrics/public-article", () => ({ getPublicMetricsArticle: vi.fn() }));
vi.mock("@/lib/metrics/public-journal", () => ({ getPublicJournalMetrics: vi.fn() }));
vi.mock("@/lib/metrics/public-read", () => ({ getPublicBookMetrics: vi.fn(), getPublicThesisMetrics: vi.fn(), getPublicArticleMetrics: vi.fn() }));

const record = { id: "r", slug: "a-record", title: "A record", title_km: null, coverUrl: null, cover_url: null };
const PAGES = [
  { kind: "thesis", at: "/theses", Page: ThesisPage, meta: thesisMeta, read: readThesisBySlug, figures: getPublicThesisMetrics },
  { kind: "journal", at: "/journals", Page: JournalPage, meta: journalMeta, read: getJournalBySlug, figures: getPublicJournalMetrics },
  { kind: "article", at: "/journals/articles", Page: ArticlePage, meta: articleMeta, read: getPublicMetricsArticle, figures: getPublicArticleMetrics },
] as const;
const props = (slug: string, locale = "en") => ({ params: Promise.resolve({ slug, locale }) });

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe.each(PAGES)("the $kind metrics page", ({ kind, at, Page, meta, read, figures }) => {
  it("is not found while the switch is off, reads nothing, and is not linked", async () => {
    vi.stubEnv("PUBLIC_METRICS", "");
    await expect(Page(props("a-record"))).rejects.toThrow("NOT_FOUND");
    expect(await meta(props("a-record"))).toEqual({ robots: { index: false } });
    expect(read).not.toHaveBeenCalled();
    expect(await MetricsLink({ kind, slug: "a-record" })).toBeNull();
  });

  it("is not found for a record the public may not see, and asks for no figures", async () => {
    vi.stubEnv("PUBLIC_METRICS", "on");
    vi.mocked(read).mockResolvedValue(null as never);
    await expect(Page(props("hidden"))).rejects.toThrow("NOT_FOUND");
    expect(figures).not.toHaveBeenCalled();
  });

  it("is noindex, follow, canonical to itself, and linked from its record", async () => {
    vi.stubEnv("PUBLIC_METRICS", "on");
    vi.mocked(read).mockResolvedValue(record as never);
    const km = await meta(props("a-record", "km"));
    expect(km.robots).toEqual({ index: false, follow: true });
    expect(new URL(String(km.alternates?.canonical)).pathname).toBe(`/km${at}/a-record/metrics`);
    expect(km.alternates).not.toHaveProperty("languages");
    expect(await MetricsLink({ kind, slug: "a-record" })).not.toBeNull();
  });
});
