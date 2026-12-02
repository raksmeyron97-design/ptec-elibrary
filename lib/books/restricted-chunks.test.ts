import { describe, it, expect, vi, beforeEach } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import type { RestrictedBooks } from "./restricted";

/**
 * A restricted book's text must never become a public search snippet
 * (0151 `catalogue_only`; Institutional Book Access PR 1a-i).
 *
 * Two public callers used to call `match_book_chunks` with no
 * `p_exclude_ids` — which defaults to '{}' — and no row filter, so a
 * catalogue-only book's chunk could be returned as a snippet by /search
 * (lib/search/native-search.ts) and by /api/search (app/api/search/route.ts).
 * Both now go through matchUnscopedBookChunks(). These tests prove the
 * restricted ids cannot reach the response, including when the database
 * IGNORES the exclusion and returns the rows anyway.
 */

const getRestrictedBookIds = vi.fn<() => Promise<RestrictedBooks>>();

vi.mock("@/lib/books/restricted", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./restricted")>()),
  getRestrictedBookIds: () => getRestrictedBookIds(),
}));
vi.mock("@/lib/ai/provider", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/provider")>()),
  embeddingsConfigured: () => true,
  embedQuery: async () => [0.1, 0.2, 0.3],
}));
vi.mock("@/lib/rate-limit-policy", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/rate-limit-policy")>()),
  isExpensiveSearchDisabled: () => false,
}));

const { matchUnscopedBookChunks } = await import("./restricted-chunks");
const { semanticPassages } = await import("@/lib/search/native-search");

const SECRET = "WITHDRAWN-BOOK-TEXT-MUST-NOT-LEAK";

const row = (source: string, record_id: string, content: string) => ({
  source,
  record_id,
  ref: `${record_id}-slug`,
  title: `Title ${record_id}`,
  author: "A",
  cover_url: null,
  page_no: 7,
  content,
  similarity: 0.9,
});

/** The RPC returns these whatever it is asked — as if p_exclude_ids were ignored. */
const RPC_ROWS = [
  row("book", "book-withdrawn", `${SECRET} page text`),
  row("book", "book-open", "open book text"),
  row("research", "thesis-1", "thesis text"),
  row("publication", "pub-1", "article text"),
];

function fakeDb(rows = RPC_ROWS, error: { message: string } | null = null) {
  const rpc = vi.fn<(fn: string, args: Record<string, unknown>) => Promise<{ data: typeof rows | null; error: typeof error }>>(
    async () => ({ data: error ? null : rows, error }),
  );
  return { rpc } as unknown as { rpc: typeof rpc } & Parameters<typeof matchUnscopedBookChunks>[0];
}

const known = (...ids: string[]): RestrictedBooks => ({ ok: true, ids: new Set(ids) });
const unknown: RestrictedBooks = { ok: false, ids: null };

beforeEach(() => getRestrictedBookIds.mockReset());

describe("matchUnscopedBookChunks", () => {
  const query = { queryEmbedding: [0.1], matchCount: 12, minSimilarity: 0.3 };

  it("asks the RPC to exclude the restricted books", async () => {
    getRestrictedBookIds.mockResolvedValue(known("book-withdrawn"));
    const db = fakeDb();
    await matchUnscopedBookChunks(db, query);
    expect(db.rpc).toHaveBeenCalledWith("match_book_chunks", {
      query_embedding: [0.1],
      match_count: 12,
      min_similarity: 0.3,
      p_exclude_ids: ["book-withdrawn"],
    });
  });

  it("drops a restricted book's rows even when the RPC returns them", async () => {
    getRestrictedBookIds.mockResolvedValue(known("book-withdrawn"));
    const result = await matchUnscopedBookChunks(fakeDb(), query);
    expect(result.ok).toBe(true);
    expect(result.rows.map((r) => r.record_id)).toEqual(["book-open", "thesis-1", "pub-1"]);
    expect(JSON.stringify(result)).not.toContain(SECRET);
  });

  it("fails closed: an unreadable restricted set admits no book row at all", async () => {
    getRestrictedBookIds.mockResolvedValue(unknown);
    const db = fakeDb();
    const result = await matchUnscopedBookChunks(db, query);
    expect(db.rpc.mock.calls[0][1]).toMatchObject({ p_exclude_ids: [] });
    expect(result.rows.map((r) => r.record_id)).toEqual(["thesis-1", "pub-1"]);
  });

  it("keeps the RPC's order and shape for what it admits", async () => {
    getRestrictedBookIds.mockResolvedValue(known());
    const result = await matchUnscopedBookChunks(fakeDb(), query);
    expect(result.rows).toEqual(RPC_ROWS);
  });

  it("reports an RPC failure as no rows", async () => {
    getRestrictedBookIds.mockResolvedValue(known());
    const result = await matchUnscopedBookChunks(fakeDb(RPC_ROWS, { message: "boom" }), query);
    expect(result).toEqual({ ok: false, rows: [], error: "boom" });
  });
});

describe("/search semantic passages (native-search semanticPassages)", () => {
  type Db = Parameters<typeof semanticPassages>[0];

  it("sends the restricted book ids as p_exclude_ids", async () => {
    getRestrictedBookIds.mockResolvedValue(known("book-withdrawn"));
    const db = fakeDb();
    await semanticPassages(db as unknown as Db, "teaching methods", 6);
    expect(db.rpc).toHaveBeenCalledTimes(1);
    expect(db.rpc.mock.calls[0][0]).toBe("match_book_chunks");
    expect(db.rpc.mock.calls[0][1]).toMatchObject({ p_exclude_ids: ["book-withdrawn"] });
  });

  // The RPC fake returns the withdrawn book's chunk REGARDLESS of
  // p_exclude_ids, so this passes only because of the row filter.
  it("no returned snippet carries restricted text, even when the RPC ignores the exclusion", async () => {
    getRestrictedBookIds.mockResolvedValue(known("book-withdrawn"));
    const hits = await semanticPassages(fakeDb() as unknown as Db, "teaching methods", 6);
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(h.snippet).not.toContain(SECRET);
  });

  it("never returns a snippet or hit for a restricted book", async () => {
    getRestrictedBookIds.mockResolvedValue(known("book-withdrawn"));
    const hits = await semanticPassages(fakeDb() as unknown as Db, "teaching methods", 6);
    expect(hits.map((h) => h.recordId)).not.toContain("book-withdrawn");
    expect(hits.map((h) => h.recordId)).toEqual(["book-open", "thesis-1", "pub-1"]);
    expect(JSON.stringify(hits)).not.toContain(SECRET);
  });

  it("returns no book snippet when the restricted set cannot be read", async () => {
    getRestrictedBookIds.mockResolvedValue(unknown);
    const hits = await semanticPassages(fakeDb() as unknown as Db, "teaching methods", 6);
    expect(hits.every((h) => h.recordType !== "book")).toBe(true);
    expect(JSON.stringify(hits)).not.toContain(SECRET);
  });
});

// ── Structural: no public path calls the RPC bare ───────────────────────────
//
// /api/search's chunkSearch lives in a route file, which Next only lets export
// route fields, so it is pinned by source rather than by a call. The rule is
// general: outside the helper, the only caller of match_book_chunks is the
// assistant's semantic leg, which applies the same two halves itself.

const ROOTS = ["app", "components", "lib"];
const SKIP_DIRS = new Set(["node_modules", ".next", ".claude", "__snapshots__"]);

function* sourceFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* sourceFiles(full);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) yield full;
  }
}

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

describe("match_book_chunks callers", () => {
  it("only the helper and the assistant's semantic leg call the RPC", () => {
    const callers: string[] = [];
    for (const root of ROOTS) {
      for (const file of sourceFiles(root)) {
        if (/rpc\(\s*["'`]match_book_chunks["'`]/.test(readFileSync(file, "utf8"))) {
          callers.push(file.split(sep).join("/"));
        }
      }
    }
    expect(callers.sort()).toEqual(["lib/ai/retrieval.ts", "lib/books/restricted-chunks.ts"]);
  });

  it("the assistant's leg still excludes AND filters", () => {
    const src = read("lib/ai/retrieval.ts");
    expect(src).toMatch(/p_exclude_ids:\s*restrictedIdList\(restricted\)/);
    expect(src).toMatch(/dropRestrictedRows\(\s*\(\(data \?\? \[\]\) as ChunkRow\[\]\)/);
  });

  it("/api/search builds its passages from the helper's rows", () => {
    const src = read("app/api/search/route.ts");
    const body = src.slice(src.indexOf("async function chunkSearch"), src.indexOf("return passages;"));
    expect(body).toMatch(/await matchUnscopedBookChunks\(db,/);
    expect(body).toMatch(/for \(const r of result\.rows/);
    expect(body).not.toMatch(/\.rpc\(/);
  });

  it("/search builds its semantic hits from the helper's rows", () => {
    const src = read("lib/search/native-search.ts");
    const body = src.slice(src.indexOf("export async function semanticPassages"), src.indexOf("function mergePageHits"));
    expect(body).toMatch(/await matchUnscopedBookChunks\(db,/);
    expect(body).toMatch(/for \(const r of result\.rows/);
    expect(body).not.toMatch(/\.rpc\(/);
  });
});
