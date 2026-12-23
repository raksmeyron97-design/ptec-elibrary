// What the admin journals list and the "Names to match" tab show, decided from
// rows the page already holds. Pure; unit-tested in admin-list.test.ts.

import type { JournalReadiness, ReadinessCheckId } from "@/lib/journals/readiness";
import type { JournalMappingStatus } from "@/lib/journals/mapping";

/** Up to this many missing facts are all named; more are cut to two and a count. */
const NAME_ALL_UP_TO = 3;
const NAME_WHEN_MORE = 2;

/** The missing facts a list row names, and how many it leaves out. */
export function missingFacts(readiness: Pick<JournalReadiness, "checks">): {
  named: ReadinessCheckId[];
  more: number;
} {
  const missing = readiness.checks.filter((c) => !c.ok).map((c) => c.id);
  if (missing.length <= NAME_ALL_UP_TO) return { named: missing, more: 0 };
  return { named: missing.slice(0, NAME_WHEN_MORE), more: missing.length - NAME_WHEN_MORE };
}

type ReportRow = { journal_name: string | null; slug: string; mapping_status: JournalMappingStatus };

/**
 * The mapping report's problems as two jobs with two different fixes:
 *
 *   names     the journal name matches no journal (or several). One link or
 *             one new journal fixes every article that uses the name.
 *   articles  the journal was found but the volume or issue was not, or the
 *             name on the article no longer agrees with it. Each article has
 *             to be corrected on its own.
 *
 * `mapped` and `no_journal` are not problems and belong to neither.
 */
export function groupMappingProblems<T extends ReportRow>(
  problems: readonly T[],
): { names: { name: string; ambiguous: boolean; articles: T[] }[]; articles: T[] } {
  const byName = new Map<string, T[]>();
  const articles: T[] = [];
  for (const p of problems) {
    if (p.mapping_status === "partial" || p.mapping_status === "invalid") articles.push(p);
    if (p.mapping_status !== "unmapped" && p.mapping_status !== "ambiguous") continue;
    const name = p.journal_name?.trim() ?? "";
    byName.set(name, [...(byName.get(name) ?? []), p]);
  }
  return {
    names: [...byName.entries()]
      .map(([name, rows]) => ({
        name,
        ambiguous: rows.some((r) => r.mapping_status === "ambiguous"),
        articles: rows,
      }))
      .sort((a, b) => b.articles.length - a.articles.length || a.name.localeCompare(b.name)),
    articles,
  };
}
