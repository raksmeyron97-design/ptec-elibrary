import { describe, expect, it } from "vitest";
import { journalIssns } from "./issn";
import { adjacentIssues, groupIssuesByYear } from "./order";
import { issueHeading, issueLabelWithYear, issueYear } from "./types";

const issue = (over: object = {}) => ({
  id: "i",
  issue_number: "2" as string | null,
  issue_label: null as string | null,
  title: null as string | null,
  title_km: null as string | null,
  published_date: "2024-02-14" as string | null,
  volume: { volume_number: "5", year: 2023 as number | null } as { volume_number: string; year: number | null } | null,
  ...over,
});

describe("an issue's year and heading", () => {
  it("the volume's year wins over the date it went online", () => {
    expect(issueYear(issue())).toBe(2023);
    expect(issueYear(issue({ volume: { volume_number: "5", year: null } }))).toBe(2024);
    expect(issueYear(issue({ volume: null, published_date: null }))).toBeNull();
    expect(issueYear(issue({ volume: null, published_date: "soon" }))).toBeNull();
  });

  it("writes the label out in English and keeps the Khmer one", () => {
    expect(issueHeading(issue(), "en")).toBe("Volume 5, Number 2 (2023)");
    expect(issueHeading(issue(), "km")).toBe("ភាគ 5 លេខ 2 (2023)");
    expect(issueLabelWithYear(issue(), "en")).toBe("Vol. 5, No. 2 (2023)");
  });

  it("invents no missing part, and says a year once", () => {
    expect(issueHeading(issue({ issue_number: null }), "en")).toBe("Volume 5 (2023)");
    expect(issueHeading(issue({ volume: null, published_date: null }), "en")).toBe("Number 2");
    expect(issueHeading(issue({ issue_label: "Annual 2023" }), "en")).toBe("Annual 2023");
    expect(issueHeading(issue({ issue_label: "ឆ្នាំ ២០២៣" }), "km")).toBe("ឆ្នាំ ២០២៣");
    expect(issueHeading(issue({ issue_number: null, volume: null, published_date: null, title: "Special" }), "en")).toBe("Special");
  });
});

describe("issues by year", () => {
  const a = issue({ id: "a" });
  const b = issue({ id: "b", issue_number: "1" });
  const c = issue({ id: "c", volume: null, published_date: null });
  const d = issue({ id: "d", volume: { volume_number: "6", year: 2025 } });

  it("newest year first, undated last, order kept inside a year", () => {
    expect(groupIssuesByYear([a, c, b, d]).map((g) => [g.year, g.issues.map((i) => i.id)])).toEqual([
      [2025, ["d"]],
      [2023, ["a", "b"]],
      [null, ["c"]],
    ]);
    expect(groupIssuesByYear([])).toEqual([]);
  });

  it("the issues either side, in a newest-first list", () => {
    expect(adjacentIssues([d, a, b], "a")).toEqual({ newer: d, older: b });
    expect(adjacentIssues([d, a], "d")).toEqual({ newer: null, older: a });
    expect(adjacentIssues([d, a], "gone")).toEqual({ newer: null, older: null });
  });
});

describe("journalIssns", () => {
  it("drops an ISSN that fails its check digit and repeats no number", () => {
    expect(journalIssns({ e_issn: "1938-1328", print_issn: "0021-9584", issn: "0021-9584" })).toEqual([
      { key: "eIssn", value: "1938-1328" },
      { key: "printIssn", value: "0021-9584" },
    ]);
    expect(journalIssns({ e_issn: "2789-0001", print_issn: null, issn: null })).toEqual([]);
  });
});
