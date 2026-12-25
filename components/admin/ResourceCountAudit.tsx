"use client";

// "Are the numbers on the public site true?": three checks of the Data Quality
// page that share one reconciliation (public totals, search inside files, the
// same title twice), and one thing they deliberately cannot do:
//
//  * The canonical public figures, recomputed from the database, next to what
//    the public cache is currently serving. A difference is cache staleness,
//    not data loss.
//  * Per-type status breakdown. Every bucket is labelled; "All records" is
//    never presented as a resource count.
//  * Search-index coverage: published rows vs rows carrying a pgvector
//    embedding. There is no separate search-document table in this schema
//    (the embedding is a column on the resource row), so duplicate and
//    orphaned documents cannot exist — a missing embedding is the only drift.
//  * Full-text index coverage: published rows vs rows whose PDF pages were
//    actually extracted (migration 0133). This is a SEPARATE question from
//    the embedding above and is reported separately on purpose — production
//    once scored 3/120 on embeddings while scoring 0/120 here, and only the
//    second number explains why searching for a phrase inside a book returned
//    nothing and no AI answer could cite a page. `failed` and
//    `never attempted` are never merged into a single "not indexed" figure:
//    one is a bug on our side, the other is work not yet run, and the whole
//    defect was that they looked identical.
//
//  * It CANNOT set a counter. "Recalculate and verify" drops the stats cache
//    and recounts from canonical rows; there is no stored total to overwrite.

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { RefreshCw } from "lucide-react";
import { recalculateResourceStats } from "@/app/actions/data-quality";
import { dateTimeFormat, numberFormat } from "@/components/admin/dashboard/formatters";
import { missingEmbeddings, notSearchable, searchIsFine, totalsMatch } from "@/components/admin/data-quality/checks";
import { Check } from "@/components/admin/insights/parts";
import type { AdminTypeStats, ResourceStatsReconciliation } from "@/lib/admin/resource-stats";

type Props = {
  initial: { reconciliation: ResourceStatsReconciliation; byType: AdminTypeStats[] };
};

/** The public figures, in the order they are shown. */
const FIGURE_KEYS = ["digital", "books", "theses", "publications", "catalog", "paths"] as const;
const STATUS_COLUMNS = ["published", "draft", "inReview", "scheduled", "archived", "all"] as const;

const command = (chunks: React.ReactNode) => <code>{chunks}</code>;

/** One kind of record: how many are done, and in words what is left. */
function Coverage({ rows }: { rows: { key: string; name: string; bad: boolean; notes: (string | false)[] }[] }) {
  return (
    <ul className="ains-list">
      {rows.map((row) => (
        <li key={row.key}>
          <div className="min-w-0">
            <p className={row.bad ? "adm-word--wait font-bold" : "adm-title"}>{row.name}</p>
            <p className="adm-meta">{row.notes.filter(Boolean).join(", ")}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function ResourceCountAudit({ initial }: Props) {
  const t = useTranslations("adminDataQuality.reconcile");
  const locale = useLocale();
  const nf = numberFormat(locale);
  const fmt = (value: number) => nf.format(value);
  // Seeded from the server render, then replaced by "Count again". The page
  // keys this component on `initial.reconciliation.checkedAt`, so a fresh
  // server fetch remounts it and this state cannot go stale behind a prop.
  const [data, setData] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const { reconciliation: rec, byType } = data;
  const actual = rec.actual;
  // The database calls theses "research"; staff know them by the other name.
  const typeName = (type: string) => {
    const key = `type.${type === "research" ? "thesis" : type}`;
    return t.has(key) ? t(key) : type;
  };

  function recalculate() {
    setError(null);
    startTransition(async () => {
      try {
        setData(await recalculateResourceStats());
      } catch (e) {
        setError(e instanceof Error ? e.message : t("recalculateFailed"));
      }
    });
  }

  const unsearchable = notSearchable(rec);
  const unembedded = missingEmbeddings(rec);

  return (
    <>
      {/* ── Search inside files: three indexes ── */}
      <Check
        title={t("inside.title")}
        note={t("inside.note")}
        ok={searchIsFine(rec)}
        result={
          searchIsFine(rec)
            ? t("inside.ok")
            : unsearchable === null
              ? t("inside.unknown")
              : unsearchable > 0
                ? t("inside.bad", { count: fmt(unsearchable) })
                : t("inside.look")
        }
      >
        <h3>{t("fullText.title")}</h3>
        {rec.fullTextIndex === null ? (
          <p>{t("fullText.unavailable")}</p>
        ) : (
          <>
            <p>{t.rich("fullText.hint", { command: command })}</p>
            <Coverage
              rows={rec.fullTextIndex.map((r) => ({
                key: r.resourceType,
                name: t("fullText.chip", { type: typeName(r.resourceType), indexed: fmt(r.indexed), published: fmt(r.published) }),
                // Never tried, or tried and crashed, needs a human. Stale does
                // too: search can quote text the PDF no longer contains. A
                // scan does not: it is a true fact about the document.
                bad: r.failed > 0 || r.neverAttempted > 0 || r.unfetchable > 0 || r.stale > 0,
                notes: [
                  r.indexed > 0 && t("fullText.chipPages", { pages: fmt(r.totalPages), chunks: fmt(r.totalChunks) }),
                  r.stale > 0 && t("fullText.chipStale", { count: fmt(r.stale) }),
                  r.running > 0 && t("fullText.chipRunning", { count: fmt(r.running) }),
                  r.neverAttempted > 0 && t("fullText.chipNever", { count: fmt(r.neverAttempted) }),
                  r.failed > 0 && t("fullText.chipFailed", { count: fmt(r.failed) }),
                  r.unfetchable > 0 && t("fullText.chipUnfetchable", { count: fmt(r.unfetchable) }),
                  r.failedConfig > 0 && t("fullText.chipConfig", { count: fmt(r.failedConfig) }),
                  r.noTextLayer > 0 && t("fullText.chipScanned", { count: fmt(r.noTextLayer) }),
                ],
              }))}
            />
            {rec.fullTextIndex.some((r) => r.failed > 0) && <p>{t("fullText.failedHint")}</p>}
            {rec.fullTextIndex.some((r) => r.neverAttempted > 0) && <p>{t("fullText.neverHint")}</p>}
            {rec.fullTextIndex.some((r) => r.stale > 0) && <p>{t("fullText.staleHint")}</p>}
            {rec.fullTextIndex.some((r) => r.failedConfig > 0) && <p>{t("fullText.configHint")}</p>}
            {rec.fullTextIndex.some((r) => r.failedPermanent > 0) && (
              <p>{t("fullText.permanentHint", { count: fmt(rec.fullTextIndex.reduce((n, r) => n + r.failedPermanent, 0)) })}</p>
            )}
          </>
        )}

        <h3>{t("search.title")}</h3>
        {rec.searchIndex === null ? (
          <p>{t("search.unavailable")}</p>
        ) : (
          <>
            <p>{t.rich("search.hint", { command: command })}</p>
            <Coverage
              rows={rec.searchIndex.map((r) => ({
                key: r.resourceType,
                name: t("search.chip", { type: typeName(r.resourceType), embedded: fmt(r.embedded), published: fmt(r.published) }),
                bad: r.missingEmbedding > 0,
                notes: [r.missingEmbedding > 0 && t("search.chipMissing", { count: fmt(r.missingEmbedding) })],
              }))}
            />
            {actual && unembedded !== null && (
              <p>{t("search.searchable", { searchable: fmt(actual.searchableResources), total: fmt(actual.totalDigitalResources) })}</p>
            )}
          </>
        )}

        <h3>{t("semantic.title")}</h3>
        {rec.semanticIndex === null ? (
          <p>{t("semantic.unavailable")}</p>
        ) : (
          <>
            <p>{t.rich("semantic.hint", { command: command })}</p>
            <Coverage
              rows={rec.semanticIndex.map((r) => ({
                key: r.resourceType,
                name: t("semantic.chip", { type: typeName(r.resourceType), withTopics: fmt(r.withTopics), published: fmt(r.published) }),
                // Damaged text is a defect on our side; "never computed" needs
                // someone to run a script. "Unsupported topics" is a
                // cataloguing observation, not a fault.
                bad: r.damagedText > 0 || r.neverComputed > 0,
                notes: [
                  r.totalTopics > 0 && t("semantic.chipTopics", { count: fmt(r.totalTopics) }),
                  r.damagedText > 0 && t("semantic.chipDamaged", { count: fmt(r.damagedText) }),
                  r.noText > 0 && t("semantic.chipNoText", { count: fmt(r.noText) }),
                  r.unsupportedTopics > 0 && t("semantic.chipUnsupported", { count: fmt(r.unsupportedTopics) }),
                  r.neverComputed > 0 && t("semantic.chipNever", { count: fmt(r.neverComputed) }),
                ],
              }))}
            />
            {rec.semanticIndex.some((r) => r.damagedText > 0) && (
              <p>{t("semantic.damagedHint", { count: fmt(rec.semanticIndex.reduce((n, r) => n + r.damagedText, 0)) })}</p>
            )}
            {rec.semanticIndex.some((r) => r.unsupportedTopics > 0) && <p>{t("semantic.unsupportedHint")}</p>}
          </>
        )}
      </Check>

      <Check
        title={t("duplicates.title")}
        note={t("duplicates.note")}
        ok={rec.possibleDuplicates.length === 0}
        result={rec.possibleDuplicates.length === 0 ? t("duplicates.none") : t("duplicates.groups", { count: fmt(rec.possibleDuplicates.length) })}
      >
        <p>{t("duplicates.hint")}</p>
        {rec.possibleDuplicates.length > 0 && (
          <ul className="ains-list">
            {rec.possibleDuplicates.slice(0, 10).map((d) => (
              <li key={`${d.type}:${d.title}`}>
                <p className="adm-title min-w-0" dir="auto">
                  {d.title}
                </p>
                <span className="adm-meta">{t("duplicates.row", { count: d.count, type: typeName(d.type) })}</span>
              </li>
            ))}
          </ul>
        )}
      </Check>

      <Check
        title={t("title")}
        note={t("note")}
        ok={totalsMatch(rec)}
        result={actual === null ? t("inside.unknown") : rec.drift.length === 0 ? t("cacheMatches") : t("driftCount", { count: rec.drift.length })}
      >
        <p>{t("description")}</p>
        {actual === null && <p>{t("viewUnavailable")}</p>}
        {rec.drift.length > 0 && (
          <div className="ains-note">
            <ul>
              {rec.drift.map((d) => (
                <li key={d.metric}>{t("driftRow", { metric: d.metric, cached: fmt(d.cached), actual: fmt(d.actual) })}</li>
              ))}
            </ul>
            <p>{t("driftHint")}</p>
          </div>
        )}
        {actual && (
          <dl className="ains-totals">
            {FIGURE_KEYS.map((key) => (
              <div key={key}>
                <dt>{t(`figures.${key}`)}</dt>
                <dd>
                  {fmt(
                    {
                      digital: actual.totalDigitalResources,
                      books: actual.books,
                      theses: actual.theses,
                      publications: actual.publications,
                      catalog: actual.physicalCatalogs,
                      paths: actual.learningPaths,
                    }[key],
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}

        <h3>{t("status.title")}</h3>
        <p>{t("status.hint")}</p>
        <div className="ains-overflow">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">{t("status.type")}</th>
                {STATUS_COLUMNS.map((column) => (
                  <th key={column} scope="col" className="ains-num">
                    {t(`status.${column}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {byType.map((row) => (
                <tr key={row.type}>
                  <th scope="row">{t(`type.${row.type}`)}</th>
                  <td className="ains-num font-bold">{fmt(row.published)}</td>
                  {[row.draft, row.pendingReview, row.scheduled, row.archived, row.all].map((value, i) => (
                    <td key={STATUS_COLUMNS[i + 1]} className="ains-num">
                      {fmt(value)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="ains-actions">
          <button type="button" className="adm-btn" onClick={recalculate} disabled={pending}>
            <RefreshCw className={pending ? "motion-safe:animate-spin" : ""} aria-hidden="true" />
            {pending ? t("recalculating") : t("recalculate")}
          </button>
          <span className="adm-meta">
            {t("lastReconciled", {
              time: dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(
                new Date(rec.checkedAt),
              ),
            })}
          </span>
        </div>
        {error && (
          <p role="alert" className="text-danger-text">
            {error}
          </p>
        )}
      </Check>
    </>
  );
}
