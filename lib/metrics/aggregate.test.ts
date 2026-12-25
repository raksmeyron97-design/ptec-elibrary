import { describe, expect, it } from "vitest";
import { busiestHourOf, daysOf, firstRecordedDay, readingOf, splitOf, startDay, totalsOf, type DailyRow } from "./aggregate";

const row = (date: string, more: Partial<DailyRow> = {}): DailyRow => ({
  date, viewers: 0, reader_opens: 0, downloads: 0, by_entry: {}, by_country: {}, by_device: {}, by_locale: {}, ...more,
});

describe("daily rows", () => {
  it("orders the days, drops empty ones and adds them up", () => {
    const days = daysOf([row("2026-03-03", { downloads: 1 }), row("2026-03-02"), row("2026-03-01", { viewers: 4, reader_opens: 2 })]);
    expect(days.map((d) => d.date)).toEqual(["2026-03-01", "2026-03-03"]);
    expect(totalsOf(days)).toEqual({ views: 4, opens: 2, downloads: 1 });
  });

  it("starts at the day the record was added in Phnom Penh, or at an older first count", () => {
    const days = daysOf([row("2026-03-05", { viewers: 1 })]);
    expect(startDay("2026-03-01T18:00:00Z", days, "2026-04-01")).toBe("2026-03-02");
    expect(startDay("2026-03-09T00:00:00Z", days, "2026-04-01")).toBe("2026-03-05");
  });
});

describe("splits", () => {
  const rows = [
    row("2026-03-02", { viewers: 5, by_country: { KH: 2, FR: 1 } }),
    row("2026-03-01", { viewers: 3, by_country: { KH: 0 } }),
    row("2026-03-03", { viewers: 2, by_country: { TH: 1, KH: 1 } }),
  ];

  it("sums the parts, largest first, and counts only what was recorded", () => {
    expect(splitOf(rows, "by_country")).toEqual({
      parts: [{ key: "KH", count: 3 }, { key: "FR", count: 1 }, { key: "TH", count: 1 }],
      recorded: 5,
    });
    expect(splitOf(rows, "by_device")).toEqual({ parts: [], recorded: 0 });
  });

  it("finds the first day that recorded anything; a stored zero is not a record", () => {
    expect(firstRecordedDay(rows, "by_country")).toBe("2026-03-02");
    expect(firstRecordedDay(rows, "by_entry")).toBeNull();
  });
});

describe("reading", () => {
  it("says nothing about fewer than five readers", () => {
    expect(readingOf([10, 20, 30, 100])).toBeNull();
  });

  it("gives the share that got at least this far", () => {
    const reading = readingOf([12, 30, 48, 100, 100])!;
    expect(reading.finished).toBe(2);
    expect(reading.reach).toHaveLength(11);
    expect(reading.reach[0]).toEqual({ percent: 0, share: 100 });
    expect(reading.reach[3]).toEqual({ percent: 30, share: 80 });
    expect(reading.reach[10]).toEqual({ percent: 100, share: 40 });
  });
});

describe("busiest hour", () => {
  it("reads the clock in Phnom Penh, and needs fifty views", () => {
    const evening = Array.from({ length: 30 }, () => "2026-03-01T18:30:00Z");
    const morning = Array.from({ length: 20 }, () => "2026-03-01T02:00:00Z");
    expect(busiestHourOf([...morning, ...evening])).toBe(1);
    expect(busiestHourOf(evening)).toBeNull();
  });
});
