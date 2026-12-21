import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { HERO_PHOTO_PRELOADS } from "./hero-photo";
import { shouldPrecache } from "@/lib/sw-policy";

const CSS = readFileSync(
  path.join(process.cwd(), "components/ui/books/listing/listing-motion.css"),
  "utf8",
);

describe("E-Books band photo", () => {
  it("preloads exactly the files the stylesheet can choose, and they exist", () => {
    const inCss = [...new Set(CSS.match(/\/books\/ebooks-hero-shelves-\d+\.avif/g))].sort();
    expect(HERO_PHOTO_PRELOADS.map((p) => p.href).sort()).toEqual(inCss);
    for (const p of HERO_PHOTO_PRELOADS) {
      expect(existsSync(path.join(process.cwd(), "public", p.href)), p.href).toBe(true);
      expect(existsSync(path.join(process.cwd(), "public", p.href.replace(".avif", ".webp")))).toBe(true);
    }
  });

  it("keeps the stylesheet's breakpoints, so a preload is never the wrong width", () => {
    expect(CSS).toContain("@media (min-width: 64rem)");
    expect(CSS).toContain("@media (min-width: 75rem) and (min-resolution: 1.5dppx)");
    expect(HERO_PHOTO_PRELOADS[0].media).toBe("(max-width: 63.99rem)");
    expect(HERO_PHOTO_PRELOADS[2].media).toBe("(min-width: 75rem) and (min-resolution: 1.5dppx)");
  });

  it("is never fixed to the viewport (the design asks for scroll attachment)", () => {
    expect(CSS).not.toMatch(/background-attachment:\s*fixed/);
  });

  it("is not offline content: the service worker never precaches it", () => {
    for (const p of HERO_PHOTO_PRELOADS) expect(shouldPrecache(p.href)).toBe(false);
  });

  it("animates only inside the no-preference block", () => {
    const outside = CSS.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n  \}\n/g, "");
    expect(outside).not.toMatch(/animation:\s*eb-/);
  });
});
