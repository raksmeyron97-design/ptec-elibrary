import { describe, it, expect } from "vitest";
import { parseCatalogSubject, subjectPill, subjectTag } from "./subject-label";

// The thirteen labels production carries (library.ptec.edu.kh/catalogs, 2026-12-20).
const PRODUCTION = [
  "000 ចំណេះដឹងទូទៅ និងព័ត៌មានវិទ្យា",
  "100 ទស្សនវិជ្ជា និងចិត្តវិទ្យា",
  "200 សាសនា",
  "300 វិទ្យាសាស្ត្រសង្គម",
  "370 អប់រំ និងគរុកោសល្យ",
  "400 ភាសាសាស្ត្រ",
  "500 វិទ្យាសាស្ត្រធម្មជាតិ និងគណិតវិទ្យា",
  "600 បច្ចេកវិទ្យា និងវិទ្យាសាស្ត្រអនុវត្ត",
  "700 សិល្បៈ និងកម្សាន្ត",
  "800 អក្សរសិល្ប៍",
  "900 ប្រវត្តិសាស្ត្រ និងភូមិសាស្ត្រ",
  "ប្រលោមលោក",
  "សៀវភៅសិក្សាគោល",
];

describe("parseCatalogSubject", () => {
  it("splits every production class label into its number and name", () => {
    const parsed = PRODUCTION.map(parseCatalogSubject);
    expect(parsed.map((p) => p.code)).toEqual([
      "000", "100", "200", "300", "370", "400", "500", "600", "700", "800", "900", null, null,
    ]);
    expect(parsed[4]).toEqual({ code: "370", name: "អប់រំ និងគរុកោសល្យ", short: "អប់រំ" });
  });

  it("shortens at the first 'and' only, and leaves a name without one whole", () => {
    expect(parseCatalogSubject("100 ទស្សនវិជ្ជា និងចិត្តវិទ្យា").short).toBe("ទស្សនវិជ្ជា");
    expect(parseCatalogSubject("300 វិទ្យាសាស្ត្រសង្គម").short).toBe("វិទ្យាសាស្ត្រសង្គម");
    expect(parseCatalogSubject("ប្រលោមលោក").short).toBe("ប្រលោមលោក");
  });

  it("treats a label that is not a class as a name, never inventing a number", () => {
    expect(parseCatalogSubject("Education")).toEqual({ code: null, name: "Education", short: "Education" });
    // A call number is not a class label: the digits run on.
    expect(parseCatalogSubject("372.7 ZVO").code).toBeNull();
    expect(parseCatalogSubject("3700 things").code).toBeNull();
  });

  it("folds Khmer digits", () => {
    expect(parseCatalogSubject("៣៧០ អប់រំ").code).toBe("370");
  });
});

describe("the drawn forms", () => {
  it("tag and pill", () => {
    const edu = parseCatalogSubject("370 អប់រំ និងគរុកោសល្យ");
    expect(subjectTag(edu)).toBe("370 · អប់រំ");
    expect(subjectPill(edu)).toBe("370 អប់រំ");
    const fiction = parseCatalogSubject("ប្រលោមលោក");
    expect(subjectTag(fiction)).toBe("ប្រលោមលោក");
    expect(subjectPill(fiction)).toBe("ប្រលោមលោក");
  });
});
