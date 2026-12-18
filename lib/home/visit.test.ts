import { describe, expect, it } from "vitest";
import { weeklyRows } from "./visit";

// The PTEC spec used across lib/library-hours.test.ts: weekdays 7–17, Sat 8–16.
const SPEC = ["Mo-Fr 07:00-17:00", "Sa 08:00-16:00"];

describe("weeklyRows — the Library now band's hours table", () => {
  it("groups the published week the way /about/timings does", () => {
    expect(weeklyRows(SPEC, "en")).toEqual({
      open: [
        { days: "Monday – Friday", hours: "7:00 AM – 5:00 PM" },
        { days: "Saturday", hours: "8:00 AM – 4:00 PM" },
      ],
      closedDays: ["Sunday"],
    });
  });

  it("writes Khmer day names and a 24-hour clock", () => {
    const { open, closedDays } = weeklyRows(SPEC, "km");
    expect(open[0]).toEqual({ days: "ច័ន្ទ – សុក្រ", hours: "7:00 – 17:00" });
    expect(closedDays).toEqual(["អាទិត្យ"]);
  });

  it("follows the settings, not a typed-in schedule: a split day keeps both windows", () => {
    const { open } = weeklyRows(["Mo-Fr 07:00-11:00", "Mo-Fr 13:00-17:00"], "en");
    expect(open).toEqual([{ days: "Monday – Friday", hours: "7:00 AM – 11:00 AM, 1:00 PM – 5:00 PM" }]);
  });

  it("an empty spec is a closed week, not a crash", () => {
    expect(weeklyRows([], "en").open).toEqual([]);
  });
});
