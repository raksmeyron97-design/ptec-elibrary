import { describe, expect, it } from "vitest";
import {
  byGrade,
  gradeAgreement,
  gradeTitleClauses,
  gradeTitlePattern,
  gradesIn,
  toKhmerDigits,
} from "./grade";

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
    expect(gradesIn("Grade 5/6")).toEqual([5, 6]);
  });

  it("reads a LIST of grades, as a production title writes one", () => {
    // From the search benchmark's labels: three grades, not the range 7-8.
    expect(gradesIn("អេឡិចត្រូនិចសម្រាប់ថ្នាក់ទី៧-៨-៩ (ស្ទែម)")).toEqual([7, 8, 9]);
    expect(gradeAgreement("អេឡិចត្រូនិចសម្រាប់ថ្នាក់ទី៧-៨-៩ (ស្ទែម)", [9])).toBe("match");
    expect(gradesIn("ថ្នាក់ទី១ និង ២")).toEqual([1, 2]);
    expect(gradesIn("grades 1 and 3")).toEqual([1, 3]);
  });

  it("does not read an edition or a year after a comma as a grade", () => {
    expect(gradesIn("Grade 5, 2nd edition")).toEqual([5]);
    expect(gradesIn("Grade 5, 2019")).toEqual([5]);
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

describe("gradeTitlePattern", () => {
  // The same POSIX-compatible pattern the database runs; JS agrees with
  // Postgres on everything it uses (alternation, an optional space, a negated
  // class and $), so it is exercised here directly.
  const matches = (title: string, grades: number[]) =>
    new RegExp(gradeTitlePattern(grades)!, "iu").test(title);

  it("finds the grade in both scripts and both digit sets", () => {
    expect(toKhmerDigits(12)).toBe("១២");
    for (const title of ["គណិតវិទ្យា ថ្នាក់ទី៥", "ភាសាខ្មែរ ថ្នាក់ទី ៥", "ថ្នាក់ទី5", "Grade 5 English", "grade5"]) {
      expect(matches(title, [5]), title).toBe(true);
    }
  });

  it("does not find grade 10, 11 or 12 when asked for grade 1", () => {
    expect(matches("ភាសាខ្មែរ ថ្នាក់ទី១", [1])).toBe(true);
    for (const title of ["គណិតវិទ្យា ថ្នាក់ទី១០", "ថ្នាក់ទី ១១", "ថ្នាក់ទី12", "Grade 10 Physics"]) {
      expect(matches(title, [1]), title).toBe(false);
    }
  });

  it("finds a two-digit grade without matching its first digit's grade", () => {
    expect(matches("ថ្នាក់ទី១២", [12])).toBe(true);
    expect(matches("ថ្នាក់ទី១២", [1, 2])).toBe(false);
  });

  it("is safe inside a double-quoted PostgREST value", () => {
    const p = gradeTitlePattern([1, 5, 12])!;
    expect(p).not.toMatch(/[",\\]/);
    expect(gradeTitleClauses(["title", "title_km"], [5])).toEqual([
      `title.imatch."${gradeTitlePattern([5])}"`,
      `title_km.imatch."${gradeTitlePattern([5])}"`,
    ]);
  });

  it("does not turn a whole-school range into a search", () => {
    expect(gradeTitlePattern([1, 2, 3, 4, 5, 6])).toBeNull();
    expect(gradeTitlePattern([])).toBeNull();
    expect(gradeTitleClauses(["title"], [])).toEqual([]);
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
