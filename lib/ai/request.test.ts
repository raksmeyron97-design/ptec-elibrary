import { describe, expect, it } from "vitest";
import { REPORT_LIMITS, parsePage, parseProse, parseRecordType, parseReportReason, parseReportedSources, parseText } from "./request";

describe("assistant request parsing", () => {
  it("accepts only the three record types and the four reasons", () => {
    expect(parseRecordType("research")).toBe("research");
    expect(parseRecordType("catalog")).toBeNull();
    expect(parseReportReason("page")).toBe("page");
    expect(parseReportReason("spam")).toBeNull();
  });

  it("reads a page number and nothing that only looks like one", () => {
    expect(parsePage("12")).toBe(12);
    for (const bad of [0, -1, 1.5, "x", null, undefined, 1e9]) expect(parsePage(bad)).toBeNull();
  });

  it("strips control characters, and keeps line breaks only in prose", () => {
    expect(parseText(" a\nb\u0000c ", 20)).toBe("a b c");
    expect(parseProse("a\r\nb\u0000c", 20)).toBe("a\nb c");
    expect(parseText(7, 5)).toBe("");
    expect(parseText("abcdef", 3)).toBe("abc");
  });

  it("keeps only links into this site, because staff click them", () => {
    const urls = ["/books/a?page=2", "https://evil.test/x", "//evil.test", "/\\evil.test", "javascript:alert(1)"];
    expect(parseReportedSources(urls.map((url) => ({ title: "A", page: 2, url })))).toEqual([{ title: "A", page: 2, url: "/books/a?page=2" }]);
    expect(parseReportedSources("nope")).toEqual([]);
    expect(parseReportedSources(Array(50).fill({ title: "A", url: "/books/a" }))).toHaveLength(REPORT_LIMITS.sources);
  });
});
