import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * 0180: publication_files is service-role only. Its attachments carry storage
 * addresses, no public surface renders them, and the public article read no
 * longer embeds them (lib/publications/files-boundary.test.ts).
 */

const sql = readFileSync(join(process.cwd(), "supabase/migrations/0180_publication_files_service_only.sql"), "utf8")
  .replace(/--.*$/gm, "")
  .replace(/\s+/g, " ")
  .toLowerCase();

describe("0180 publication_files", () => {
  it("revokes every privilege from public, anon and authenticated", () => {
    expect(sql).toContain("revoke all on table public.publication_files from public, anon, authenticated;");
  });

  // Unlike book_files (0177) there is no public reader to keep, so no column
  // comes back — a grant here would reopen the storage address.
  it("grants nothing back", () => {
    expect(sql).not.toMatch(/\bgrant\b/);
  });

  it("is bounded by a short lock timeout", () => {
    expect(sql).toContain("set local lock_timeout = '2s';");
  });
});
