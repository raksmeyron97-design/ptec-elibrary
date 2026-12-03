import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";

/**
 * Anonymous visitors see the team only through `team_members_public` (0178).
 *
 * 0144 opened the BASE table to anon with a row policy, and with 0117's table
 * grant that exposed every column of a published member — including `phone`
 * where `show_phone_publicly = false`, and `user_id` — directly and through
 * the admin view `team_members_with_email`. 0178 closed both and pinned the
 * public view to owner semantics, which is what lets it answer without any
 * anon access to the base table.
 *
 * These pin that shape against the next migration that might undo it, and
 * against an app reader that would need it.
 */

const MIGRATIONS = join(process.cwd(), "supabase/migrations");
const strip = (sql: string) => sql.replace(/--.*$/gm, "").replace(/\s+/g, " ").toLowerCase();

const migrationFiles = readdirSync(MIGRATIONS)
  .filter((f) => /^\d{4}_.*\.sql$/.test(f))
  .sort();

describe("migration 0178", () => {
  const sql = strip(readFileSync(join(MIGRATIONS, "0178_team_members_close_anon.sql"), "utf8"));

  it("refuses to run unless the public view's owner bypasses RLS on what it reads", () => {
    expect(sql).toContain("rolsuper or rolbypassrls");
    expect(sql).toMatch(/raise exception/);
    for (const t of ["team_members", "team_sections", "profiles"]) {
      expect(sql).toContain(`'public.${t}'::regclass`);
    }
  });

  it("pins team_members_public to owner semantics", () => {
    expect(sql).toContain("alter view public.team_members_public set (security_invoker = false);");
  });

  it("drops the base-table anon policy and revokes anon on team_members", () => {
    expect(sql).toContain("drop policy if exists team_members_anon_published_read on public.team_members;");
    expect(sql).toContain("revoke all on table public.team_members from public, anon;");
  });

  it("closes the admin view to anon and authenticated", () => {
    expect(sql).toContain("revoke all on table public.team_members_with_email from public, anon, authenticated;");
  });

  it("does not touch the public view's grant", () => {
    expect(sql).not.toMatch(/revoke [^;]* on (table )?public\.team_members_public/);
  });
});

describe("no later migration reopens it", () => {
  const later = migrationFiles.filter((f) => f > "0178");

  it.each(later.length ? later : ["(none yet)"])("%s", (file) => {
    if (file === "(none yet)") return;
    const sql = strip(readFileSync(join(MIGRATIONS, file), "utf8"));
    // An anon (or public) row policy on the base table is what exposed it.
    expect(sql).not.toMatch(/create policy [^;]* on public\.team_members (for [a-z]+ )?to (anon|public)\b/);
    // A grant to anon on the base table or the admin view.
    expect(sql).not.toMatch(/grant [^;]* on (table )?public\.(team_members|team_members_with_email) to [^;]*\banon\b/);
    // Flipping the public view to invoker would need anon base-table access again.
    expect(sql).not.toMatch(/team_members_public[^;]*security_invoker\s*=\s*(true|on)/);
  });
});

// ── No app code needs anon/session access to the base table or admin view ──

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
const READS_PRIVATE = /from\(\s*["'`](team_members|team_members_with_email)["'`]\s*\)/;

describe("team_members readers", () => {
  it("every reader of the base table or the admin view uses the service role", () => {
    const offenders: string[] = [];
    for (const root of ROOTS) {
      for (const file of sourceFiles(root)) {
        const src = readFileSync(file, "utf8");
        if (READS_PRIVATE.test(src) && !SERVICE_CLIENT.test(src)) offenders.push(file.split(sep).join("/"));
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the slug gate reads the masked public view, not the base table", () => {
    const src = readFileSync(join(process.cwd(), "lib/resource-slug-gate.ts"), "utf8");
    expect(src).toMatch(/"about\/team":\s*\{\s*table:\s*"team_members_public"/);
  });
});
