import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { skeletonShape } from "./route-skeleton";

const PUBLIC = path.join(__dirname, "..", "..", "app", "[locale]", "(public)");

/** Every public page as [url, has its own loading.tsx]. */
function pages(dir = PUBLIC, url = ""): [string, boolean][] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e): [string, boolean][] => {
    if (e.isFile()) return e.name === "page.tsx" ? [[url || "/", fs.existsSync(path.join(dir, "loading.tsx"))]] : [];
    if (e.name.startsWith("_")) return [];
    const segment = /^\(.*\)$/.test(e.name) ? "" : `/${e.name.replace(/^\[.*\]$/, "x")}`;
    return pages(path.join(dir, e.name), url + segment);
  });
}

describe("skeletonShape", () => {
  it.each([
    ["/", "home"],
    ["/km", "home"],
    ["/books", "shelf"],
    ["/km/books", "shelf"],
    ["/books/inclusive-education", "book"],
    ["/books/inclusive-education/metrics", "text"],
    ["/theses/reading-fluency", "thesis"],
    ["/theses/summary", "list"],
    ["/theses/year/2024", "list"],
    ["/journals/cjte", "list"],
    ["/journals/articles/a-review", "thesis"],
    ["/posts/%E1%9E%80", "text"],
    ["/km/paths", "paths"],
    ["/paths/early-grade-math", "path"],
  ])("%s opens onto %s", (url, shape) => {
    expect(skeletonShape(url)).toBe(shape);
  });

  // A new public route must be given a shape here (or a loading.tsx where the
  // SEO rule allows one), or a tap on it shows nothing until it arrives.
  it("every public page has a shape or its own loading.tsx, never both", () => {
    const all = pages();
    expect(all.length).toBeGreaterThan(20);
    const wrong = all.filter(([url, own]) => own === (skeletonShape(url) !== null)).map(([url]) => url);
    expect(wrong).toEqual([]);
  });

  it("draws nothing for the admin and sign-in pages", () => {
    expect(skeletonShape("/admin/books")).toBeNull();
    expect(skeletonShape("/auth/login")).toBeNull();
  });
});
