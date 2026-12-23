import { describe, expect, it } from "vitest";
import type { Publication } from "@/lib/publications";
import { SORTERS,
  clearFilters,
  doiNeedle,
  filterListing,
  isNarrowed,
  listingHref,
  matchesQuery,
  parseListingQuery,
  resolveJournalNames,
  resolveSort,
  toListingRow,
  type RawParams,
} from "./listing";

const pub = (over: Partial<Publication> & { id: string }): Publication =>
  ({
    slug: over.id,
    title: over.id,
    title_km: null,
    article_type: "article",
    journal_name: null,
    journal_id: null,
    doi: null,
    publication_date: null,
    published_at: "2026-05-01",
    abstract: null,
    author_names: null,
    keywords: [],
    subjects: [],
    references: [],
    language: "en",
    ...over,
  }) as Publication;

const SLUGS = new Map([["j1", "journal-one"], ["j2", "journal-two"]]);
const ROWS = [
  pub({ id: "a", journal_id: "j1", journal_name: "Journal One", publication_date: "2023-06-01", doi: "10.61945/cjbar.2023.5.2.07", has_pdf: true, license: "CC BY 4.0" }),
  pub({ id: "b", journal_id: "j1", journal_name: "Journal One", publication_date: "2021-06-01", article_type: "review", doi: "10.1000/b" }),
  pub({ id: "c", journal_id: "j2", journal_name: "Journal Two", publication_date: "2023-02-01", keywords: ["Numeracy"] }),
  pub({ id: "d", journal_name: "Loose, Title: One" }),
].map((p) => toListingRow(p, SLUGS, new Set(["a"])));

const ids = (params: RawParams) => filterListing(ROWS, parseListingQuery(params)).matched.map((r) => r.pub.id);
const facets = (params: RawParams) => filterListing(ROWS, parseListingQuery(params)).facets;

describe("the listing's address", () => {
  it("reads one value and several, and drops blanks and repeats", () => {
    expect(parseListingQuery({ year: "2023" }).year).toEqual(["2023"]);
    expect(parseListingQuery({ year: ["2023", "2021", "2023", " "] }).year).toEqual(["2023", "2021"]);
    expect(parseListingQuery({ access: ["open", "nonsense"] }).access).toEqual(["open"]);
  });

  it("writes back what it read, without the page number", () => {
    const params = { q: "maths", journal: ["Loose, Title: One", "journal-one"], ptec: "1", sort: "title", page: "3" };
    const href = listingHref("/km/journals", parseListingQuery(params));
    const back = new URL(href, "http://x").searchParams;
    expect(back.getAll("journal")).toEqual(params.journal);
    expect(back.get("q")).toBe("maths");
    expect(back.get("ptec")).toBe("1");
    expect(back.has("page")).toBe(false);
  });

  it("an order or a page size narrows nothing, and clearing keeps both", () => {
    const query = parseListingQuery({ sort: "title", size: "36" });
    expect(isNarrowed(query)).toBe(false);
    const cleared = clearFilters(parseListingQuery({ sort: "title", size: "36", year: "2023", q: "x", ptec: "1" }));
    expect(cleared).toEqual(query);
  });

  it("an unknown order is the newest first, including an inherited name", () => {
    expect(resolveSort("views")).toBe("views");
    expect(resolveSort("")).toBe("newest");
    expect(resolveSort("toString")).toBe("newest");
  });
});

describe("selecting", () => {
  it("widens within one filter and narrows across filters", () => {
    expect(ids({ year: "2023" })).toEqual(["a", "c"]);
    expect(ids({ year: ["2023", "2021"] })).toEqual(["a", "b", "c"]);
    expect(ids({ year: ["2023", "2021"], journal: "journal-one", type: "review" })).toEqual(["b"]);
    expect(ids({ ptec: "1" })).toEqual(["a"]);
    expect(ids({ keyword: "numeracy" })).toEqual(["c"]);
    expect(ids({ access: ["open", "recordOnly"] })).toEqual(["a", "c", "d"]);
  });

  it("a link that names the journal still selects it, as its slug", () => {
    const query = resolveJournalNames(parseListingQuery({ journal: ["Journal One", "Loose, Title: One"] }), ROWS);
    expect(query.journal).toEqual(["journal-one", "Loose, Title: One"]);
    expect(resolveJournalNames(parseListingQuery({ journal: "gone" }), ROWS).journal).toEqual(["gone"]);
  });

  it("an article with no date has no year: the day it was added is not one", () => {
    expect(ids({ year: "2026" })).toEqual([]);
    expect(facets({}).year.map((o) => o.value)).toEqual(["2023", "2021"]);
  });
});

describe("filter counts", () => {
  it("every count is the number of results that choice alone leads to", () => {
    const params = { year: "2023" };
    for (const key of ["access", "journal", "type"] as const) {
      for (const option of facets(params)[key]) {
        expect(ids({ ...params, [key]: option.value })).toHaveLength(option.count);
      }
    }
    // A filter's own selection does not empty its other values.
    expect(facets(params).year).toEqual([{ value: "2023", count: 2 }, { value: "2021", count: 1 }]);
  });

  it("a filter with one value is not offered, unless it is applied", () => {
    const one = ROWS.slice(0, 1);
    const empty = filterListing(one, parseListingQuery({})).facets;
    expect(Object.values(empty).flat()).toEqual([]);
    expect(filterListing(one, parseListingQuery({ year: "2023" })).facets.year).toEqual([{ value: "2023", count: 1 }]);
  });

  it("a selected value stays listed when nothing matches it, so it can be taken off", () => {
    expect(facets({ type: "review", year: "2023" }).type).toContainEqual({ value: "review", count: 0 });
  });
});

describe("searching by DOI", () => {
  const article = ROWS[0].pub;
  it.each([
    "10.61945/cjbar.2023.5.2.07",
    "https://doi.org/10.61945/CJBAR.2023.5.2.07",
    "http://dx.doi.org/10.61945/cjbar.2023.5.2.07.",
    "doi: 10.61945/cjbar.2023.5.2.07",
    "doi.org/10.61945%2Fcjbar.2023.5.2.07",
    "10.61945",
  ])("%s finds the article", (q) => expect(matchesQuery(article, q)).toBe(true));

  it("finds a DOI stored as an address", () => {
    expect(matchesQuery(pub({ id: "x", doi: "https://doi.org/10.1000/xyz" }), "10.1000/xyz")).toBe(true);
  });

  it("does not match every article on a bare resolver address, or another DOI", () => {
    expect(matchesQuery(article, "https://doi.org/")).toBe(false);
    expect(matchesQuery(article, "https://doi.org")).toBe(false);
    expect(matchesQuery(article, "10.1000/other")).toBe(false);
  });

  it("an ordinary word is not looked for inside DOIs", () => {
    expect(doiNeedle("cjbar")).toBeNull();
    expect(doiNeedle("10.5 grade average")).toBeNull();
    expect(matchesQuery(article, "cjbar")).toBe(false);
  });
});

describe("order", () => {
  it("puts an article with no date last, oldest or newest first, whenever it was added", () => {
    const undated = pub({ id: "u", published_at: "2026-01-01" });
    const older = pub({ id: "o", publication_date: "2001-01-01" });
    const newer = pub({ id: "n", publication_date: "2020-01-01" });
    const ids = (sort: string) => [undated, older, newer].sort(SORTERS[sort]).map((p) => p.id);
    expect(ids("newest")).toEqual(["n", "o", "u"]);
    expect(ids("oldest")).toEqual(["o", "n", "u"]);
  });
});
