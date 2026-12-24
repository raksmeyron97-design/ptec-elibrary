// Source scans for decision Q-C: a members-only book's FILE is protected too.
// Each guards an absence or an order that no behavioural test would notice.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) =>
  readFileSync(join(__dirname, "..", "..", p), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const UPDATE = read("app/(admin)/admin/(protected)/books/actions.ts").split("export async function updateBook(")[1];
const REPLACE = read("app/actions/ebooks.ts").split("export async function replaceBookFile(")[1].split("export type BulkEbookAction")[0];

describe("the file follows the audience", () => {
  it("restricting moves the file before the audience is saved; lifting moves it after", () => {
    const save = UPDATE.indexOf("await runUpdate(payload)");
    const protect = UPDATE.indexOf('placeBookFiles(supabase, bookId, "protected"');
    const release = UPDATE.indexOf('placeBookFiles(supabase, bookId, "public"');
    expect(protect).toBeGreaterThan(-1);
    expect(protect).toBeLessThan(save);
    expect(UPDATE.slice(protect, save)).toContain("if (!placed.ok) throw");
    expect(release).toBeGreaterThan(save);
  });

  it("a replaced PDF is protected before any row names it", () => {
    const protect = REPLACE.indexOf('placeFile(fileUrl, "protected"');
    expect(protect).toBeGreaterThan(-1);
    expect(protect).toBeLessThan(REPLACE.indexOf("file_url: fileUrl"));
    expect(REPLACE).not.toContain("file_url: file.fileUrl");
  });

  it("restoring an old version never writes the audience", () => {
    const excluded = read("app/actions/content-versions.ts").split("RESTORE_EXCLUDED = new Set([")[1].split("]);")[0];
    expect(excluded).toContain('"audience_scope"');
  });

  it("the file manager refuses to carry a file across the boundary", () => {
    const src = read("app/actions/storage.ts");
    for (const fn of ["moveStorageFile", "copyStorageFile"]) {
      expect(src).toMatch(new RegExp(`crossesProtected\\(storageKey, destinationFolder\\) \\?\\?\\s*\\(await ${fn}\\(`));
    }
  });

  it("stored files are read through zimaFetch, which knows the protected route", () => {
    for (const f of ["lib/pdf-page-index.ts", "scripts/repair-khmer-pages.ts", "scripts/ocr-khmer-tesseract.ts"]) {
      expect(read(f), f).toContain("await zimaFetch(url.href)");
      expect(read(f), f).not.toMatch(/await fetch\(url\)/);
    }
  });
});

describe("the access records expire at once", () => {
  it.each(["app/api/books/[slug]/file/route.ts", "app/[locale]/(public)/books/[slug]/read/page.tsx", "lib/books/restricted.ts"])(
    "%s carries the access tag",
    (f) => expect(read(f)).toContain('tags: ["books", BOOK_ACCESS_TAG]'),
  );

  it("the tag is expired by both actions, and never marked merely stale", () => {
    expect(UPDATE).toContain("updateTag(BOOK_ACCESS_TAG)");
    expect(REPLACE).toContain("updateTag(BOOK_ACCESS_TAG)");
    for (const f of ["app/(admin)/admin/(protected)/books/actions.ts", "app/actions/ebooks.ts", "lib/cache/revalidate.ts"]) {
      expect(read(f), f).not.toMatch(/revalidateTag\(\s*(BOOK_ACCESS_TAG|"book-access")/);
    }
  });
});
