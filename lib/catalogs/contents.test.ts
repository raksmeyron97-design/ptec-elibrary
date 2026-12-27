import { describe, expect, it } from "vitest";
import { parseBookContents, restoreSentenceSpaces } from "./contents";

// Shortened from two production records (2026-12-27): the zero-width spaces,
// the run-on list and the typo are the catalogue's own.
const KHMER = [
  "សេចក្តី\u200bផ្តើម : តើ\u200bសៀវភៅ\u200bនេះ\u200bអាច\u200bជួយ\u200bអ្វី?",
  "ជំពូក\u200bទី ១ : ឃ្លាំង\u200bមហា\u200bសម្បត្តិ",
  "ជំពូកទី ២ : តើ\u200bចិត្ត\u200bធ្វើការ\u200bដូចម្តេច?",
  "ជំពូកទី ៣ : ប្រព័ន្ធ",
].join("\n");
const RUN_ON =
  "This is a text for an introductory course.It includes tutorials for GIMP and Blender.Contents:1. Introduction1.1 Computer Graphics1.2 Graphics Hardware" +
  "2. Graphic Image Representation2.1 Vector representation2.2 Representation Modes for 3D Graphics3. Colors3.1 How we perceive colors3.1.1 Light waves3.1.2 Light sensors in our eyes3.2 The 2019 Model" +
  "Appendix 1. Microsoft Paint ProjectAppendix 4-1. Using Blender to create 3D Models";

describe("parseBookContents", () => {
  it("reads Khmer chapter lines, with the introduction before them", () => {
    const c = parseBookContents(KHMER)!;
    expect(c.chapters).toHaveLength(3);
    expect(c.chapters[2].title).toBe("ប្រព័ន្ធ");
    expect(c.intro?.title).toContain("សៀវភៅ");
    expect(c.summary).toBe("");
  });

  it("reads a contents list pasted with no line breaks", () => {
    const c = parseBookContents(RUN_ON)!;
    expect(c.chapters.map((x) => x.title)).toEqual(["Introduction", "Graphic Image Representation", "Colors"]);
    expect(c.chapters[1].sections.map((s) => s.title)).toEqual(["Vector representation", "Representation Modes for 3D Graphics"]);
    expect(c.chapters[2].sections).toEqual([
      { number: "3.1", title: "How we perceive colors", children: ["Light waves", "Light sensors in our eyes"] },
      { number: "3.2", title: "The 2019 Model", children: [] },
    ]);
    expect(c.appendices).toEqual([
      { label: "1", title: "Microsoft Paint Project" },
      { label: "4-1", title: "Using Blender to create 3D Models" },
    ]);
    expect(c.summary).toBe("This is a text for an introductory course. It includes tutorials for GIMP and Blender.");
  });

  it("keeps the prose around chapter lines", () => {
    const c = parseBookContents("A guide for teachers.\nChapter 1: One\nChapter 2: Two\nChapter 3: Three\nWith an index.")!;
    expect(c.chapters).toHaveLength(3);
    expect(c.summary).toBe("A guide for teachers.\nWith an index.");
  });

  it.each([
    ["nothing", null],
    ["prose", "In chapter 1 the author explains reading. It has 3 parts."],
    ["a missing chapter", "Chapter 1: One\nChapter 2: Two\nChapter 4: Four"],
    ["two chapters", "Chapter 1: One\nChapter 2: Two"],
    ["a numbered list that is not called contents", "Goals: 1. Read 2. Write 3. Count"],
    ["a title that swallowed prose", `Contents: 1. One 2. Two 3. ${"word ".repeat(60)}`],
  ])("answers null for %s", (_, text) => {
    expect(parseBookContents(text)).toBeNull();
  });
});

it("restores a lost sentence space without breaking names", () => {
  expect(restoreSentenceSpaces("the course.This text")).toBe("the course. This text");
  expect(restoreSentenceSpaces("J.K. Rowling, Node.js, U.S.A.")).toBe("J.K. Rowling, Node.js, U.S.A.");
});
