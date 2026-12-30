import { describe, expect, it } from "vitest";
import { applyAskScope, asksForOutline, outlineTopic, provenanceOf, type ProvenanceFacts } from "./ask-scope";
import { classifyIntent } from "./intent";
import { isContentsPage } from "./page-quality";
import { buildContext } from "./context";

const inBook = (q: string) => applyAskScope(classifyIntent(q, { slug: "foundations", slugType: "book" }), q, "record").intent;

describe("applyAskScope", () => {
  it.each([
    "How do teachers manage time?",
    "action research steps",
    "What are the rules of a good discussion?",
    "Where do I start with reflective practice?",
    "What is formative assessment?",
    "របៀបគ្រប់គ្រងថ្នាក់រៀន",
  ])("answers a subject question from the book: %s", (q) => expect(inBook(q)).toBe("pdf_question"));

  it.each([
    ["What time does the library open?", "faq"],
    ["How do I borrow this?", "faq"],
    ["Find books about classroom management", "book_search"],
    ["រកសៀវភៅអំពីគណិតវិទ្យា", "book_search"],
    ["Summarize this book", "resource_summary"],
    ["hello", "general_library_question"],
    ["write my essay", "unsupported"],
  ])("keeps the answer %s already had", (q, intent) => expect(inBook(q)).toBe(intent));

  it("changes nothing without a chosen record", () => {
    const q = "How do teachers manage time?";
    const intent = classifyIntent(q);
    expect(applyAskScope(intent, q, "record")).toBe(intent);
    expect(applyAskScope(classifyIntent(q, { slug: "x" }), q, "library").intent).toBe(classifyIntent(q, { slug: "x" }).intent);
  });
});

describe("outline questions", () => {
  it.each(["Which chapter covers early childhood?", "Show me the table of contents", "How is this book organised?", "ជំពូកណានិយាយអំពីការវាយតម្លៃ?"])(
    "%s",
    (q) => expect(asksForOutline(q)).toBe(true),
  );
  it("is not any mention of a chapter", () => expect(asksForOutline("What does chapter 3 say about motivation?")).toBe(false));

  it.each([
    ["Which chapter covers early childhood?", "early childhood"],
    ["Which chapter is about assessment?", "assessment"],
    ["What chapters discuss reflective practice?", "reflective practice"],
    ["ជំពូកណានិយាយអំពីការវាយតម្លៃ?", "ការវាយតម្លៃ"],
    ["Show me the table of contents", "Show me the"],
  ])("reads the topic of %s", (q, topic) => expect(outlineTopic(q)).toBe(topic));

  it("tells a contents page from prose and from a list of figures", () => {
    const entries = Array.from({ length: 12 }, (_, i) => `Chapter ${i + 1} Teaching topic number ${i + 1} ........ ${i * 14 + 3}`).join(" ");
    expect(isContentsPage(`Contents ${entries}`)).toBe(true);
    expect(isContentsPage(entries)).toBe(true);
    expect(isContentsPage(`List of figures ${entries.replaceAll("Chapter", "Figure")}`)).toBe(false);
    expect(isContentsPage("The contents of a lesson matter. Teachers plan them carefully. ".repeat(6))).toBe(false);
  });
});

describe("provenanceOf", () => {
  const base: ProvenanceFacts = {
    intent: "pdf_question", sources: [], results: [], passageCount: 0,
    declared: false, pagesMissing: false, hasCitation: false, hasFacts: false,
  };
  const source = { title: "T", author: "A", page: 3, url: "/books/t?page=3" };
  const card = { slug: "t", title: "T", author: "A", coverUrl: null, url: "/books/t", type: "book" as const };

  it("is read from the facts", () => {
    expect(provenanceOf({ ...base, sources: [source], passageCount: 3 })).toBe("pages");
    expect(provenanceOf(base)).toBe("not_found");
    expect(provenanceOf({ ...base, passageCount: 3 })).toBe("uncited");
    expect(provenanceOf({ ...base, passageCount: 3, declared: true })).toBe("not_found");
    expect(provenanceOf({ ...base, intent: "general_knowledge" })).toBe("general");
    expect(provenanceOf({ ...base, intent: "faq", hasFacts: true })).toBe("library_info");
    expect(provenanceOf({ ...base, intent: "resource_summary", results: [card] })).toBe("record");
    expect(provenanceOf({ ...base, intent: "book_search", results: [card] })).toBe("catalogue");
    expect(provenanceOf({ ...base, intent: "book_search" })).toBe("not_found");
    expect(provenanceOf({ ...base, intent: "unsupported" })).toBeUndefined();
  });
});

describe("buildContext with fillBudget", () => {
  const passages = (text: string) => [1, 2, 3, 4].map((page) => ({ title: "ការបង្រៀន និងការរៀន".repeat(3), author: "សុខ ដារ៉ា", page, text }));
  it.each(["word ".repeat(600), "ការវាយតម្លៃ ".repeat(200)])("gives every passage a fair share and stays inside the budget", (text) => {
    const capped = buildContext({ query: "q", passages: passages(text), budget: 1_200 });
    const filled = buildContext({ query: "q", passages: passages(text), budget: 1_200, fillBudget: true });
    expect(filled.passagesUsed).toBe(4);
    expect(filled.tokens).toBeLessThanOrEqual(1_200);
    expect(filled.tokens).toBeGreaterThan(capped.tokens * 1.25);
  });
});
