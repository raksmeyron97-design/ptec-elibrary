// "Newest" on /books means what the library just ADDED, not what was printed
// most recently. books.published_at is the bibliographic publication date
// (0086) — a bare `date`, usually only a year — so sorting on it buried every
// fresh upload of an older book and ordered same-year ties by random uuid.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const source = readFileSync(join(process.cwd(), "lib/books-data.ts"), "utf8");

function sortColumn(key: string): string | undefined {
  const m = source.match(new RegExp(`\\b${key}:\\s*\\{\\s*column:\\s*"([a-z_]+)"`));
  return m?.[1];
}

describe("/books newest/oldest sort", () => {
  it("orders newest and oldest by upload time (created_at)", () => {
    expect(sortColumn("newest")).toBe("created_at");
    expect(sortColumn("oldest")).toBe("created_at");
  });

  it("never orders them by the bibliographic publication date", () => {
    expect(sortColumn("newest")).not.toBe("published_at");
    expect(sortColumn("oldest")).not.toBe("published_at");
  });

  it("still finds the other sorts (the scan is not vacuous)", () => {
    expect(sortColumn("views")).toBe("view_count");
    expect(sortColumn("downloads")).toBe("download_count");
  });

  it("the listing select carries created_at, so the keyset cursor has a value", () => {
    expect(source).toMatch(/listingSelect[\s\S]*?published_at, created_at,/);
  });
});
