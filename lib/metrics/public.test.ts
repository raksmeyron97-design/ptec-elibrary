import { afterEach, describe, expect, it, vi } from "vitest";
import { publicMetricsEnabled } from "./public-flag";
import { PUBLIC_MIN_VIEWS, foldSmall, toPublicMetrics, worthRanking } from "./public";
import { MIN_GROUP, type ContentMetrics } from "./types";

vi.mock("server-only", () => ({}));

const split = (counts: Record<string, number>) => {
  const parts = Object.entries(counts).map(([key, count]) => ({ key, count }));
  return { parts, recorded: parts.reduce((sum, p) => sum + p.count, 0) };
};
const keys = (s: { parts: { key: string }[] }) => s.parts.map((p) => p.key);

describe("foldSmall", () => {
  it("names a group of five and folds a group of four", () => {
    const s = foldSmall(split({ KH: 60, FR: 5, LA: 4, JP: 3 }), 72);
    expect(keys(s)).toEqual(["KH", "FR"]);
    expect(s).toMatchObject({ recorded: 65, other: 7 });
  });

  it("puts views without a record in the same rest, so neither can be told apart", () => {
    expect(foldSmall(split({ KH: 60, LA: 2 }), 100)).toMatchObject({ recorded: 60, other: 40 });
  });

  it("does not let a small group be found by subtraction", () => {
    // 65 of 67 named would say that exactly two came from somewhere else.
    const s = foldSmall(split({ KH: 60, FR: 5, LA: 2 }), 67);
    expect(keys(s)).toEqual(["KH"]);
    expect(s.other).toBe(7);
  });

  it("keeps every named group when nothing was hidden, and stays silent about a few without a record", () => {
    expect(foldSmall(split({ km: 50, en: 10 }), 63)).toMatchObject({ recorded: 60, other: 0 });
  });

  it("names nothing when every group is small", () => {
    expect(foldSmall(split({ KH: 4, FR: 3 }), 30)).toEqual({ parts: [], recorded: 0, other: 30 });
    expect(foldSmall(split({ KH: 2, FR: 1 }), 3)).toEqual({ parts: [], recorded: 0, other: 0 });
  });

  it("never gives a group or a rest of 1 to 4 people", () => {
    for (let a = 0; a <= 12; a++) for (let b = 0; b <= 7; b++) for (let c = 0; c <= 7; c++) for (const none of [0, 1, 9]) {
      const s = foldSmall(split({ a, b, c }), a + b + c + none);
      for (const p of s.parts) expect(p.count).toBeGreaterThanOrEqual(MIN_GROUP);
      expect(s.other === 0 || s.other >= MIN_GROUP).toBe(true);
      const hidden = a + b + c - s.recorded;
      if (hidden > 0 && s.parts.length > 0) expect(a + b + c + none - s.recorded).toBeGreaterThanOrEqual(MIN_GROUP);
    }
  });
});

const metrics = (more: Partial<ContentMetrics> = {}): ContentMetrics => ({
  since: "2026-03-01",
  today: "2026-03-31",
  days: [{ date: "2026-03-02", views: 1, opens: 1, downloads: 0 }],
  totals: { views: 100, opens: 40, downloads: 8 },
  entry: split({ search: 96, social: 4 }),
  device: split({ phone: 90, tablet: 2 }),
  locale: split({ km: 100 }),
  countries: {
    parts: [{ key: "KH", name: "Cambodia", count: 80 }, { key: "LA", name: "Laos", count: 2 }],
    recorded: 82,
    since: "2026-03-05",
  },
  reading: null,
  busiestHour: 19,
  related: [5, 4].map((readers) => ({ kind: "book" as const, id: `r${readers}`, slug: `r${readers}`, title: "t", author: null, coverUrl: null, readers })),
  ...more,
});

describe("toPublicMetrics", () => {
  it("leaves nothing of a small group in what is sent", () => {
    const sent = JSON.stringify(toPublicMetrics(metrics()));
    expect(sent).toContain("Cambodia");
    expect(sent).not.toMatch(/Laos|"LA"|tablet|social|"r4"/);
  });

  it("drops the hour and keeps the totals of each day", () => {
    const m = toPublicMetrics(metrics());
    expect(m.busiestHour).toBeNull();
    expect(m.days).toHaveLength(1);
    expect(m.related.map((r) => r.id)).toEqual(["r5"]);
  });

  it("has no reading below five readers", () => {
    const reading = (readers: number) => ({ readers, reach: [], finished: 0 });
    expect(toPublicMetrics(metrics({ reading: reading(4) })).reading).toBeNull();
    expect(toPublicMetrics(metrics({ reading: reading(5) })).reading).not.toBeNull();
  });

  it("sends rounded shares of the reading, and no number of readers", () => {
    const reading = { readers: 6, finished: 2, reach: [{ percent: 0, share: 100 }, { percent: 100, share: 100 / 3 }] };
    expect(toPublicMetrics(metrics({ reading })).reading).toEqual({
      reach: [{ percent: 0, share: 100 }, { percent: 100, share: 30 }],
    });
  });

  it("sends only the totals of a book that few people opened", () => {
    const totals = { views: PUBLIC_MIN_VIEWS - 1, opens: 3, downloads: 0 };
    const m = toPublicMetrics(metrics({ totals }));
    expect(m).toMatchObject({ totals, days: [], related: [], reading: null, countries: { parts: [], since: null } });
    expect(m.locale.parts).toEqual([]);
  });

  it("does not pass on a field it does not know", () => {
    expect(toPublicMetrics({ ...metrics(), readers: ["someone"] } as ContentMetrics)).not.toHaveProperty("readers");
  });
});

describe("worthRanking", () => {
  it.each([[1, 5, true], [2, 9, true], [1, 4, false], [4, 7, false], [11, 60, false]])("%i of %i: %s", (rank, peers, says) => {
    expect(worthRanking(rank, peers)).toBe(says);
  });
});

describe("PUBLIC_METRICS", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([undefined, "", "off", "true", "1", "yes"])("is off for %s", (PUBLIC_METRICS) => {
    expect(publicMetricsEnabled({ PUBLIC_METRICS })).toBe(false);
  });
  it("is on for exactly on", () => {
    expect(publicMetricsEnabled({ PUBLIC_METRICS: " On " })).toBe(true);
  });
  it("is read at each call, not once when the server starts", () => {
    vi.stubEnv("PUBLIC_METRICS", "on");
    expect(publicMetricsEnabled()).toBe(true);
    vi.stubEnv("PUBLIC_METRICS", "off");
    expect(publicMetricsEnabled()).toBe(false);
  });
});
