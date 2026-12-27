// The Learning Paths pages rest in their final state: anything that moves is
// declared inside `prefers-reduced-motion: no-preference`, so a reader who asked
// for less motion gets the whole page at once, and nothing loops.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.resolve(__dirname, "../../app/[locale]/(public)/paths/_components/paths.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The body of the block opening at `head`, braces matched. */
function block(source: string, head: string): string {
  const start = source.indexOf("{", source.indexOf(head));
  let depth = 0;
  for (let i = start; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}" && --depth === 0) return source.slice(start + 1, i);
  }
  return "";
}

const moving = block(css, "@media (prefers-reduced-motion: no-preference)");
const resting = block(css, "@layer components").replace(moving, "");

describe("paths.css", () => {
  it("moves nothing outside the motion query", () => {
    expect(moving).toContain("animation:");
    expect(resting).not.toMatch(/animation|transform|opacity|grid-template-rows \d/);
    // Colour is the only thing that changes for everyone.
    for (const [, property] of resting.matchAll(/transition:\s*([\w-]+)/g)) expect(["color", "background-color"]).toContain(property);
  });

  it("loops nothing", () => {
    expect(css).not.toContain("infinite");
  });

  it("takes a closed module out of the tab order", () => {
    expect(block(resting, ".lp-panel ")).toContain("visibility: hidden");
  });
});
