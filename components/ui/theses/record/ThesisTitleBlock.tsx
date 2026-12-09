import { Award } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { TOP_N_PROTECTED } from "@/lib/theses/access";
import type { ThesisRecord } from "@/lib/theses/record";
import AuthorByline, { Name } from "./AuthorByline";
import { contentsKind, localizeDigits } from "./display";

/**
 * The record's Overview: what a printed thesis puts on its first leaf, in the
 * order it prints it — the type and degree, the title in both languages, who
 * wrote it and under whom, the institution — then one muted line of facts.
 *
 * No card and no rank pill: the page's one background, the page's one <h1>,
 * and type doing the work. The lead paragraph the old title page carried
 * repeated the abstract's first sentence a few lines below, so it is gone.
 */
export default function ThesisTitleBlock({ record }: { record: ThesisRecord }) {
  const t = useTranslations("thesisDetail");
  const locale = useLocale();
  const { title, titleKm, institution } = record;
  const place = [institution.name, institution.faculty, institution.cohort].filter(Boolean).join(" · ");
  const language = record.facts.find((f) => f.id === "language")?.value ?? null;
  const contentsCount =
    record.contents.length > 0
      ? t(contentsKind(record.contents) === "reports" ? "contentsCountReports" : "contentsCountEntries", {
          count: record.contents.length,
        })
      : null;
  const meta = [institution.academicYear, language, contentsCount].filter((v): v is string => Boolean(v));

  return (
    <header id="overview" className="scroll-mt-28 lg:scroll-mt-8">
      <p className="text-[13px] font-semibold leading-[1.6] text-brand">
        {record.typeLabel}
        {record.degree ? ` · ${record.degree}` : ""}
      </p>

      {/* The measure is in `ch`, so the two scripts get comparable line
          lengths. `lang` is the title's own script, never the UI locale. */}
      <h1
        lang={title.lang}
        className={
          title.lang === "km"
            ? "mt-2.5 max-w-[34ch] text-balance break-words font-kh text-[26px] font-bold leading-[1.6] text-brand lg:mt-3 lg:text-[36px]"
            : "mt-2.5 max-w-[34ch] text-balance break-words font-record text-[28px] font-bold leading-[1.18] tracking-[-0.01em] text-brand lg:mt-3 lg:text-[40px] lg:leading-[1.15]"
        }
      >
        {title.text}
      </h1>

      {/* The parallel title, as a title page prints it: directly under the
          first, quieter. A paragraph, not a second heading. */}
      {titleKm && (
        <p lang="km" className="mt-3 max-w-[48ch] font-kh text-[17px] leading-[1.75] text-text-body lg:mt-3.5 lg:text-[20px]">
          {titleKm}
        </p>
      )}

      <div className="mt-4 grid gap-0.5 lg:mt-5">
        <AuthorByline authors={record.authors} links={record.personLinks} />
        {(record.advisor || record.coAdvisor) && (
          <p className="text-[15px] leading-[1.7] text-text-body">
            {record.advisor && (
              <>
                <span className="text-text-muted">{t("metaAdvisor")} </span>
                <Name text={record.advisor} href={record.personLinks?.[record.advisor]} />
              </>
            )}
            {record.advisor && record.coAdvisor && <span className="text-text-muted"> · </span>}
            {record.coAdvisor && (
              <>
                <span className="text-text-muted">{t("metaCoAdvisor")} </span>
                <Name text={record.coAdvisor} href={record.personLinks?.[record.coAdvisor]} />
              </>
            )}
          </p>
        )}
        {place && (
          <p className="text-[14px] leading-[1.7] text-text-muted lg:text-[15px]">
            {place}
            {/* On a phone the academic year rides here, since the meta row
                below is reduced to the rank. */}
            {institution.academicYear && <span className="lg:hidden"> · {institution.academicYear}</span>}
          </p>
        )}
      </div>

      {(record.rank != null || meta.length > 0) && (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[14px] leading-[1.6] text-text-muted lg:mt-5">
          {record.rank != null && (
            <span className="inline-flex items-center gap-1.5 font-medium text-text-heading">
              <Award className="size-4 shrink-0 text-accent-text" aria-hidden="true" />
              {t("rankLine", {
                count: localizeDigits(String(TOP_N_PROTECTED), locale),
                rank: localizeDigits(String(record.rank), locale),
              })}
            </span>
          )}
          {/* The rest of the line is a phone's Details table; only the rank
              earns a place on the first screen there. */}
          {meta.map((m) => (
            <span key={m} className="max-lg:hidden">
              {m}
            </span>
          ))}
        </div>
      )}
    </header>
  );
}
