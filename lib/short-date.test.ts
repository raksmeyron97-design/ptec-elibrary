import { describe, expect, it } from "vitest";
import { shortDate } from "./short-date";

describe("shortDate", () => {
  it("names the month in the page's language", () => {
    const date = new Date("2014-11-11T00:00:00Z");
    expect(shortDate(date, "en", true)).toBe("11 Nov 2014");
    expect(shortDate(date, "km", true)).toBe("11 វិច្ឆិកា 2014");
  });

  it("uses the server's own Khmer month names", () => {
    const intl = new Intl.DateTimeFormat("km-KH-u-nu-latn", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    for (let m = 0; m < 12; m++) {
      const date = new Date(Date.UTC(2026, m, 5));
      expect(shortDate(date, "km", true)).toBe(intl.format(date));
    }
  });
});
