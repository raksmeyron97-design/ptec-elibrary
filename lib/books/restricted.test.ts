import { describe, it, expect } from "vitest";
import {
  dropRestrictedRows,
  readRestrictedIds,
  restrictedIdList,
  RESTRICTED_FILTER,
  type RestrictedBooks,
} from "./restricted";

const known = (...ids: string[]): RestrictedBooks => ({ ok: true, ids: new Set(ids) });
const unknown: RestrictedBooks = { ok: false, ids: null };

const rows = [
  { record_type: "book", record_id: "book-open", page_no: 1 },
  { record_type: "book", record_id: "book-withdrawn", page_no: 2 },
  { record_type: "research", record_id: "thesis-1", page_no: 3 },
  { record_type: "publication", record_id: "pub-1", page_no: 4 },
];

describe("dropRestrictedRows", () => {
  it("drops only the withdrawn book's rows", () => {
    const kept = dropRestrictedRows(rows, known("book-withdrawn"));
    expect(kept.map((r) => r.record_id)).toEqual(["book-open", "thesis-1", "pub-1"]);
  });

  it("keeps everything when nothing is restricted", () => {
    expect(dropRestrictedRows(rows, known())).toHaveLength(4);
  });

  // The fail-closed half. An unreadable set is not "nothing is restricted":
  // admitting text the library has withdrawn is the thing the setting exists
  // to prevent, so the unknown case refuses rather than admits.
  it("drops EVERY book row when the set could not be read", () => {
    const kept = dropRestrictedRows(rows, unknown);
    expect(kept.map((r) => r.record_id)).toEqual(["thesis-1", "pub-1"]);
  });

  // 0151 is a policy on `books`. Applying it to resources it does not
  // describe would be a different bug, and would silently disable thesis
  // retrieval on any database hiccup.
  it("never touches theses or publications, even when the set is unknown", () => {
    const others = rows.filter((r) => r.record_type !== "book");
    expect(dropRestrictedRows(others, unknown)).toEqual(others);
  });

  it("does not mutate its input", () => {
    const before = [...rows];
    dropRestrictedRows(rows, known("book-withdrawn"));
    expect(rows).toEqual(before);
  });
});

describe("restrictedIdList", () => {
  it("passes the ids an RPC needs", () => {
    expect(restrictedIdList(known("a", "b")).sort()).toEqual(["a", "b"]);
  });

  // The RPC parameter is an OPTIMISATION — it keeps withdrawn books out of
  // the candidate set. Correctness is dropRestrictedRows' job, so an unknown
  // set must not be sent as "exclude nothing" AND then trusted; it sends an
  // empty list and the row filter refuses everything afterwards.
  it("sends nothing when the set is unknown, leaving the row filter to refuse", () => {
    expect(restrictedIdList(unknown)).toEqual([]);
    expect(dropRestrictedRows(rows, unknown).every((r) => r.record_type !== "book")).toBe(true);
  });
});

// ── The restricted-set read (0151 + 0187) ─────────────────────────────────────
//
// The Gate 1 trap: treating ANY undefined-column error as "nothing is
// restricted" would, on a database without 0187, switch catalogue_only
// protection off together with the audience. A missing audience column must
// fall back to the catalogue-only question — never to the empty set.

type Filter = { or: string } | { eq: [string, string] };
type Reply = { data: { id: string }[] | null; error: { code?: string; message?: string } | null };

function db(...replies: Reply[]) {
  const asked: Filter[] = [];
  const ask = async (f: Filter) => {
    asked.push(f);
    const next = replies.shift();
    if (!next) throw new Error("unexpected query");
    return next;
  };
  return { ask, asked };
}
const ok = (...ids: string[]): Reply => ({ data: ids.map((id) => ({ id })), error: null });
const missingColumn = (column: string): Reply => ({ data: null, error: { code: "42703", message: `column books.${column} does not exist` } });

describe("readRestrictedIds", () => {
  it("asks for catalogue-only OR a non-public audience, in one read", async () => {
    const { ask, asked } = db(ok("cat-1", "members-1"));
    expect(await readRestrictedIds(ask)).toEqual(["cat-1", "members-1"]);
    expect(asked).toEqual([{ or: RESTRICTED_FILTER }]);
    expect(RESTRICTED_FILTER).toContain("file_access.eq.catalogue_only");
    expect(RESTRICTED_FILTER).toContain("audience_scope.neq.public");
  });

  it("a database without 0187 still restricts catalogue-only books (the trap)", async () => {
    const { ask, asked } = db(missingColumn("audience_scope"), ok("cat-1"));
    expect(await readRestrictedIds(ask)).toEqual(["cat-1"]);
    expect(asked[1]).toEqual({ eq: ["file_access", "catalogue_only"] });
  });

  it("a database without 0151 has nothing restricted — a certainty, not a guess", async () => {
    const { ask } = db(missingColumn("file_access"));
    expect(await readRestrictedIds(ask)).toEqual([]);
  });

  it("without 0187 AND 0151, the second step resolves to nothing", async () => {
    const { ask } = db(missingColumn("audience_scope"), missingColumn("file_access"));
    expect(await readRestrictedIds(ask)).toEqual([]);
  });

  it("any other failure THROWS, so the cache stores nothing and callers fail closed", async () => {
    await expect(readRestrictedIds(db({ data: null, error: { code: "57014", message: "statement timeout" } }).ask)).rejects.toThrow();
  });

  it("a failure on the fallback step throws too — never the empty set", async () => {
    await expect(
      readRestrictedIds(db(missingColumn("audience_scope"), { data: null, error: { code: "08006", message: "connection lost" } }).ask),
    ).rejects.toThrow();
  });

  it("an error that merely MENTIONS a column without saying it is missing is a failure", async () => {
    await expect(
      readRestrictedIds(db({ data: null, error: { code: "XX000", message: "audience_scope index corrupt" } }).ask),
    ).rejects.toThrow();
  });
});
