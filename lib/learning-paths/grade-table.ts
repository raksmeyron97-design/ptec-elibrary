// The catalogue as a table: one row per grade, one column per subject. Pure.

import type { LearningPathSummary } from "@/app/actions/learning-paths";
import { PATH_GRADE_BANDS, deriveScope, type PathGradeBand } from "./taxonomy";

export interface GradeRow {
  grade: PathGradeBand;
  reading: LearningPathSummary[];
  math: LearningPathSummary[];
}

/**
 * Every path lands somewhere: in the cell its scope names, or in `others` when
 * the scope names no cell (both subjects at once, or a path the taxonomy does
 * not recognise). The featured path is already the page's lead, so it is left
 * out where it would only repeat: beside another path in its cell, and in
 * `others`. It keeps a cell that would be empty without it.
 */
export function buildGradeTable(
  paths: readonly LearningPathSummary[],
  featuredId: string | null,
): { rows: GradeRow[]; others: LearningPathSummary[] } {
  const rows = PATH_GRADE_BANDS.map((grade): GradeRow => ({ grade, reading: [], math: [] }));
  const others: LearningPathSummary[] = [];

  for (const path of paths) {
    const { track, grade } = deriveScope(path);
    const row = rows.find((r) => r.grade === grade);
    if (row && (track === "reading" || track === "math")) row[track].push(path);
    else if (path.id !== featuredId) others.push(path);
  }
  for (const row of rows) {
    for (const track of ["reading", "math"] as const) {
      if (row[track].length > 1) row[track] = row[track].filter((p) => p.id !== featuredId);
    }
  }
  return { rows: rows.filter((r) => r.reading.length + r.math.length > 0), others };
}
