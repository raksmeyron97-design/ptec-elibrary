// Where a block applies, and where it must not. Source scans: a route added
// later without the check would be a way round every block.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

/** Metered routes a block deliberately does not cover, and why. */
const NOT_COVERED = [
  // A mistaken block has to be removable.
  /^app\/api\/admin\//,
  /^app\/api\/cron\//,
  // A signed-in reader with a per-account quota.
  /^app\/api\/(ai|ask|chat)\//,
  // A signed-in reader's own data. Refusing these loses a reading position or
  // a device setting and stops no abuse.
  /^app\/api\/reader\/progress\//,
  /^app\/api\/push\//,
];

const metered = [...walk("app/api"), ...walk("app/[locale]/(public)")].filter((f) =>
  /\brateLimit\(/.test(readFileSync(f, "utf8")),
);

describe("a block reaches every metered public route", () => {
  const covered = metered.filter((f) => !NOT_COVERED.some((re) => re.test(f)));

  it("finds the routes at all", () => expect(covered.length).toBeGreaterThan(15));

  it.each(covered)("%s", (file) => {
    const source = readFileSync(file, "utf8");
    expect(source, "pass `client` to rateLimit()").toMatch(/client: \{ headers: req(uest)?\.headers, where: "/);
    // A beacon cannot read an answer, so it keeps its 204.
    if (!file.includes("reader-events")) expect(source).toContain("blockedResponse(");
  });
});

describe("a mistaken block can always be removed", () => {
  it("nothing in the admin panel or the second factor passes a client", () => {
    for (const file of [...walk("app/(admin)"), ...walk("app/api/admin")]) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/client: \{ headers/);
    }
    const signIn = readFileSync("app/actions/sign-in.ts", "utf8");
    expect(signIn.match(/client: \{ headers/g)).toHaveLength(1);
    expect(signIn).toMatch(/surface === "public" \? \{ client: \{ headers/);
  });
});
