import { describe, expect, it, vi } from "vitest";
import {
  activeFilterCount,
  addedRange,
  computeFacets,
  libraryYear,
  listingHref,
  listingNumber,
  offeredAddedBuckets,
  parseDeptParam,
  parseListingParams,
  toggleDept,
  type FacetRow,
} from "./listing";

const NOW = new Date("2026-12-19T03:00:00Z");

const rows: FacetRow[] = [
  { department: "Science", language: "Khmer", publishedAt: "2026-03-01", avgRating: 4.5 },
  { department: "Science", language: "English", publishedAt: "2024-05-01", avgRating: null },
  { department: "Maths", language: "Khmer", publishedAt: "2019-01-01", avgRating: 3.2 },
  { department: "Maths", language: "Khmer", publishedAt: "2023-07-09", avgRating: null },
  { department: null, language: "English", publishedAt: null, avgRating: null },
];

describe("parseListingParams", () => {
  it("reads a single department exactly as the old single-select URL did", () => {
    expect(parseListingParams({ dept: "Primary Education" }).dept).toEqual(["Primary Education"]);
  });

  it("reads comma-separated AND repeated departments, without blanks or repeats", () => {
    expect(parseDeptParam("A, B,,A")).toEqual(["A", "B"]);
    expect(parseDeptParam(["A", "B,C"])).toEqual(["A", "B", "C"]);
  });

  it("drops an unknown bucket rather than guessing", () => {
    const q = parseListingParams({ added: "last_week", rating: "5" });
    expect(q.added).toBeUndefined();
    expect(q.rating).toBeUndefined();
  });

  it("counts the filters Clear all removes, not the query, sort or page", () => {
    const q = parseListingParams({ q: "x", dept: "A,B", language: "Khmer", sort: "views", page: "3" });
    expect(activeFilterCount(q)).toBe(3);
  });
});

describe("listingHref", () => {
  const base = parseListingParams({ dept: "A", sort: "views", page: "4" });

  it("joins departments with commas, in a fixed parameter order", () => {
    expect(listingHref("/books", base, { dept: ["A", "B"] })).toBe("/books?dept=A%2CB&sort=views");
  });

  it("resets the page whenever the list changes, unless the page is the change", () => {
    expect(listingHref("/books", base, { sort: "newest" })).not.toContain("page=");
    expect(listingHref("/books", base, { page: "5" })).toContain("page=5");
  });

  it("removes a parameter on null and drops an emptied department list", () => {
    expect(listingHref("/km/books", base, { dept: [], sort: null })).toBe("/km/books");
  });

  it("toggles a department in and out", () => {
    expect(toggleDept(["A"], "B")).toEqual(["A", "B"]);
    expect(toggleDept(["A", "B"], "A")).toEqual(["B"]);
  });
});

describe("year added", () => {
  it("uses Phnom Penh's calendar year, five calendar years for 'last 5'", () => {
    expect(addedRange("this_year", NOW)).toEqual({ from: "2026-01-01" });
    expect(addedRange("last_5_years", NOW)).toEqual({ from: "2022-01-01" });
    expect(addedRange("before_2020", NOW)).toEqual({ before: "2020-01-01" });
    // 31 Dec 18:00 UTC is already 1 January in Phnom Penh.
    expect(addedRange("this_year", new Date("2026-12-31T18:00:00Z"))).toEqual({ from: "2027-01-01" });
  });
});

describe("computeFacets", () => {
  it("counts the whole collection when nothing is selected", () => {
    const f = computeFacets(rows, parseListingParams({}), NOW);
    expect(f.total).toBe(5);
    expect(f.departmentsAll).toEqual([
      { name: "Maths", count: 2 },
      { name: "Science", count: 2 },
    ]);
    expect(f.added).toEqual({ this_year: 1, last_5_years: 3, before_2020: 1 });
    expect(f.rating).toEqual({ "4": 1, "3": 2 });
    expect(f.rated).toBe(2);
  });

  it("is disjunctive: a section ignores its own selection and honours the others", () => {
    const f = computeFacets(rows, parseListingParams({ dept: "Science", language: "Khmer" }), NOW);
    // Departments are counted with the language applied, not the department.
    expect(f.departments.get("Science")).toBe(1);
    expect(f.departments.get("Maths")).toBe(2);
    // Languages are counted with the department applied, not the language.
    expect(f.languages).toEqual([
      { value: "English", count: 1 },
      { value: "Khmer", count: 1 },
    ]);
    expect(f.anyLanguage).toBe(2);
  });

  it("offers no year bucket that changes nothing, but always the selected one", () => {
    const one = computeFacets(rows.slice(0, 1), parseListingParams({}), NOW);
    // The only book is from this year: "this year" equals "any time".
    expect(offeredAddedBuckets(one, undefined)).toEqual([]);
    expect(offeredAddedBuckets(one, "this_year")).toEqual(["this_year"]);
  });
});

describe("listingNumber", () => {
  it("groups Latin digits on /", () => {
    expect(listingNumber(1963, "en")).toBe("1,963");
  });

  it("writes Khmer digits on /km, grouped with a no-break space", () => {
    expect(listingNumber(1963, "km")).toBe("១\u202F៩៦៣");
    expect(listingNumber(24, "km")).toBe("២៤");
  });
});

describe("formatters are shared, never built per book", () => {
  it("counts a large collection without constructing one", () => {
    const many = Array.from({ length: 2_000 }, (_, i) => rows[i % rows.length]);
    const date = vi.spyOn(Intl, "DateTimeFormat");
    const number = vi.spyOn(Intl, "NumberFormat");
    try {
      const facets = computeFacets(many, parseListingParams({ added: "last_5_years" }), NOW);
      expect(facets.added.this_year).toBe(400);
      expect(listingNumber(facets.total, "km")).toBe("២\u202F០០០");
      expect(date).not.toHaveBeenCalled();
      expect(number).not.toHaveBeenCalled();
    } finally {
      date.mockRestore();
      number.mockRestore();
    }
  });

  it("gives the year a fresh formatter gives, to the second at the Phnom Penh new year", () => {
    const fresh = (d: Date) =>
      Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Phnom_Penh", year: "numeric" }).format(d));
    for (const iso of ["2026-12-31T16:59:59Z", "2026-12-31T17:00:00Z", "2027-01-01T00:00:00Z", "2024-02-29T12:00:00Z", "1999-12-31T17:00:00Z"]) {
      expect(libraryYear(new Date(iso)), iso).toBe(fresh(new Date(iso)));
    }
    expect(libraryYear(new Date("2026-12-31T16:59:59Z"))).toBe(2026);
    expect(libraryYear(new Date("2026-12-31T17:00:00Z"))).toBe(2027);
    expect(() => libraryYear(new Date("not a date"))).toThrow(RangeError);
  });

  it("keeps a book without a date out of every year bucket", () => {
    const undated = [null, ""].map((publishedAt) => ({ ...rows[0], publishedAt }));
    expect(computeFacets(undated, parseListingParams({}), NOW).added).toEqual({ this_year: 0, last_5_years: 0, before_2020: 0 });
  });
});
