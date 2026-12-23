import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// PostgREST runs a transaction again when it fails with 40001 or 40P01, without
// a limit. A function that raises one of them to refuse a request therefore
// never answers it, and keeps the database busy. Use P0001 and a message.

const DIR = join(process.cwd(), "supabase/migrations");
const RETRYABLE = /errcode\s*=\s*'(?:40001|40P01|serialization_failure|deadlock_detected)'/i;
const FUNCTION = /create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?(\w+)"?\s*\(/gi;

/** The last definition of each function in the migration chain. */
function currentFunctions() {
  const last = new Map<string, { file: string; body: string }>();
  for (const file of readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort()) {
    const sql = readFileSync(join(DIR, file), "utf8");
    const starts = [...sql.matchAll(FUNCTION)];
    starts.forEach((m, i) => {
      const text = sql.slice(m.index, starts[i + 1]?.index);
      last.set(m[1].toLowerCase(), { file, body: text.replace(/--.*$/gm, "") });
    });
  }
  return last;
}

describe("database functions refuse without asking PostgREST to retry", () => {
  const functions = currentFunctions();

  it("finds the three functions that refuse a stale page, each with its message", () => {
    expect(functions.get("save_publication_atomic")?.body).toContain("publication_revision_conflict");
    expect(functions.get("set_featured_book_order")?.body).toContain("featured_set_changed");
    expect(functions.get("set_issue_article_order")?.body).toContain("issue_set_changed");
  });

  it("no current function raises a retryable code", () => {
    expect([...functions].filter(([, f]) => RETRYABLE.test(f.body)).map(([name, f]) => `${name} (${f.file})`)).toEqual([]);
  });
});
