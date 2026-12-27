import type { LearningPathSummary, PathProgressRecord } from "@/app/actions/learning-paths";
import { LangText } from "@/components/ui/core/LangText";
import type { GradeRow } from "@/lib/learning-paths/grade-table";
import { cellTitle } from "@/lib/learning-paths/titles";
import PathCell from "./PathCell";
import { pathTitle } from "./path-meta";

type TFn = (key: string, values?: Record<string, string | number>) => string;
const TRACKS = ["reading", "math"] as const;

/**
 * The catalogue a teacher reads by their own grade: a row per grade, a column
 * per subject. From `lg` it looks like a table; below it, each grade is a
 * heading with its paths under it. Marked up as headings and links in both,
 * not as a <table>: each cell is one link, and the grade and the subject are
 * already in every link's name.
 */
export default function GradeTable({
  rows,
  others,
  covers,
  progress,
  locale,
  t,
}: {
  rows: GradeRow[];
  others: LearningPathSummary[];
  covers: Record<string, string[]>;
  progress: Map<string, PathProgressRecord>;
  locale: string;
  t: TFn;
}) {
  const other = locale === "km" ? null : "km";
  const cell = (path: LearningPathSummary, props: Partial<Parameters<typeof PathCell>[0]>) => (
    <PathCell key={path.id} path={path} covers={covers[path.id] ?? []} progress={progress.get(path.id)} locale={locale} t={t} {...props} />
  );
  return (
    <>
      {rows.length > 0 && (
        <div className="max-lg:-mx-[var(--page-gutter)] lg:overflow-clip lg:rounded-2xl lg:border lg:border-divider lg:bg-bg-surface">
          <div aria-hidden="true" className="hidden grid-cols-[200px_1fr_1fr] bg-paper lg:grid">
            <span />
            {TRACKS.map((track) => (
              <span key={track} className="border-l border-divider px-6 py-3.5 text-[15px] font-bold text-brand">
                {t(`track.${track}`)}
                {other && (
                  <span lang={other} className="ml-2.5 text-label font-normal text-text-muted">
                    {t(`trackOther.${track}`)}
                  </span>
                )}
              </span>
            ))}
          </div>
          {rows.map((row) => {
            const complete = row.grade === "g1_3";
            return (
              <section
                key={row.grade}
                aria-labelledby={`grade-${row.grade}`}
                className={`reveal border-t border-divider max-lg:pb-2 max-lg:pt-5 lg:grid lg:grid-cols-[200px_1fr_1fr] ${complete ? "bg-paper" : ""}`}
              >
                <div className="flex items-baseline gap-2.5 max-lg:px-[var(--page-gutter)] lg:flex-col lg:items-start lg:justify-center lg:gap-0 lg:p-6">
                  <h3
                    id={`grade-${row.grade}`}
                    className="whitespace-nowrap font-record text-[26px] font-bold leading-[1.2] text-brand lg:text-[28px] [&:lang(km)]:text-[22px] [&:lang(km)]:leading-[1.55]"
                  >
                    {t(`grade.${row.grade}`)}
                  </h3>
                  {complete ? (
                    <p className="text-label font-normal text-text-muted">{t("completeSet")}</p>
                  ) : (
                    other && (
                      <p lang={other} className="text-label font-normal text-text-muted">
                        {t(`gradeOther.${row.grade}`)}
                      </p>
                    )
                  )}
                </div>
                {TRACKS.map((track) => (
                  <div
                    key={track}
                    className={`min-w-0 divide-y divide-divider lg:border-l lg:border-divider ${
                      track === "math" && row.reading.length > 0 && row.math.length > 0 ? "max-lg:border-t max-lg:border-divider" : ""
                    }`}
                  >
                    {row[track].map((path) =>
                      cell(path, { title: cellTitle(pathTitle(path, locale)), eyebrow: t(`track.${track}`), eyebrowClassName: "lg:hidden", fan: complete }),
                    )}
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      )}

      {others.length > 0 && (
        <section aria-labelledby="other-paths-heading" className={rows.length > 0 ? "mt-12" : ""}>
          {rows.length > 0 && (
            <h3 id="other-paths-heading" className="mb-4 font-record text-[26px] font-bold leading-[1.2] text-brand [&:lang(km)]:leading-[1.55]">
              <LangText text={t("otherPaths")} locale={locale} />
            </h3>
          )}
          <ul role="list" className="grid gap-px overflow-clip rounded-2xl border border-divider bg-divider sm:grid-cols-2">
            {others.map((path) => (
              <li key={path.id} className="bg-bg-surface">
                {cell(path, { fan: true })}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
