import { describe, expect, it } from "vitest";
import type { LearningPathSummary } from "@/app/actions/learning-paths";
import { leadCoverKeys } from "./covers";
import { buildGradeTable } from "./grade-table";

const path = (id: string, title: string, subject: string | null) =>
  ({ id, slug: id, title, title_km: null, subject, tags: [] }) as unknown as LearningPathSummary;

const G1R = path("g1r", "Reading: Grade 1", "ភាសាខ្មែរ");
const G1M = path("g1m", "Mathematics: Grade 1", "គណិតវិទ្យា");
const ALLM = path("allm", "Mathematics (Grades 1–3)", "គណិតវិទ្យា");
const PACK = path("pack", "Reading & Mathematics (Grades 1–3)", "គណិតវិទ្យា"); // filed under one subject by mistake
const OTHER = path("other", "Classroom Action Research", null);

const cells = (paths: LearningPathSummary[], featured: string | null) => {
  const { rows, others } = buildGradeTable(paths, featured);
  return { rows: rows.map((r) => [r.grade, r.reading.map((p) => p.id), r.math.map((p) => p.id)]), others: others.map((p) => p.id) };
};

describe("buildGradeTable", () => {
  it("files each path by grade and subject, and drops empty rows", () => {
    expect(cells([ALLM, G1M, G1R], null)).toEqual({ rows: [["g1", ["g1r"], ["g1m"]], ["g1_3", [], ["allm"]]], others: [] });
  });
  it("never loses a path it cannot file", () => {
    expect(cells([G1R, OTHER], null).others).toEqual(["other"]);
  });
  it("does not repeat the featured path beside another one", () => {
    expect(cells([PACK, ALLM], "pack").rows).toEqual([["g1_3", [], ["allm"]]]);
    expect(cells([PACK, ALLM], null).rows).toEqual([["g1_3", [], ["pack", "allm"]]]);
    expect(cells([OTHER], "other").others).toEqual([]);
  });
  it("keeps the featured path where its cell would otherwise be empty", () => {
    expect(cells([G1R, G1M], "g1r").rows).toEqual([["g1", ["g1r"], ["g1m"]]]);
  });
});

describe("leadCoverKeys", () => {
  it("spreads three covers over a long curriculum", () => {
    expect(leadCoverKeys([["a", "b"], ["c"], ["d"], ["e"], ["f"]])).toEqual(["a", "d", "f"]);
  });
  it("skips steps with no library record and repeats", () => {
    expect(leadCoverKeys([[null, "a"], ["a"], [null]])).toEqual(["a"]);
    expect(leadCoverKeys([])).toEqual([]);
  });
});
