import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import {
  PUBLICATION_DETAIL_SELECT,
  PUBLICATION_DETAIL_SELECT_LEGACY,
  PUBLICATION_PUBLIC_DETAIL_SELECT,
  PUBLICATION_PUBLIC_DETAIL_SELECT_LEGACY,
} from "./index";

/**
 * A publication's attachments (`publication_files.file_url`) are storage
 * addresses Zima serves without credentials. No public surface renders them,
 * so the public article read does not ask for them, and only service-role code
 * may (Institutional Book Access, publication_files option A).
 *
 * This is what makes it safe for 0180 to withdraw every anon/authenticated
 * privilege on publication_files: a public read that still embedded it would
 * fail with 42501 and take the article page with it.
 */

describe("publication detail selects", () => {
  it("the public selects do not embed publication_files", () => {
    expect(PUBLICATION_PUBLIC_DETAIL_SELECT).not.toMatch(/publication_files/);
    expect(PUBLICATION_PUBLIC_DETAIL_SELECT_LEGACY).not.toMatch(/publication_files/);
  });

  it("the public selects are the service selects minus the files, nothing else", () => {
    const strip = (s: string) => s.replace(/,\s*publication_files\([^)]*\)/, "").replace(/\s+/g, " ").trim();
    expect(PUBLICATION_PUBLIC_DETAIL_SELECT.replace(/\s+/g, " ").trim()).toBe(strip(PUBLICATION_DETAIL_SELECT));
    expect(PUBLICATION_PUBLIC_DETAIL_SELECT_LEGACY.replace(/\s+/g, " ").trim()).toBe(strip(PUBLICATION_DETAIL_SELECT_LEGACY));
  });

  it("the public article read uses the public selects", () => {
    const src = readFileSync(join(process.cwd(), "app/actions/publications.ts"), "utf8");
    const start = src.indexOf("export async function getPublicationBySlug(");
    const end = src.indexOf("export async function", start + 10);
    const body = src.slice(start, end);
    expect(body).toMatch(/await createClient\(\)/); // the session client — why this matters
    expect(body).toMatch(/detail\(PUBLICATION_PUBLIC_DETAIL_SELECT\)/);
    expect(body).toMatch(/detail\(PUBLICATION_PUBLIC_DETAIL_SELECT_LEGACY\)/);
    expect(body).not.toMatch(/PUBLICATION_DETAIL_SELECT\b/);
    expect(body).not.toMatch(/publication_files/);
  });
});

// ── Every other reader of publication_files is service-role ─────────────────

const ROOTS = ["app", "components", "lib"];
const SKIP = new Set(["node_modules", ".next", ".claude", "__snapshots__"]);
function* sourceFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    if (SKIP.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* sourceFiles(full);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) yield full;
  }
}
const SERVICE_CLIENT = /\b(createServiceClient|requirePermission)\s*\(/;
const TOUCHES_FILES = /publication_files\s*\(|from\(\s*["'`]publication_files["'`]\s*\)/;
const USES_SERVICE_SELECT = /\bPUBLICATION_DETAIL_SELECT(_LEGACY)?\b/;

describe("publication_files readers", () => {
  it("only service-role code embeds or queries publication_files, or uses the service select", () => {
    const offenders: string[] = [];
    for (const root of ROOTS) {
      for (const file of sourceFiles(root)) {
        const rel = file.split(sep).join("/");
        if (rel === "lib/publications/index.ts") continue; // defines the constants
        // Code only: a comment that names the select (the article page has one)
        // is not a read.
        const src = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
        if ((TOUCHES_FILES.test(src) || USES_SERVICE_SELECT.test(src)) && !SERVICE_CLIENT.test(src)) offenders.push(rel);
      }
    }
    expect(offenders).toEqual([]);
  });
});
