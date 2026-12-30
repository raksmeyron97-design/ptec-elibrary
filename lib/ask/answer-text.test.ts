import { describe, expect, it } from "vitest";
import type { Source } from "@/lib/ai/response";
import { answerBlocks, citedPages, plainAnswer } from "./answer-text";

const source = (title: string, page: number) => ({ title, page, url: `/books/x?page=${page}` }) as unknown as Source;
const SOURCES = [source("Research Methods", 4), source("Foundations of Education", 12)];

describe("answerBlocks", () => {
  it("turns a checked citation into a chip carrying the sentence it supports", () => {
    expect(answerBlocks("Validity is accuracy (Research Methods, p. 4).", SOURCES)).toEqual([
      {
        kind: "paragraph",
        pieces: [
          { kind: "text", text: "Validity is accuracy" },
          { kind: "cite", source: 0, page: 4, claim: "Validity is accuracy" },
          { kind: "text", text: "." },
        ],
      },
    ]);
  });

  it("leaves a citation it cannot open as text", () => {
    const text = "Something (Another Book, p. 99).";
    expect(citedPages(answerBlocks(text, SOURCES))).toEqual([]);
    expect(JSON.stringify(answerBlocks(text, SOURCES))).toContain("Another Book, p. 99");
  });

  it("lists each cited page once, in order", () => {
    const text = "- A (Foundations of Education, p. 12)\n- B (Research Methods, p. 4)\n- C (Foundations of Education, p. 12)";
    const blocks = answerBlocks(text, SOURCES);
    expect(blocks).toHaveLength(1);
    expect(citedPages(blocks).map((c) => [c.source, c.page])).toEqual([[1, 12], [0, 4]]);
  });

  it("keeps ordered and unordered points apart, and reads Khmer numbering", () => {
    expect(answerBlocks("១. មួយ\n២. ពីរ\n- three").map((b) => b.kind === "points" && [b.ordered, b.items.length])).toEqual([[true, 2], [false, 1]]);
  });

  it("links only into this site", () => {
    const text = JSON.stringify(answerBlocks("See [rules](/about/rules) or [this](https://evil.test) and either/or."));
    expect(text).toContain('"href":"/about/rules"');
    expect(text).not.toContain('"href":"https');
    expect(text).not.toContain('"href":"/or"');
  });
});

it("plainAnswer keeps citations and drops markup", () => {
  expect(plainAnswer("## Title\n**Bold** [rules](/about/rules) (Research Methods, p. 4)")).toBe("Title\nBold rules (Research Methods, p. 4)");
});
