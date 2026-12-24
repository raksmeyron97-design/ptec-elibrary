// Source scans for the audience boundary (0187, Institutional Book Access
// Phases 4 + 5). Like file-access-boundary.test.ts, these read SOURCE because
// every defect they guard against is an absence: a surface that decides from
// the file policy alone, a select that never asks for the audience (absent
// reads as public), a membership that ends up in a cache, an override that
// runs before the audience refusal. The behaviour is in audience.test.ts and
// the two route suites; this pins that every surface goes through it.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { BOOK_AUDIENCE_VALUES } from "./audience";

const ROOT = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}
function bodyOnly(src: string): string {
  return stripComments(src).replace(/^\s*import\s[\s\S]*?;\s*$/gm, "");
}
function gitFiles(...globs: string[]): string[] {
  return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "--", ...globs], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean);
}

const FILE_ROUTE = "app/api/books/[slug]/file/route.ts";
const DOWNLOAD_ROUTE = "app/api/books/[slug]/download/route.ts";
const READ_PAGE = "app/[locale]/(public)/books/[slug]/read/page.tsx";
const DETAIL_PAGE = "app/[locale]/(public)/books/[slug]/page.tsx";

/** Every surface that reads a book row AND decides what it offers. */
const DECIDERS = [
  FILE_ROUTE,
  DOWNLOAD_ROUTE,
  READ_PAGE,
  DETAIL_PAGE,
  "lib/search/native-search.ts",
  "lib/metadata-exports/works.ts",
];

describe("one decision for every surface", () => {
  it("nothing outside lib/books decides from the file policy alone", () => {
    // resolveBookDownloadAccess() cannot see the audience. A caller that asks
    // it directly would offer a members-only book to everyone.
    const offenders = gitFiles("app/**/*.ts", "app/**/*.tsx", "lib/**/*.ts", "components/**/*.tsx", "components/**/*.ts")
      .filter((f) => !f.includes(".test.") && f !== "lib/books/access.ts" && f !== "lib/books/audience.ts")
      .filter((f) => /\bresolveBookDownloadAccess\s*\(|\bbookDownloadAllowed\s*\(/.test(stripComments(read(f))));
    expect(offenders).toEqual([]);
  });

  it.each(DECIDERS)("%s resolves through resolveBookAccess and asks for audience_scope", (file) => {
    const src = stripComments(read(file));
    expect(src).toContain("resolveBookAccess(");
    // An absent column reads as public, so a select that forgets it publishes
    // a members-only book. Asked for in the same read as the file policy.
    expect(src).toMatch(/, audience_scope\b/);
    expect(src).toMatch(/audience_scope:/);
  });

  it("the SEO builder is handed the audience by the page that renders it", () => {
    expect(stripComments(read("lib/seo/book-seo.ts"))).toMatch(/audience_scope: book\.audienceScope/);
    expect(stripComments(read(DETAIL_PAGE))).toMatch(/audienceScope: book\.audienceScope/);
    expect(stripComments(read(DETAIL_PAGE))).toMatch(/audienceScope: \(book as \{ audience_scope/);
  });

  it("the mapped Book carries the audience, so pages that map a row keep it", () => {
    expect(stripComments(read("lib/books/index.ts"))).toMatch(/audienceScope:\s*row\.audience_scope/);
  });
});

describe("the file route — the boundary", () => {
  const src = bodyOnly(read(FILE_ROUTE));
  const handler = src.slice(src.indexOf("export async function GET"));

  it("reads the membership inside the request, never inside the cached book read", () => {
    const cached = src.slice(src.indexOf("unstable_cache("), src.indexOf("export async function GET"));
    expect(cached).not.toContain("getMembershipViewer");
    expect(handler).toContain("getMembershipViewer(user)");
  });

  it("decides the audience after the session and before every storage call", () => {
    const audience = handler.indexOf("policy.membersOnly");
    expect(audience).toBeGreaterThan(handler.indexOf("auth.getUser"));
    for (const fetcher of ["zimaFetch(", "getSignedUrl("]) {
      expect(audience, fetcher).toBeLessThan(handler.indexOf(fetcher));
    }
  });

  it("refuses ?offline=1 for a members-only book", () => {
    expect(handler).toMatch(/searchParams\.get\("offline"\) === "1"/);
    expect(handler).toMatch(/if \(offline \|\| !access\.canServeBytes\)/);
  });
});

describe("the download route", () => {
  it("refuses a members-only book BEFORE the librarian override is consulted", () => {
    const src = bodyOnly(read(DOWNLOAD_ROUTE));
    const refusal = src.indexOf("access.membersOnly");
    expect(refusal).toBeGreaterThan(-1);
    expect(refusal).toBeLessThan(src.indexOf("canOverrideBookDownloadPolicy("));
    expect(refusal).toBeLessThan(src.indexOf("zimaFetch("));
    // No membership is read here: nobody downloads a members-only book (Q3).
    expect(src).not.toContain("getMembershipViewer");
  });
});

describe("membership is never cached", () => {
  it("the membership reader has no cache of any kind", () => {
    const src = stripComments(read("lib/institutional/membership-server.ts"));
    expect(src).not.toMatch(/unstable_cache|"use cache"|cacheTag|cacheLife/);
  });

  it.each([READ_PAGE, DETAIL_PAGE])("%s reads it per request, outside every unstable_cache", (file) => {
    const src = bodyOnly(read(file));
    for (const m of src.matchAll(/unstable_cache\(/g)) {
      // the cached function body ends at its key array
      const end = src.indexOf("],", m.index);
      expect(src.slice(m.index, end)).not.toContain("getMembershipViewer");
    }
    expect(src).toContain("getMembershipViewer(");
  });
});

describe("no cache entry from before 0187 can be served for the new shape", () => {
  // Each of these caches gained audience_scope. An entry stored under the old
  // key carries no audience — which reads as PUBLIC.
  it.each([
    [FILE_ROUTE, '"book-file-record"', '"book-file-record-v2"'],
    [READ_PAGE, '"book-read"', '"book-read-v2"'],
    [DETAIL_PAGE, '"book-meta-v3"', '"book-meta-v4"'],
    [DETAIL_PAGE, '"book-detail-v2"', '"book-detail-v3"'],
    ["lib/books/restricted.ts", '"ai-restricted-book-ids"', '"ai-restricted-book-ids-v2"'],
  ])("%s does not use %s", (file, old, current) => {
    const src = stripComments(read(file));
    expect(src).not.toContain(old);
    expect(src).toContain(current);
  });
});

describe("the restricted set (Phase 5)", () => {
  it("is read through the stepwise reader, inside the tagged cache", () => {
    const src = stripComments(read("lib/books/restricted.ts"));
    const cached = src.slice(src.indexOf("const loadRestrictedBookIds = unstable_cache("));
    expect(cached).toContain("readRestrictedIds(");
    expect(src).toMatch(/tags: \["books", BOOK_ACCESS_TAG\]/);
    // The old single-predicate read must not come back on its own.
    expect(cached.slice(0, cached.indexOf("]"))).not.toMatch(/\.eq\("file_access", "catalogue_only"\)/);
  });
});

describe("migration 0187", () => {
  const sql = read("supabase/migrations/0187_books_audience_scope.sql");

  it("allows exactly the values the code knows, defaulting to public", () => {
    const check = sql.match(/check \(audience_scope in \(([^)]+)\)\)/);
    expect(check).not.toBeNull();
    const values = check![1].split(",").map((v) => v.trim().replace(/'/g, ""));
    expect(values).toEqual([...BOOK_AUDIENCE_VALUES]);
    expect(sql).toMatch(/audience_scope text not null default 'public'/);
  });

  it("is additive: no update of existing rows, no grant change", () => {
    const body = sql.replace(/--.*$/gm, "");
    expect(body).not.toMatch(/\bupdate\s+public\.books\b/i);
    expect(body).not.toMatch(/\b(grant|revoke)\b/i);
  });
});

describe("the admin form", () => {
  const actions = stripComments(read("app/(admin)/admin/(protected)/books/actions.ts"));
  const update = actions.slice(actions.indexOf("export async function updateBook"));

  it("refuses a members-only audience while the switch is off, before anything is written", () => {
    const gate = update.indexOf("institutionalAccessEnabled()");
    expect(gate).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(update.indexOf("runUpdate("));
    expect(update).toMatch(/audienceRaw !== "public" && !institutionalAccessEnabled\(\)/);
  });

  it("audits an audience change on its own row", () => {
    expect(update).toContain('"book.audience_changed"');
  });

  it("refuses rather than silently drops a restriction on a database without 0187", () => {
    expect(update).toMatch(/if \(audienceScope !== "public"\) \{\s*throw new Error/);
  });
});

// ── Phase 6: a saved copy follows the book's CURRENT rules ──────────────────
//
// A save is checked once; the device then serves the copy cache-first. These
// pin that the keeping is re-checked, by the one rule, and that a check that
// gets no answer removes nothing.

const STATUS_ROUTE = "app/api/books/offline-status/route.ts";
const OFFLINE_LIB = "lib/offline.ts";
const OFFLINE_LIBRARY = "app/[locale]/(public)/offline-books/page.tsx";
const OFFLINE_READER = "components/ui/pwa/OfflineBookReader.tsx";

describe("offline copies (Phase 6)", () => {
  const status = bodyOnly(read(STATUS_ROUTE));
  const eligibility = bodyOnly(read("lib/books/offline-eligibility.ts"));
  const lib = bodyOnly(read(OFFLINE_LIB));

  it("the keep rule is canSaveOffline from resolveBookAccess, and nothing else", () => {
    expect(eligibility).toContain("resolveBookAccess(");
    expect(eligibility).toMatch(/access\.canSaveOffline/);
    expect(eligibility).not.toMatch(/resolveBookDownloadAccess|bookDownloadAllowed/);
  });

  it("the status route is viewer-neutral, fresh, and asks for every policy column", () => {
    expect(status).toContain("offlineVerdicts(");
    expect(status).not.toMatch(/\bcreateClient\s*\(|getMembershipViewer|getUser/);
    expect(status).not.toMatch(/unstable_cache|"use cache"|revalidate:/);
    expect(status).toMatch(/"id, file_access, allow_download, audience_scope, book_files/);
    expect(status).toMatch(/\.eq\("is_published", true\)/);
  });

  it("the status route falls back only on a MISSING column, and a failed read carries no verdicts", () => {
    expect(status).toMatch(/if \(!isMissingColumn\(error\)\) break;/);
    // The 503 is returned BEFORE the verdicts are computed.
    const fail = status.indexOf("status: 503");
    const verdicts = status.indexOf("offlineVerdicts(");
    expect(fail).toBeGreaterThan(-1);
    expect(fail).toBeLessThan(verdicts);
  });

  it("the device removes a copy only on an explicit keep:false", () => {
    expect(lib).toMatch(/if \(!verdict \|\| verdict\.keep\) continue;\s*await removeOfflineBook\(book\.id\);/);
    expect(lib).toMatch(/if \(!verdicts\) return \{ status: "unavailable", removed \};/);
    expect(lib).toContain("readOfflineVerdicts(");
  });

  it.each([OFFLINE_LIBRARY, OFFLINE_READER])("%s re-checks its copies", (file) => {
    expect(bodyOnly(read(file))).toContain("revalidateOfflineBooks(");
  });

  it("the file route refuses ?offline=1 for any book that may not be kept, not only members-only", () => {
    expect(bodyOnly(read(FILE_ROUTE))).toMatch(/searchParams\.get\("offline"\) === "1" && !policy\.canSaveOffline/);
  });
});
