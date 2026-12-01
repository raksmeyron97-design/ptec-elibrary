import { describe, expect, it } from "vitest";
import { byGrade, gradeAgreement, gradeSearchTerms, gradesIn, toKhmerDigits } from "./grade";

describe("gradesIn", () => {
  it("reads the English forms readers type", () => {
    expect(gradesIn("How we find books for teaching in grade 5?")).toEqual([5]);
    expect(gradesIn("Grade 7 mathematics")).toEqual([7]);
    expect(gradesIn("grade5 science")).toEqual([5]);
    expect(gradesIn("5th grade reading")).toEqual([5]);
    expect(gradesIn("books for fifth grade")).toEqual([5]);
    expect(gradesIn("grade five")).toEqual([5]);
  });

  it("reads the Khmer forms production titles carry", () => {
    expect(gradesIn("សៀវភៅណែនាំគ្រូបង្រៀន គណិតវិទ្យា ថ្នាក់ទី៥")).toEqual([5]);
    expect(gradesIn("ភាសាខ្មែរ ថ្នាក់ទី ១១")).toEqual([11]);
    expect(gradesIn("វិទ្យាសាស្ត្រ ថ្នាក់ទី12")).toEqual([12]);
    // Mixed digit sets occur in the catalogue.
    expect(gradesIn("ថ្នាក់ទី១0")).toEqual([10]);
  });

  it("expands a range and keeps several grades", () => {
    expect(gradesIn("Grades 4-6")).toEqual([4, 5, 6]);
    expect(gradesIn("grades 1 and 2")).toEqual([1, 2]);
    expect(gradesIn("ថ្នាក់ទី៧ ដល់ ថ្នាក់ទី៩")).toEqual([7, 8, 9]);
  });

  it("reads a two-digit grade as one number, never as its first digit", () => {
    expect(gradesIn("ថ្នាក់ទី១២")).toEqual([12]);
    expect(gradesIn("Grade 10")).toEqual([10]);
  });

  it("ignores numbers that are not school grades", () => {
    expect(gradesIn("upgrade 5 servers")).toEqual([]);
    expect(gradesIn("grade 13")).toEqual([]);
    expect(gradesIn("grade 0")).toEqual([]);
    expect(gradesIn("Research Methods in Education, 8th Edition")).toEqual([]);
    expect(gradesIn("page 5")).toEqual([]);
    expect(gradesIn("")).toEqual([]);
  });
});

describe("gradeSearchTerms", () => {
  it("searches both scripts and both digit sets", () => {
    expect(gradeSearchTerms([5])).toEqual(["ថ្នាក់ទី៥", "ថ្នាក់ទី ៥", "ថ្នាក់ទី5", "grade 5"]);
    expect(toKhmerDigits(12)).toBe("១២");
  });

  it("does not turn a whole-school range into a search", () => {
    expect(gradeSearchTerms([1, 2, 3, 4, 5, 6])).toEqual([]);
    expect(gradeSearchTerms([])).toEqual([]);
  });
});

describe("gradeAgreement", () => {
  it("compares grades as numbers, so grade 1 is not grade 10, 11 or 12", () => {
    expect(gradeAgreement("គណិតវិទ្យា ថ្នាក់ទី១", [1])).toBe("match");
    expect(gradeAgreement("គណិតវិទ្យា ថ្នាក់ទី១០", [1])).toBe("conflict");
    expect(gradeAgreement("Grade 12 Physics", [1])).toBe("conflict");
  });

  it("matches across scripts", () => {
    expect(gradeAgreement("ភាសាខ្មែរ ថ្នាក់ទី៥", gradesIn("grade 5"))).toBe("match");
    expect(gradeAgreement("Grade 5 English", gradesIn("ថ្នាក់ទី៥"))).toBe("match");
  });

  it("treats a title with no grade as neither confirmed nor refuted", () => {
    expect(gradeAgreement("Classroom Management", [5])).toBe("none");
  });

  it("accepts a title whose range includes the grade", () => {
    expect(gradeAgreement("Teaching Reading, Grades 4-6", [5])).toBe("match");
  });
});

describe("byGrade", () => {
  const pool = [
    { title: "Teaching Mathematics" },
    { title: "គណិតវិទ្យា ថ្នាក់ទី១០" },
    { title: "ភាសាខ្មែរ ថ្នាក់ទី១" },
    { title: "Grade 7 Science" },
    { title: "វិទ្យាសាស្ត្រ ថ្នាក់ទី១" },
  ];

  it("puts the asked grade first, keeps no-grade titles, drops other grades", () => {
    expect(byGrade(pool, [1]).map((p) => p.title)).toEqual([
      "ភាសាខ្មែរ ថ្នាក់ទី១",
      "វិទ្យាសាស្ត្រ ថ្នាក់ទី១",
      "Teaching Mathematics",
    ]);
  });

  it("changes nothing when no grade was asked", () => {
    expect(byGrade(pool, [])).toEqual(pool);
  });
});
