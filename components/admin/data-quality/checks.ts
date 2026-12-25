import type { CanonicalBackfillReconciliation } from "@/lib/admin/canonical-backfill";
import type { CatalogueTextReport } from "@/lib/admin/catalogue-text-report";
import type { ContributorTrustReport } from "@/lib/admin/contributor-trust-report";
import type { ResourceStatsReconciliation } from "@/lib/admin/resource-stats";
import type { SeoHealthResult } from "@/lib/seo/health";

/** Files whose text search cannot use, or only wrongly. A scan counts too: a
 *  true fact about the document, but readers still cannot search inside it. */
export function notSearchable(stats: ResourceStatsReconciliation): number | null {
  if (stats.fullTextIndex === null) return null;
  return stats.fullTextIndex.reduce((sum, r) => sum + r.failed + r.neverAttempted + r.unfetchable + r.stale + r.noTextLayer, 0);
}

export const missingEmbeddings = (stats: ResourceStatsReconciliation): number | null =>
  stats.searchIndex === null ? null : stats.searchIndex.reduce((sum, r) => sum + r.missingEmbedding, 0);

/** The "search inside files" check covers all three indexes. */
export const searchIsFine = (stats: ResourceStatsReconciliation): boolean =>
  notSearchable(stats) === 0 &&
  missingEmbeddings(stats) === 0 &&
  stats.semanticIndex !== null &&
  stats.semanticIndex.every((r) => r.damagedText === 0 && r.neverComputed === 0);

export const totalsMatch = (stats: ResourceStatsReconciliation): boolean => stats.actual !== null && stats.drift.length === 0;

/** An unmigrated database has no rows: that is unknown, not healthy. */
export const nothingLost = (backfill: CanonicalBackfillReconciliation): boolean =>
  backfill.rows.length > 0 && backfill.rows.every((row) => row.gap === 0);

/** How many of the seven checks on the Checks tab need somebody. */
export function checksToLookAt(input: {
  stats: ResourceStatsReconciliation;
  backfill: CanonicalBackfillReconciliation;
  seo: SeoHealthResult;
  contributors: ContributorTrustReport;
  text: CatalogueTextReport;
}): number {
  return [
    totalsMatch(input.stats),
    searchIsFine(input.stats),
    input.stats.possibleDuplicates.length === 0,
    nothingLost(input.backfill),
    input.seo.counts.total === 0,
    input.contributors.findings.length === 0,
    input.text.templates.length === 0 && input.text.truncatedTitles.length === 0,
  ].filter((ok) => !ok).length;
}
