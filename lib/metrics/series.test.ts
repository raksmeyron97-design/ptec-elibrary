import { describe, expect, it } from "vitest";
import {
  addDays, addMonths, availablePeriods, bucketUnit, buildBuckets, busiestDay, busiestWeekday, daysIn,
  fitWindow, halfReach, moveWindow, periodRange, reachPoints, sumDays, windowShare, zoomWindow,
} from "./series";

const TODAY = "2026-12-24";
const row = (date: string, views: number, opens = 0, downloads = 0) => ({ date, views, opens, downloads });

describe("days as plain strings", () => {
  it("crosses months, years and leap days", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(daysIn({ from: "2026-03-01", to: "2026-03-31" })).toBe(31);
  });
  it("keeps a month step inside the month", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-01-31", 2)).toBe("2026-03-31");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15");
  });
});

describe("periods", () => {
  it("offers only those shorter than the record's life", () => {
    expect(availablePeriods(TODAY, TODAY)).toEqual(["all"]);
    expect(availablePeriods(addDays(TODAY, -29), TODAY)).toEqual(["all"]);
    expect(availablePeriods(addDays(TODAY, -30), TODAY)).toEqual(["30d", "all"]);
    expect(availablePeriods("2026-03-18", TODAY)).toEqual(["30d", "first90", "6m", "all"]);
    expect(availablePeriods("2024-01-01", TODAY)).toHaveLength(5);
  });
  it("covers the days it names", () => {
    expect(daysIn(periodRange("30d", "2024-01-01", TODAY))).toBe(30);
    expect(periodRange("first90", "2024-01-01", TODAY)).toEqual({ from: "2024-01-01", to: "2024-03-30" });
    expect(periodRange("12m", "2024-01-01", TODAY)).toEqual({ from: "2025-12-25", to: TODAY });
    // Never backwards, even if the record is dated after today.
    expect(periodRange("all", "2026-12-25", TODAY)).toEqual({ from: TODAY, to: TODAY });
  });
});

describe("buckets", () => {
  it.each([
    ["30d", "day", 30],
    ["first90", "week", 13],
    ["6m", "week", 26],
    ["12m", "month", 12],
  ] as const)("draws %s by the %s", (period, unit, count) => {
    const range = periodRange(period, "2024-01-01", TODAY);
    expect(bucketUnit(range)).toBe(unit);
    expect(buildBuckets([], range, TODAY)).toHaveLength(count);
  });

  it("fills missing days with 0 and loses nothing", () => {
    const days = [row("2026-12-01", 3, 2, 1), row("2026-12-24", 5), row("2026-11-01", 99)];
    const range = periodRange("30d", "2024-01-01", TODAY);
    const buckets = buildBuckets(days, range, TODAY);
    expect(buckets.filter((bucket) => bucket.views === 0)).toHaveLength(28);
    expect(sumDays(days, range)).toEqual({ views: 8, opens: 2, downloads: 1 });
  });

  it.each(["2024-01-31", "2023-02-28", "2024-02-29", "2025-03-18"])("covers every day once from %s", (since) => {
    const range = { from: since, to: TODAY };
    const buckets = buildBuckets([], range, TODAY);
    expect(buckets[0].from).toBe(since);
    expect(buckets.at(-1)!.to).toBe(TODAY);
    buckets.slice(1).forEach((bucket, index) => expect(bucket.from).toBe(addDays(buckets[index].to, 1)));
  });

  it("keeps twelve months whole over a leap day", () => {
    const today = "2024-02-28";
    expect(buildBuckets([], periodRange("12m", "2020-01-01", today), today)).toHaveLength(12);
  });

  it("knows the bucket that today is in", () => {
    const buckets = buildBuckets([], { from: "2026-09-01", to: TODAY }, TODAY);
    expect(buckets.map((bucket) => bucket.unfinished).filter(Boolean)).toHaveLength(1);
    expect(buckets.at(-1)).toMatchObject({ from: "2026-12-22", unfinished: true, cutTo: null });
  });

  it("knows a last bucket that the period cuts short", () => {
    const buckets = buildBuckets([], periodRange("first90", "2024-01-01", TODAY), TODAY);
    expect(buckets.at(-1)).toMatchObject({ unfinished: false, cutTo: 6 });
    expect(buckets[0].cutTo).toBeNull();
  });
});

describe("zoom windows", () => {
  const bounds = { from: "2025-01-31", to: TODAY };

  it("narrows to a week, in whole buckets, and comes back to everything", () => {
    let range = bounds;
    for (let index = 0; index < 12 && daysIn(range) > 7; index++) {
      const next = zoomWindow(range, 0.5, "2026-06-15", bounds);
      expect(daysIn(next)).toBeLessThan(daysIn(range));
      expect(next.from <= "2026-06-15" && next.to >= "2026-06-15").toBe(true);
      expect(buildBuckets([], next, TODAY).every((bucket) => bucket.cutTo === null)).toBe(true);
      range = next;
    }
    expect(daysIn(range)).toBe(7);
    for (let index = 0; index < 12; index++) range = zoomWindow(range, 2, null, bounds);
    expect(range).toEqual(bounds);
  });

  it("stays inside the period", () => {
    expect(fitWindow({ from: "2024-12-01", to: "2025-02-02" }, bounds).from).toBe(bounds.from);
    expect(fitWindow({ from: TODAY, to: TODAY }, bounds)).toEqual({ from: "2026-12-18", to: TODAY });
    expect(fitWindow({ from: "2026-12-20", to: TODAY }, { from: "2026-12-22", to: TODAY })).toEqual({ from: "2026-12-22", to: TODAY });
  });

  it("moves by whole buckets and stops at the ends", () => {
    const range = { from: "2026-06-01", to: "2026-08-30" };
    expect(moveWindow(range, 1, bounds)).toEqual({ from: "2026-06-08", to: "2026-09-06" });
    expect(moveWindow(range, 400, bounds).to).toBe(TODAY);
    expect(moveWindow(range, -400, bounds).from).toBe(bounds.from);
  });

  it("places a window in its period", () => {
    expect(windowShare({ from: "2026-01-06", to: "2026-01-10" }, { from: "2026-01-01", to: "2026-01-10" })).toEqual({ start: 0.5, end: 1 });
  });
});

describe("busiest", () => {
  const range = { from: "2026-12-01", to: TODAY };
  it("names the latest best day, and none when nothing stands out", () => {
    expect(busiestDay([row("2026-12-01", 4), row("2026-12-03", 4), row("2026-12-05", 1)])?.date).toBe("2026-12-03");
    expect(busiestDay([row("2026-12-01", 1), row("2026-12-02", 0)])).toBeNull();
  });
  it("adds up weekdays, without ties or too short a life", () => {
    // 6 and 13 December 2026 are Sundays.
    expect(busiestWeekday([row("2026-12-06", 2), row("2026-12-13", 2), row("2026-12-07", 3)], range)).toBe(0);
    expect(busiestWeekday([row("2026-12-06", 2), row("2026-12-07", 2)], range)).toBeNull();
    expect(busiestWeekday([], range)).toBeNull();
    expect(busiestWeekday([row("2026-12-22", 9)], { from: "2026-12-20", to: TODAY })).toBeNull();
  });
});

describe("reach", () => {
  it("starts where every reader starts", () => {
    expect(reachPoints([{ percent: 50, share: 40 }, { percent: 25, share: 80 }])[0]).toEqual({ percent: 0, share: 100 });
  });
  it("reads off how far half of the readers get", () => {
    expect(halfReach([{ percent: 0, share: 100 }, { percent: 40, share: 60 }, { percent: 60, share: 40 }])).toBe(50);
    expect(halfReach([{ percent: 0, share: 100 }, { percent: 100, share: 70 }])).toBe(100);
    expect(halfReach([{ percent: 0, share: 100 }, { percent: 10, share: 50 }, { percent: 20, share: 10 }])).toBe(10);
  });
});
