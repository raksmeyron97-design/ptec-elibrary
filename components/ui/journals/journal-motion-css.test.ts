// MOTION MAY ONLY START FROM A PLACE THE READER CAN ALSO LEAVE.
//
// The resting state of the journal pages is the final state. A start state
// (transparent, moved, an undrawn stroke) exists only inside
// `prefers-reduced-motion: no-preference`, so a reader who asked for less
// motion, or whose browser runs no script, has the whole page at once. These
// rules are read from the source, like reveal-css.test.ts: the public file and
// the `adm-` rules of the admin stylesheet.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

type Rule = { selector: string; body: string; ancestors: string[] };

function rules(source: string): Rule[] {
  const out: Rule[] = [];
  const stack: string[] = [];
  let head = "";
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === "{") {
      const close = source.indexOf("}", i);
      const nested = source.indexOf("{", i + 1);
      if (nested === -1 || close < nested) out.push({ selector: head.trim(), body: source.slice(i + 1, close), ancestors: [...stack] });
      stack.push(head.trim());
      head = "";
    } else if (ch === "}") {
      stack.pop();
      head = "";
    } else if (ch === ";" && stack.length === 0) head = "";
    else head += ch;
  }
  return out;
}

const decls = (body: string) =>
  body
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()] as const);

const motionQuery = (r: Rule) => r.ancestors.some((a) => /^@media\s*\(\s*prefers-reduced-motion:\s*no-preference\s*\)$/.test(a));
const inKeyframes = (r: Rule) => r.ancestors.some((a) => a.startsWith("@keyframes"));

const publicAll = rules(read("components/ui/journals/journal-motion.css"));
const adminAll = rules(read("app/admin.css")).filter(
  (r) => /\.adm-(?!panel)/.test(r.selector) || r.ancestors.some((a) => /^@keyframes adm-/.test(a)),
);

describe.each([
  ["public journal pages", publicAll, "jr-"],
  ["journal and article forms", adminAll, "adm-"],
])("motion CSS: %s", (_name, all, prefix) => {
  const plain = all.filter((r) => !inKeyframes(r));
  const frames = all.filter(inKeyframes);

  it("has rules and keyframes at all (or the checks below would pass on nothing)", () => {
    expect(plain.length).toBeGreaterThan(4);
    expect(frames.length).toBeGreaterThan(2);
  });

  it("layers every rule, so utilities on the same element still win", () => {
    for (const r of plain) expect(r.ancestors[0], r.selector).toBe("@layer components");
  });

  it("starts, animates and moves only for readers who have not asked for less", () => {
    for (const r of plain.filter((r) => !motionQuery(r))) {
      for (const [prop, value] of decls(r.body)) {
        expect(["animation", "transition", "transform", "stroke-dasharray", "stroke-dashoffset"], `${r.selector} { ${prop} }`).not.toContain(prop);
        expect(prop === "opacity" && value === "0", `${r.selector} hides outside the motion query`).toBe(false);
      }
    }
  });

  it("animates transform, opacity, colour and a tick's stroke, never layout", () => {
    const allowed = ["opacity", "transform", "background-color", "stroke-dashoffset"];
    for (const f of frames) for (const [prop] of decls(f.body)) expect(allowed, `${f.ancestors.at(-1)} ${prop}`).toContain(prop);
    // `display` and `overlay` do not move anything: they keep a closed view on screen for its way back.
    const moving = ["opacity", "background-size", "display", "overlay"];
    for (const r of plain) {
      for (const [prop, value] of decls(r.body)) {
        if (prop !== "transition") continue;
        const names = value.replace(/\([^)]*\)/g, "").split(",").map((v) => v.trim().split(/\s+/)[0]);
        for (const n of names) expect(moving, `${r.selector} transition ${n}`).toContain(n);
      }
    }
  });

  it("names its keyframes with its own prefix, and nothing loops", () => {
    for (const f of frames) expect(f.ancestors.at(-1)).toMatch(new RegExp(`^@keyframes ${prefix}`));
    for (const r of plain) expect(r.body).not.toMatch(/infinite/);
  });
});

describe("the /journals heading", () => {
  it("only moves: the page's largest text is never transparent", () => {
    const h1 = publicAll.find((r) => r.selector === ".jr-hero h1");
    expect(h1?.body).toMatch(/animation:\s*jr-move\b/);
    const move = publicAll.filter((r) => r.ancestors.includes("@keyframes jr-move"));
    expect(move.flatMap((r) => decls(r.body).map(([p]) => p))).toEqual(["transform"]);
  });
});

describe("where the motion file is loaded", () => {
  it("comes with the site's stylesheet, never as one more request before a journal page's first paint", () => {
    expect(read("app/globals.css")).toMatch(/@import "\.\.\/components\/ui\/journals\/journal-motion\.css";/);
    const files = ["components/ui/journals/JournalsHero.tsx", "components/ui/listing/ListingHero.tsx", "components/ui/journals/JournalLayout.tsx", "app/[locale]/(public)/journals/articles/[slug]/page.tsx"];
    for (const file of files) expect(readFileSync(path.join(ROOT, file), "utf8"), file).not.toContain('journal-motion.css";');
  });
});
