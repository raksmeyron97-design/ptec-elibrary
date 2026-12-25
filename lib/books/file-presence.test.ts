import { describe, it, expect, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import {
  bookFileExists,
  isMissingFilePresenceColumn,
  withFilePresenceFallback,
  FILE_PRESENCE_COLUMN,
  LEGACY_FILE_PRESENCE_COLUMN,
  type FilePresenceColumn,
} from "./file-presence";
import { mapRowToBook } from "./index";

/**
 * PR 1a-i of Institutional Book Access: public and session readers learn
 * whether a book HAS a file (`book_files.has_file`, 0176) without ever being
 * handed the storage address (`file_url`), which Zima serves anonymously.
 *
 * The migration that withdraws `file_url` from anon/authenticated is a later,
 * separate step. This file pins everything that step will rely on.
 */

const STORAGE_URL = "https://api.storage-ptec.online/files/books/x/y/book.pdf";

describe("bookFileExists — one rule for both row shapes", () => {
  it("believes has_file when the row carries it", () => {
    expect(bookFileExists({ has_file: true })).toBe(true);
    expect(bookFileExists({ has_file: false })).toBe(false);
  });

  it("prefers has_file over a legacy file_url on the same row", () => {
    expect(bookFileExists({ has_file: false, file_url: STORAGE_URL })).toBe(false);
  });

  it("reads a legacy file_url exactly as the generated column does", () => {
    expect(bookFileExists({ file_url: STORAGE_URL })).toBe(true);
    // coalesce(btrim(file_url), '') <> '' — btrim with no argument trims spaces.
    expect(bookFileExists({ file_url: "" })).toBe(false);
    expect(bookFileExists({ file_url: "   " })).toBe(false);
    expect(bookFileExists({ file_url: null })).toBe(false);
  });

  it("a missing row is no file", () => {
    expect(bookFileExists(null)).toBe(false);
    expect(bookFileExists(undefined)).toBe(false);
    expect(bookFileExists({})).toBe(false);
  });
});

describe("isMissingFilePresenceColumn — only a pre-0176 schema", () => {
  it("recognises the undefined-column error that names has_file", () => {
    expect(
      isMissingFilePresenceColumn({ code: "42703", message: "column book_files_1.has_file does not exist" }),
    ).toBe(true);
    expect(isMissingFilePresenceColumn({ code: "PGRST204", message: "Could not find the 'has_file' column" })).toBe(true);
  });

  it("is not fooled by another missing column — those have their own fallbacks", () => {
    expect(isMissingFilePresenceColumn({ code: "42703", message: "column reading_progress.last_page does not exist" })).toBe(false);
    expect(isMissingFilePresenceColumn({ code: "42703", message: "column books_with_stats.featured_at does not exist" })).toBe(false);
  });

  // The future least-privilege migration answers a file_url read with 42501.
  // Retrying THAT with file_url would be pointless at best; it must surface.
  it("never treats a permission error as a missing column", () => {
    expect(
      isMissingFilePresenceColumn({ code: "42501", message: "permission denied for column has_file of relation book_files" }),
    ).toBe(false);
  });

  // Captured verbatim from a local PostgREST with 0176 applied: a different,
  // misspelt column whose HINT names has_file. The column exists; this is
  // not the pre-0176 case and must not trigger the fallback.
  it("ignores a hint that merely suggests has_file", () => {
    expect(
      isMissingFilePresenceColumn({
        code: "42703",
        details: null,
        hint: 'Perhaps you meant to reference the column "book_files_1.has_file".',
        message: "column book_files_1.has_filex does not exist",
      }),
    ).toBe(false);
  });

  it("no error is not a missing column", () => {
    expect(isMissingFilePresenceColumn(null)).toBe(false);
  });
});

describe("withFilePresenceFallback", () => {
  it("asks for has_file first and stops there when it answers", async () => {
    const run = vi.fn<(c: FilePresenceColumn) => Promise<{ data: number[]; error: null }>>(
      async () => ({ data: [1], error: null }),
    );
    await withFilePresenceFallback(run);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith(FILE_PRESENCE_COLUMN);
  });

  it("falls back to file_url once, only when has_file does not exist", async () => {
    const run = vi.fn(async (column: FilePresenceColumn) =>
      column === FILE_PRESENCE_COLUMN
        ? { data: null, error: { code: "42703", message: "column book_files_1.has_file does not exist" } }
        : { data: [1], error: null },
    );
    const result = await withFilePresenceFallback(run);
    expect(run.mock.calls.map(([c]) => c)).toEqual([FILE_PRESENCE_COLUMN, LEGACY_FILE_PRESENCE_COLUMN]);
    expect(result.error).toBeNull();
  });

  it("returns any other error untouched, without a second query", async () => {
    const denied = { code: "42501", message: "permission denied for table book_files" };
    const run = vi.fn<(c: FilePresenceColumn) => Promise<{ data: null; error: typeof denied }>>(
      async () => ({ data: null, error: denied }),
    );
    const result = await withFilePresenceFallback(run);
    expect(run).toHaveBeenCalledTimes(1);
    expect(result.error).toBe(denied);
  });
});

describe("mapRowToBook — a public row never needs, or yields, the address", () => {
  const base = { id: "11111111-2222-3333-4444-555555555555", slug: "s", title: "T" };

  it("turns has_file into the authenticated proxy href", () => {
    const book = mapRowToBook({ ...base, book_files: [{ format: "pdf", has_file: true }] });
    expect(book.pdfUrl).toBe(`/api/books/${base.id}/file`);
  });

  it("a book without a file has no reader link", () => {
    expect(mapRowToBook({ ...base, book_files: [{ format: "pdf", has_file: false }] }).pdfUrl).toBeNull();
    expect(mapRowToBook({ ...base, book_files: [] }).pdfUrl).toBeNull();
  });

  // Service-role readers still select file_url; their behaviour is unchanged
  // and the address still never reaches the mapped Book.
  it("a service-role row with file_url maps to the same proxy href", () => {
    const book = mapRowToBook({ ...base, book_files: [{ format: "pdf", file_url: STORAGE_URL }] });
    expect(book.pdfUrl).toBe(`/api/books/${base.id}/file`);
    expect(JSON.stringify(book)).not.toContain("storage-ptec");
  });

  it("a has_file row carries no storage address anywhere in the mapped Book", () => {
    const book = mapRowToBook({ ...base, book_files: [{ format: "pdf", has_file: true }] });
    const json = JSON.stringify(book);
    expect(json).not.toContain("file_url");
    expect(json).not.toContain("storage-ptec");
  });

  // ── Fail-closed: no valid id, no link — never the raw address ────────────
  // Before this, a row without an id fell back to `pdfFile.file_url`, which
  // made the shared mapper capable of publishing a permanent Zima URL.

  it("a file WITHOUT a book id gets no link, not the raw address", () => {
    const { id: _id, ...noId } = base;
    void _id;
    const book = mapRowToBook({ ...noId, book_files: [{ format: "pdf", file_url: STORAGE_URL }] });
    expect(book.pdfUrl).toBeNull();
    expect(JSON.stringify(book)).not.toContain("storage-ptec");
  });

  it("an id that is not a book uuid cannot name a proxy route either", () => {
    for (const id of ["", "  ", "not-a-uuid", "../../etc", 42, null]) {
      const book = mapRowToBook({ ...base, id, book_files: [{ format: "pdf", file_url: STORAGE_URL }] });
      expect(book.pdfUrl, String(id)).toBeNull();
    }
  });

  it("an empty or whitespace-only file_url is no file, with or without an id", () => {
    for (const file_url of ["", " ", "   ", null]) {
      expect(mapRowToBook({ ...base, book_files: [{ format: "pdf", file_url }] }).pdfUrl).toBeNull();
      const { id: _id, ...noId } = base;
      void _id;
      expect(mapRowToBook({ ...noId, book_files: [{ format: "pdf", file_url }] }).pdfUrl).toBeNull();
    }
  });

  // The invariant itself, over every combination of the inputs that matter:
  // whatever the row holds, pdfUrl is either null or the proxy href for THAT
  // row's id — never the stored address.
  it("raw file_url never becomes the public pdfUrl, for any input combination", () => {
    const ids = [base.id, undefined, null, "", "not-a-uuid"];
    const files = [
      [],
      [{ format: "pdf", file_url: STORAGE_URL }],
      [{ format: "pdf", file_url: "  " }],
      [{ format: "pdf", has_file: true }],
      [{ format: "pdf", has_file: false, file_url: STORAGE_URL }],
      [{ format: "pdf", has_file: true, file_url: STORAGE_URL }],
      [{ format: "epub", file_url: STORAGE_URL }],
      [{ format: "epub", file_url: "https://cdn.example/x.epub" }, { format: "pdf", file_url: STORAGE_URL }],
    ];
    for (const id of ids) {
      for (const book_files of files) {
        const { pdfUrl } = mapRowToBook({ ...base, id, book_files });
        expect(pdfUrl === null || pdfUrl === `/api/books/${id}/file`, `${String(id)} ${JSON.stringify(book_files)}`).toBe(true);
        expect(String(pdfUrl)).not.toContain("://");
      }
    }
  });

  // Structural: the pdfUrl expression in mapRowToBook may not mention file_url
  // at all. The broader storage-url-exposure scan forgives a match that also
  // calls bookFileHref, which is exactly the shape the old fallback had.
  it("mapRowToBook's pdfUrl expression does not reference file_url", () => {
    const src = readFileSync(join(process.cwd(), "lib/books/index.ts"), "utf8");
    const expr = src.match(/pdfUrl:\s*([\s\S]*?),\r?\n\s*allowDownload:/);
    expect(expr, "pdfUrl entry not found").not.toBeNull();
    expect(expr![1]).not.toMatch(/file_url/);
  });
});

// ── 0176 itself ──────────────────────────────────────────────────────────────

describe("migration 0176", () => {
  const sql = readFileSync(join(process.cwd(), "supabase/migrations/0176_book_files_has_file.sql"), "utf8")
    // Comments may talk about grants; only statements count.
    .replace(/--.*$/gm, "");

  it("adds has_file as a stored column generated by the same rule bookFileExists applies", () => {
    expect(sql).toMatch(
      /add column if not exists has_file boolean\s+generated always as \(coalesce\(btrim\(file_url\), ''\) <> ''\) stored/i,
    );
  });

  // PR 1a-i changes no privilege. Withdrawing file_url is a separate,
  // separately-approved migration that may only follow once this code is live.
  it("grants and revokes nothing", () => {
    expect(sql).not.toMatch(/\b(grant|revoke)\b/i);
  });
});

// ── 0177: least privilege on book_files / storage_objects ───────────────────
//
// A column-level revoke cannot narrow a table-level grant, so 0177 revokes the
// table grants and grants back named columns. These pin that shape, and that
// the column list is exactly what non-service readers select (next block).

/** The book_files columns anon/authenticated may SELECT after 0177. */
const ANON_GRANTED_BOOK_FILE_COLUMNS = ["id", "book_id", "format", "file_size_kb", "has_file"];

describe("migration 0177", () => {
  const sql = readFileSync(join(process.cwd(), "supabase/migrations/0177_book_files_least_privilege.sql"), "utf8")
    .replace(/--.*$/gm, "")
    .replace(/\s+/g, " ")
    .toLowerCase();

  it("revokes every table privilege on book_files and storage_objects from public, anon and authenticated", () => {
    expect(sql).toContain("revoke all on table public.book_files from public, anon, authenticated;");
    expect(sql).toContain("revoke all on table public.storage_objects from public, anon, authenticated;");
  });

  it("grants back SELECT on exactly the columns public readers use", () => {
    const m = sql.match(/grant select \(([^)]*)\) on table public\.book_files to anon, authenticated;/);
    expect(m, "column grant not found").not.toBeNull();
    const cols = m![1].split(",").map((c) => c.trim()).sort();
    expect(cols).toEqual([...ANON_GRANTED_BOOK_FILE_COLUMNS].sort());
    expect(cols).not.toContain("file_url");
  });

  // A table-level grant would re-cover every column, file_url included.
  it("never grants a table-level privilege on either table, and never grants storage_objects at all", () => {
    expect(sql).not.toMatch(/grant (select|insert|update|delete|truncate|references|trigger|all)[a-z ,]* on (table )?public\.book_files to/);
    expect(sql).not.toMatch(/grant [^;]* on (table )?public\.storage_objects/);
  });

  it("is bounded by a short lock timeout", () => {
    expect(sql).toContain("set local lock_timeout = '2s';");
  });
});

// ── The inventory: who still reads file_url, and with what client ───────────
//
// Every select naming book_files.file_url, found by scanning the source. Each
// must be a SERVICE-ROLE read — one that needs the real address (to stream,
// move, health-check or index the file) or that maps it straight to the proxy
// href on the server. A public or session read must select `has_file`.
//
// The list is exact: a new reader fails this test until it is reviewed and
// either switched to has_file or added here with a reason. That is what keeps
// the later least-privilege migration (withdrawing file_url from anon and
// authenticated) from breaking a page nobody knew about.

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

/** `book_files ( … )` embeds, and `.from("book_files") … .select("…")` reads. */
const EMBED = /book_files\s*\(([^)]*)\)/g;
const DIRECT = /from\(\s*["'`]book_files["'`]\s*\)[\s\S]{0,160}?\.select\(\s*(["'`])([\s\S]*?)\1/g;

function fileUrlReaders(): Set<string> {
  const found = new Set<string>();
  for (const root of ROOTS) {
    for (const file of sourceFiles(root)) {
      const src = readFileSync(file, "utf8");
      const rel = file.split(sep).join("/");
      for (const m of src.matchAll(EMBED)) if (/\bfile_url\b/.test(m[1])) found.add(rel);
      for (const m of src.matchAll(DIRECT)) if (/\bfile_url\b/.test(m[2])) found.add(rel);
    }
  }
  return found;
}

/**
 * Reviewed 2026-12-02. `client` names how the read is authorised:
 *   service   the file constructs the service-role client itself
 *             (createServiceClient, or requirePermission which returns one)
 *   injected  the module takes a client from callers; `callers` must all be
 *             service-role
 */
const SERVICE_ROLE_READERS: Record<string, { why: string; client: "service" } | { why: string; client: "injected"; callers: string[] }> = {
  "app/api/books/[slug]/file/route.ts": { client: "service", why: "streams the bytes — fetching the address IS the job" },
  "app/api/books/[slug]/download/route.ts": { client: "service", why: "streams the bytes for a gated download" },
  "app/api/admin/books/[id]/file/route.ts": { client: "service", why: "the rights-review route (books:write, audited) streams the bytes" },
  "app/api/books/offline-status/route.ts": { client: "service", why: "whether a file EXISTS decides whether a saved copy may stay (Phase 6); the address never leaves — the answer is keep + reason" },
  "app/[locale]/(public)/books/[slug]/page.tsx": { client: "service", why: "mapRowToBook turns it into the proxy href server-side" },
  "app/[locale]/(public)/books/[slug]/read/page.tsx": { client: "service", why: "mapRowToBook turns it into the proxy href server-side" },
  "app/actions/saved-books.ts": { client: "service", why: "maps to bookFileHref server-side" },
  "app/actions/data-quality.ts": { client: "service", why: "admin quality score reads presence only, server-side" },
  "app/actions/ebooks.ts": { client: "service", why: "admin file replacement compares and retires real addresses" },
  "app/(admin)/admin/(protected)/books/actions.ts": { client: "service", why: "admin delete collects real addresses to trash in storage" },
  "app/(admin)/admin/(protected)/edit/[id]/page.tsx": { client: "service", why: "admin editor needs the current file" },
  "app/[locale]/(public)/books/[slug]/_components/RelatedBooks.tsx": { client: "service", why: "server component; mapRowToBook emits the proxy href" },
  "lib/admin/ebooks.ts": { client: "service", why: "admin list's server-side file-status filters; the client row omits it" },
  "lib/publications/related.ts": { client: "service", why: "server-side related-books shelf; mapped to the proxy href" },
  "lib/search/native-search.ts": { client: "service", why: "argument to resolveBookDownloadAccess(); no result field carries it" },
  "lib/books/index.ts": {
    client: "injected",
    why: "BOOK_SELECT, a select string; every importer reads with the service role",
    callers: ["lib/ai/citation-source.ts", "lib/home-data.ts"],
  },
  "lib/books/protected-file.ts": {
    client: "injected",
    why: "moves the file between public and protected storage and rewrites its address (Q-C)",
    callers: ["app/(admin)/admin/(protected)/books/actions.ts", "app/actions/ebooks.ts"],
  },
  "lib/indexing/reconcile.ts": {
    client: "injected",
    why: "the indexer must hold real addresses to extract text",
    callers: ["app/api/cron/index-reconcile/route.ts"],
  },
};

const SERVICE_CLIENT = /\b(createServiceClient|requirePermission)\s*\(/;

describe("book_files.file_url inventory", () => {
  const readers = fileUrlReaders();

  it("names exactly the reviewed service-role readers — nothing new, nothing stale", () => {
    expect([...readers].sort()).toEqual(Object.keys(SERVICE_ROLE_READERS).sort());
  });

  it("every reviewed reader really is service-role", () => {
    const wrong: string[] = [];
    for (const [file, entry] of Object.entries(SERVICE_ROLE_READERS)) {
      const targets = entry.client === "service" ? [file] : entry.callers;
      for (const t of targets) {
        if (!SERVICE_CLIENT.test(readFileSync(join(process.cwd(), t), "utf8"))) wrong.push(`${file} via ${t}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it("BOOK_SELECT is imported only by the callers listed for it", () => {
    const importers: string[] = [];
    for (const root of ROOTS) {
      for (const file of sourceFiles(root)) {
        const src = readFileSync(file, "utf8");
        if (/import\s*\{[^}]*\bBOOK_SELECT\b[^}]*\}\s*from\s*["']@\/lib\/books["']/.test(src)) {
          importers.push(file.split(sep).join("/"));
        }
      }
    }
    const entry = SERVICE_ROLE_READERS["lib/books/index.ts"];
    expect(importers.sort()).toEqual(entry.client === "injected" ? [...entry.callers].sort() : []);
  });

  // After 0177 a non-service read of any other column is a 42501 at runtime —
  // a broken page, not a build error. So every book_files select in a file that
  // does NOT construct a service client may name only granted columns.
  // `${…}` is the has_file/file_url fallback column (file_url is reached only
  // on a pre-0176 schema, where it is still granted).
  it("every non-service read of book_files names only columns 0177 grants", () => {
    const offenders: string[] = [];
    for (const root of ROOTS) {
      for (const file of sourceFiles(root)) {
        const rel = file.split(sep).join("/");
        if (rel in SERVICE_ROLE_READERS) continue; // reviewed above
        const src = readFileSync(file, "utf8");
        if (SERVICE_CLIENT.test(src)) continue;
        const lists = [...src.matchAll(EMBED)].map((m) => m[1]).concat([...src.matchAll(DIRECT)].map((m) => m[2]));
        for (const list of lists) {
          for (const raw of list.split(",")) {
            const col = raw.trim();
            if (!col || /^\$\{[^}]+\}$/.test(col)) continue;
            if (!ANON_GRANTED_BOOK_FILE_COLUMNS.includes(col)) offenders.push(`${rel}: ${col}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  // The two reads this PR moved: the anon listing and the session dashboard.
  // They may name file_url only as the pre-0176 fallback constant.
  it("the anon listing and the session dashboard select has_file, not file_url", () => {
    for (const file of ["lib/books-data.ts", "app/[locale]/(public)/dashboard/page.tsx"]) {
      expect(readers.has(file), file).toBe(false);
      const src = readFileSync(join(process.cwd(), file), "utf8");
      expect(src, file).toMatch(/withFilePresenceFallback/);
    }
  });
});
