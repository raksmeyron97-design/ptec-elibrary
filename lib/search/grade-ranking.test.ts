// The /search scorer's half of the grade mapping (lib/search/grade.ts): a
// grade named in either script credits a title naming it, and a title naming
// only a DIFFERENT grade scores zero — which `rankCandidates` drops.

import { describe, expect, it } from "vitest";
import { prepareQuery, refutesQueryGrade, searchScore, type Candidate } from "./ranking";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const book = (title: string, extra: Partial<Candidate> = {}): Candidate =>
  ({
    id: title,
    ref: title,
    type: "book",
    title,
    author: "",
    coverUrl: null,
    url: `/books/${title}`,
    searchableText: title,
    titleText: title,
    authorText: "",
    subjectText: "",
    keywordText: "",
    bodyText: "",
    dateValue: 0,
    popularityValue: 0,
    ...extra,
  }) as Candidate;

const score = (row: Candidate, q: string) => searchScore(row, prepareQuery(q), new Set()).score ?? 0;

describe("a grade is one fact in both scripts", () => {
  it("an English query reaches a Khmer textbook of that grade", () => {
    // Before: the two share no characters, the row scored 0 and was dropped.
    expect(score(book("គណិតវិទ្យា ថ្នាក់ទី៥"), "grade 5")).toBeGreaterThan(0);
    expect(score(book("គណិតវិទ្យា ថ្នាក់ទី៥"), "books for teaching in grade 5")).toBeGreaterThan(0);
  });

  it("a Khmer query reaches an English title of that grade", () => {
    expect(score(book("Grade 7 Science Teacher Guide"), "ថ្នាក់ទី៧")).toBeGreaterThan(0);
  });

  it("asking for grade 1 does not return grade 10, 11 or 12", () => {
    // Before: Khmer matches as a substring, so ថ្នាក់ទី១ scored as a title match here.
    expect(score(book("គណិតវិទ្យា ថ្នាក់ទី១០"), "ថ្នាក់ទី១")).toBe(0);
    expect(score(book("ភាសាខ្មែរ ថ្នាក់ទី១២"), "ថ្នាក់ទី១")).toBe(0);
    expect(score(book("Grade 10 Physics"), "grade 1")).toBe(0);
    expect(score(book("ភាសាខ្មែរ ថ្នាក់ទី១"), "ថ្នាក់ទី១")).toBeGreaterThan(0);
  });

  it("a title naming another grade is dropped even when its other words match", () => {
    expect(score(book("Mathematics Grade 7"), "grade 5 mathematics")).toBe(0);
    expect(score(book("Mathematics Grade 5"), "grade 5 mathematics")).toBeGreaterThan(0);
  });

  it("a title naming no grade is scored as before", () => {
    const row = book("Teaching Mathematics in Primary School");
    const withGrade = searchScore(row, prepareQuery("grade 5 mathematics"), new Set());
    expect(withGrade.score).toBeGreaterThan(0);
    expect(withGrade.matchedFields).toContain("title");
  });

  it("the asked grade ranks above a title naming none", () => {
    expect(score(book("Mathematics Grade 5"), "grade 5 mathematics")).toBeGreaterThan(
      score(book("Mathematics for Teachers"), "grade 5 mathematics"),
    );
  });

  it("never overrules identity", () => {
    const row = book("Teacher Guide", { isbn: "9780000000002" });
    expect(searchScore(row, prepareQuery("9780000000002"), new Set()).identity).toBe(true);
    // An exact title carrying its own grade agrees with itself.
    expect(score(book("Grade 5 English"), "Grade 5 English")).toBeGreaterThan(0);
  });

  it("changes nothing for a query that names no grade", () => {
    const row = book("គណិតវិទ្យា ថ្នាក់ទី១០");
    expect(prepareQuery("គណិតវិទ្យា").grades).toEqual([]);
    expect(score(row, "គណិតវិទ្យា")).toBeGreaterThan(0);
  });
});

describe("a grade conflict is a refutation, not missing evidence", () => {
  it("names exactly the rows that state another grade", () => {
    const q = prepareQuery("ថ្នាក់ទី១");
    expect(refutesQueryGrade("គណិតវិទ្យា ថ្នាក់ទី១០", q)).toBe(true);
    expect(refutesQueryGrade("ភាសាខ្មែរ ថ្នាក់ទី១", q)).toBe(false);
    expect(refutesQueryGrade("Classroom Management", q)).toBe(false);
    expect(refutesQueryGrade("គណិតវិទ្យា ថ្នាក់ទី១០", prepareQuery("គណិតវិទ្យា"))).toBe(false);
  });

  it("is applied to trigram seeds too, which are otherwise kept at zero score", () => {
    // Measured locally: to the trigram index ថ្នាក់ទី១ resembles every
    // ថ្នាក់ទី… title, so grades 5, 10 and 12 arrived as protected seeds and
    // survived the zero-score drop until rankCandidates asked this question.
    const src = readFileSync(join(process.cwd(), "lib/search/native-search.ts"), "utf8");
    const body = src.slice(src.indexOf("function rankCandidates("), src.indexOf("function yearOf("));
    expect(body).toContain("refutesQueryGrade(");
    expect(body).toMatch(/!refuted\.has\(r\.id\)\s*&&\s*\(\(r\.score \?\? 0\) > 0 \|\| protectedIds\.has\(r\.id\)\)/);
  });
});
