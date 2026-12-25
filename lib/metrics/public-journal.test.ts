import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSummedMetrics } from "./content-metrics";
import { toPublicMetrics, toPublicSum } from "./public";
import { getPublicJournalMetrics } from "./public-journal";
import type { ContentMetrics } from "./types";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Row[]> }));

/** Enough of PostgREST to filter, order and page. */
function client() {
  return {
    from(table: string) {
      let rows = [...(db.tables[table] ?? [])];
      const query = {
        select: () => query,
        order: () => query,
        eq: (key: string, value: unknown) => { rows = rows.filter((r) => r[key] === value); return query; },
        in: (key: string, values: unknown[]) => { rows = rows.filter((r) => values.includes(r[key])); return query; },
        range: async (from: number, to: number) => ({ data: rows.slice(from, to + 1), error: null }),
      };
      return query;
    },
  };
}
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: () => client() }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => client() }));

const article = (id: string, more: Row = {}) => ({
  id, slug: id, title: id, cover_url: null, created_at: "2026-01-05T00:00:00Z", journal_id: "j", is_published: true, ...more,
});
const day = (content_id: string, date: string, viewers: number, by_country: Record<string, number> = {}) => ({
  content_type: "publication", content_id, date, viewers, reader_opens: 0, downloads: 0, by_entry: {}, by_country, by_device: {}, by_locale: {},
});

beforeEach(() => {
  db.tables = {
    publications: [article("a"), article("b"), article("draft", { is_published: false }), article("elsewhere", { journal_id: "k" }), article("unread")],
    content_daily_metrics: [
      day("a", "2026-02-01", 30, { KH: 25, FR: 5 }),
      day("b", "2026-02-01", 10, { KH: 9, FR: 1 }),
      day("b", "2026-02-02", 12, { KH: 12 }),
      day("draft", "2026-02-01", 500, { JP: 500 }),
      day("elsewhere", "2026-02-01", 700, { JP: 700 }),
    ],
  };
});

describe("getPublicJournalMetrics", () => {
  it("adds up the published articles of this journal and nothing else", async () => {
    const { metrics, count, articles } = await getPublicJournalMetrics("j", "en");
    expect(metrics.totals.views).toBe(52);
    expect(metrics.days.map((d) => [d.date, d.views])).toEqual([["2026-02-01", 40], ["2026-02-02", 12]]);
    expect(count).toBe(3);
    expect(articles.map((a) => [a.id, a.views])).toEqual([["a", 30], ["b", 22]]);
    expect(JSON.stringify(metrics)).not.toContain("JP");
  });

  it("does not give away one article's small group by subtraction", async () => {
    // Article a's own page says France 5. A journal at 6 would say that b had one.
    const { metrics } = await getPublicJournalMetrics("j", "en");
    expect(metrics.countries.parts.find((p) => p.key === "FR")?.count ?? 5).toBe(5);
    expect(metrics.countries.parts[0]).toMatchObject({ key: "KH", count: 46 });
  });

  it("is empty, not broken, for a journal without articles", async () => {
    const { metrics, count, articles } = await getPublicJournalMetrics("none", "en");
    expect(metrics.totals.views).toBe(0);
    expect([count, articles]).toEqual([0, []]);
  });
});

describe("toPublicSum", () => {
  it("names a group only when what it adds to the articles' pages is a whole group", async () => {
    const { total, each } = await getSummedMetrics("publication", ["a", "b"], { since: "2026-01-05", locale: "en" });
    const own = [...each.values()].map(toPublicMetrics);
    for (const part of toPublicSum(total, [...each.values()] as ContentMetrics[]).countries.parts) {
      const known = own.reduce((sum, m) => sum + (m.countries.parts.find((p) => p.key === part.key)?.count ?? 0), 0);
      expect(part.count === known || part.count - known >= 5).toBe(true);
    }
  });
});
