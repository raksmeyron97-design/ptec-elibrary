import { describe, expect, it } from "vitest";
import {
  clearFilters,
  filterListing,
  isNarrowed,
  listingHref,
  matchesQuery,
  parseListingQuery,
  resolveSort,
  SORTERS,
  toListingRow,
  type RawParams,
} from "./listing";

const thesis = (id: string, over: Record<string, unknown> = {}) =>
  toListingRow({ id, slug: id, title: id, program: null, faculty: null, cohort: null, academic_year: null, has_file: true, keywords: [], ...over });

const ROWS = [
  thesis("a", { program: "bed", faculty: "primary", cohort: "3", academic_year: "2023-2024", author_names: "Test One, Test Two", advisor_name: "Dr. Alpha", keywords: ["reading", "songs"], doi: "10.9999/a.1" }),
  thesis("b", { program: "bed", faculty: "science", cohort: "4", academic_year: "2024-2025", author_names: "Test One", advisor_name: "Dr. Beta", keywords: ["science"], has_file: false }),
  thesis("c", { program: "plus1", cohort: "10", academic_year: "2024-2025", author_names: "Test Three", advisor_name: "Dr. Alpha", keywords: ["reading"] }),
  thesis("d", { title: "ការអាន (ថ្នាក់ទី១)", cohort: "Cohort 2023" }),
];

const ids = (params: RawParams) => filterListing(ROWS, parseListingQuery(params)).matched.map((r) => r.report.id);
const facets = (params: RawParams = {}, rows = ROWS) => filterListing(rows, parseListingQuery(params)).facets;

describe("the listing's address", () => {
  it("reads one value and several, and drops blanks and repeats", () => {
    expect(parseListingQuery({ cohort: "3" }).cohort).toEqual(["3"]);
    expect(parseListingQuery({ cohort: ["3", "4", "3", " "] }).cohort).toEqual(["3", "4"]);
  });

  it("writes back what it read, without the page number or the old view", () => {
    const params = { q: "maths", year: ["2024-2025", "2023-2024"], pdf: "1", by: "Test One", sort: "title", page: "3", view: "grid" };
    const back = new URL(listingHref("/km/theses", parseListingQuery(params)), "http://x").searchParams;
    expect([...back.keys()]).toEqual(["q", "year", "year", "pdf", "by", "sort"]);
    expect(back.getAll("year")).toEqual(params.year);
  });

  it("an order or a page size narrows nothing, and clearing keeps both", () => {
    const query = parseListingQuery({ sort: "title", size: "36" });
    expect(isNarrowed(query)).toBe(false);
    const full = parseListingQuery({ sort: "title", size: "36", q: "x", program: "bed", pdf: "1", author: "A", by: "B", advisor: "C", keyword: "D" });
    expect(isNarrowed(full)).toBe(true);
    expect(clearFilters(full)).toEqual(query);
    for (const key of ["q", "program", "faculty", "cohort", "year", "author", "by", "advisor", "keyword"]) {
      expect(isNarrowed(parseListingQuery({ [key]: "x" })), key).toBe(true);
    }
  });

  it("an unknown order is the newest first, including an inherited name", () => {
    expect(resolveSort("views")).toBe("views");
    expect(resolveSort("toString")).toBe("newest");
  });
});

describe("selecting", () => {
  it("old links with one value select what they always did", () => {
    expect(ids({ program: "bed" })).toEqual(["a", "b"]);
    expect(ids({ program: "bed", faculty: "primary" })).toEqual(["a"]);
    expect(ids({ cohort: "3" })).toEqual(["a"]);
    expect(ids({ year: "2024-2025" })).toEqual(["b", "c"]);
    expect(ids({ advisor: "Dr. Alpha" })).toEqual(["a", "c"]);
    expect(ids({ keyword: "reading" })).toEqual(["a", "c"]);
    expect(ids({ program: "nothing" })).toEqual([]);
  });

  it("`author` is the whole author line, `by` is one person in it", () => {
    expect(ids({ author: "Test One" })).toEqual(["b"]);
    expect(ids({ author: "Test One, Test Two" })).toEqual(["a"]);
    expect(ids({ by: "Test One" })).toEqual(["a", "b"]);
  });

  it("widens within one filter and narrows across filters", () => {
    expect(ids({ cohort: ["3", "4"] })).toEqual(["a", "b"]);
    expect(ids({ cohort: ["3", "4"], year: "2024-2025" })).toEqual(["b"]);
    expect(ids({ pdf: "1", year: "2024-2025" })).toEqual(["c"]);
  });

  it("searches title, authors, advisor, keywords and DOI, whatever the case", () => {
    const found = (q: string) => ROWS.filter((r) => matchesQuery(r, q)).map((r) => r.report.id);
    expect(found("test two")).toEqual(["a"]);
    expect(found("beta")).toEqual(["b"]);
    expect(found("SONG")).toEqual(["a"]);
    expect(found("10.9999/a")).toEqual(["a"]);
    expect(found("ការអាន")).toEqual(["d"]);
    // The database search has always dropped these characters, so a query of nothing else finds everything.
    expect(found("%")).toHaveLength(4);
  });
});

describe("the filters", () => {
  it("counts what a click would leave: its own filter aside, the others applied", () => {
    expect(facets({ cohort: "3", year: "2023-2024" }).cohort).toEqual([{ value: "3", count: 1 }]);
    expect(facets({ year: "2024-2025" }).cohort).toEqual([{ value: "10", count: 1 }, { value: "4", count: 1 }]);
    for (const { value, count } of facets().by) expect(ids({ by: value }), value).toHaveLength(count);
  });

  it("puts the latest cohort and year first, by number", () => {
    expect(facets().cohort.map((o) => o.value)).toEqual(["Cohort 2023", "10", "4", "3"]);
    expect(facets().year.map((o) => o.value)).toEqual(["2024-2025", "2023-2024"]);
  });

  it("offers no filter that cannot narrow the list, unless it is applied", () => {
    const same = [thesis("x", { program: "bed" }), thesis("y", { program: "bed" })];
    expect(facets({}, same).program).toEqual([]);
    expect(facets({}, same).pdf).toEqual([]);
    expect(facets({ program: "bed" }, same).program).toEqual([{ value: "bed", count: 2 }]);
    expect(facets().pdf).toEqual([{ value: "1", count: 3 }]);
  });

  it("keeps an applied value that matches nothing, so it can be taken off", () => {
    expect(facets({ faculty: "gone" }).faculty.find((o) => o.value === "gone")).toEqual({ value: "gone", count: 0 });
  });
});

it("orders by title and by use", () => {
  const list = [{ title: "B", view_count: 1 }, { title: "A", view_count: null }, { title: "C", view_count: 9 }];
  expect([...list].sort(SORTERS.title).map((r) => r.title)).toEqual(["A", "B", "C"]);
  expect([...list].sort(SORTERS.views).map((r) => r.title)).toEqual(["C", "B", "A"]);
});
