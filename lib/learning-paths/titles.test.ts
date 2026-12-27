import { describe, expect, it } from "vitest";
import { cellTitle, parseModuleTitle, splitPathTitle, stepNote } from "./titles";

describe("splitPathTitle", () => {
  it("separates the name from what follows the colon, in both scripts", () => {
    expect(splitPathTitle("Early Grade Learning: MoEYS Curriculum")).toEqual({ lead: "Early Grade Learning", sep: ": ", rest: "MoEYS Curriculum" });
    expect(splitPathTitle("កញ្ចប់សិក្សា៖ អំណាន")).toEqual({ lead: "កញ្ចប់សិក្សា", sep: "៖ ", rest: "អំណាន" });
  });
  it("loses no character: the page's H1 must still equal the title", () => {
    for (const title of ["A: B: C", "No colon", "Ends with:", ": starts"]) {
      const { lead, sep, rest } = splitPathTitle(title);
      expect(lead + sep + (rest ?? "")).toBe(title);
    }
  });
});

describe("cellTitle", () => {
  it.each([
    ["Early Grade Reading: Grade 1 Literacy & Phonics Curriculum", "Literacy & Phonics Curriculum"],
    ["Early Grade Mathematics: Complete Primary Curriculum (Grades 1–3)", "Complete Primary Curriculum"],
    ["កញ្ចប់អំណានថ្នាក់ដំបូង ភាសាខ្មែរ (ថ្នាក់ទី១ ទី២ និងទី៣)", "កញ្ចប់អំណានថ្នាក់ដំបូង ភាសាខ្មែរ"],
    ["Classroom Action Research", "Classroom Action Research"],
    ["Topic: Grade 1", "Grade 1"],
  ])("%s → %s", (title, short) => expect(cellTitle(title)).toBe(short));
});

describe("parseModuleTitle", () => {
  it("takes the ordinal and the grade off an English title", () => {
    expect(parseModuleTitle("Part 2: Grade 1 Early Mathematics & Manipulatives")).toEqual({
      grade: "g1",
      text: "Early Mathematics & Manipulatives",
      gradeRemoved: true,
    });
  });
  it("keeps a Khmer title's own grade, which sits inside the sentence", () => {
    expect(parseModuleTitle("ផ្នែកទី ១៖ កញ្ចប់អំណាន ថ្នាក់ទី១ (បំណិន)")).toEqual({
      grade: "g1",
      text: "កញ្ចប់អំណាន ថ្នាក់ទី១ (បំណិន)",
      gradeRemoved: false,
    });
  });
  it("leaves a title it does not recognise alone", () => {
    expect(parseModuleTitle("Partnerships at school")).toEqual({ grade: null, text: "Partnerships at school", gradeRemoved: false });
    expect(parseModuleTitle("Grade 1").text).toBe("Grade 1");
  });
});

describe("stepNote", () => {
  it("drops the repeated title and its brackets", () => {
    expect(stepNote("សៀវភៅ ក (ឆមាសទី១ - ២៣៦ ទំព័រ)", "សៀវភៅ ក")).toBe("ឆមាសទី១ - ២៣៦ ទំព័រ");
    expect(stepNote("សៀវភៅ ក", "សៀវភៅ ក")).toBeNull();
  });
  it("keeps any other note whole", () => {
    expect(stepNote("Teacher Guide G1 Part 1", "សៀវភៅ ក")).toBe("Teacher Guide G1 Part 1");
    expect(stepNote("  ", "x")).toBeNull();
  });
});
