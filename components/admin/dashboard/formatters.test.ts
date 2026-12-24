import { describe, expect, it } from "vitest";
import { averageOf, dateTimeFormat, numberFormat, relativeFromNow } from "./formatters";

// Node carries full Khmer locale data and Chrome carries none, so the tables in
// formatters.ts are checked against Node's own answer here.
const clean = (text: string) => text.replace(/\u200b/g, "").replace(/\s/g, " ");
const OPTIONS: Intl.DateTimeFormatOptions[] = [
  { weekday: "long" },
  { weekday: "short" },
  { day: "numeric" },
  { month: "short", day: "numeric" },
  { month: "long", year: "numeric" },
  { weekday: "long", day: "numeric", month: "long" },
  { weekday: "long", day: "numeric", month: "long", year: "numeric" },
  { hour: "2-digit", minute: "2-digit" },
  { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" },
];

describe("dateTimeFormat in Khmer", () => {
  it.each(OPTIONS.map((o) => [JSON.stringify(o), o] as const))("matches full locale data for %s", (_, options) => {
    const intl = new Intl.DateTimeFormat("km-KH", { timeZone: "Asia/Phnom_Penh", ...options });
    // Every weekday and every month, late in the UTC day so the zone matters.
    for (let i = 0; i < 12; i++) {
      const at = new Date(Date.UTC(2026, i, 3 + i, 20, 5));
      expect(dateTimeFormat("km", options).format(at)).toBe(clean(intl.format(at)));
    }
  });
});

describe("relativeFromNow", () => {
  const now = Date.parse("2026-12-24T14:00:00Z");
  it.each([
    ["2026-12-24T13:59:50Z", "1 minute ago", "1 នាទីមុន"],
    ["2026-12-24T09:00:00Z", "5 hours ago", "5 ម៉ោងមុន"],
    ["2026-12-23T09:00:00Z", "yesterday", "ម្សិលមិញ"],
    ["2026-12-20T09:00:00Z", "4 days ago", "4 ថ្ងៃមុន"],
  ])("%s", (iso, en, km) => {
    expect(relativeFromNow("en", iso, now)).toBe(en);
    expect(relativeFromNow("km", iso, now)).toBe(km);
  });
});

describe("averageOf", () => {
  const nf = numberFormat("en");
  it("keeps a decimal under ten, so a small count never reads as zero", () => {
    expect(averageOf(6, 30, nf)).toBe("0.2");
    expect(averageOf(1840, 30, nf)).toBe("61");
    expect(averageOf(0, 0, nf)).toBe("0");
  });
});
