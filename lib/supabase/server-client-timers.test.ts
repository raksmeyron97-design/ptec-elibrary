/**
 * A database client created on the server must switch BOTH auth options off.
 *
 * `persistSession: false` alone leaves `autoRefreshToken` at its default, and
 * outside a browser that starts an interval that never stops. The interval
 * keeps the client, and the request it was created in, in memory for the life
 * of the process — so a client made per request is a leak.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";

const ROOT = process.cwd();

function sources(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sources(path);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [path] : [];
  });
}

/** The text of each call to `name(`, from its opening to its closing bracket. */
function calls(source: string, name: string): string[] {
  const out: string[] = [];
  for (const m of source.matchAll(new RegExp(`(?<![\\w.])${name}\\(`, "g"))) {
    let depth = 0;
    let end = m.index + m[0].length - 1;
    for (; end < source.length; end++) {
      if (source[end] === "(") depth++;
      else if (source[end] === ")" && --depth === 0) break;
    }
    out.push(source.slice(m.index, end + 1));
  }
  return out;
}

/** What a file calls supabase-js's `createClient`, or null if it imports none. */
function importedName(source: string): string | null {
  for (const [, type, names] of source.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s+from\s+["']@supabase\/supabase-js["']/g)) {
    if (type) continue;
    const m = names.match(/(?:^|,)\s*createClient(?:\s+as\s+(\w+))?\s*(?=,|$)/);
    if (m) return m[1] ?? "createClient";
  }
  return null;
}

const sites = ["lib", "app"]
  .flatMap(sources)
  .concat("middleware.ts", "instrumentation.ts")
  .flatMap((file) => {
    const source = readFileSync(join(ROOT, file), "utf8");
    const name = importedName(source);
    return name ? calls(source, name).map((call) => ({ file, call })) : [];
  });

describe("server-side Supabase clients", () => {
  it("are found by the scan", () => {
    const files = sites.map((s) => s.file);
    expect(files).toContain("lib/rate-limit.ts");
    expect(files).toContain("lib/supabase/server.ts");
    expect(sites.length).toBeGreaterThanOrEqual(10);
  });

  it.each(sites)("$file starts no session timer", ({ call }) => {
    expect(call).toMatch(/persistSession:\s*false/);
    expect(call).toMatch(/autoRefreshToken:\s*false/);
  });
});

describe("why both options are needed", () => {
  afterEach(() => vi.restoreAllMocks());

  const intervals = async (auth: { persistSession: false; autoRefreshToken?: false }) => {
    const spy = vi.spyOn(globalThis, "setInterval").mockReturnValue(0 as unknown as ReturnType<typeof setInterval>);
    const client = createClient("http://127.0.0.1:1", "key", { auth });
    await client.auth.initialize();
    return spy.mock.calls.length;
  };

  it("persistSession alone leaves a timer running; both options leave none", async () => {
    // The first half is the library's default. If an upgrade changes it, this
    // tells us, and the rule above may no longer be needed.
    vi.stubGlobal("window", undefined);
    vi.stubGlobal("document", undefined);
    expect(await intervals({ persistSession: false })).toBeGreaterThan(0);
    vi.restoreAllMocks();
    expect(await intervals({ persistSession: false, autoRefreshToken: false })).toBe(0);
    vi.unstubAllGlobals();
  });
});
