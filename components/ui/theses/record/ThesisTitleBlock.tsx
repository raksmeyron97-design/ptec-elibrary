import { Award } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { TOP_N_PROTECTED } from "@/lib/theses/access";
import type { ThesisRecord } from "@/lib/theses/record";
import AuthorByline, { Name } from "./AuthorByline";
import { localizeDigits } from "./display";

/**
 * The record's Overview, in the order a printed thesis gives it: type and
 * degree, the title in both languages, who wrote it and under whom, then one
 * line of facts. Sizes are the journal article's (ArticleHeader), and every
 * line runs the full width of its column.
 *
 * The language and the number of contents entries are not repeated here: they
 * are in Details and beside the Contents heading.
 */
export default function ThesisTitleBlock({ record }: { record: ThesisRecord }) {
  const t = useTranslations("thesisDetail");
  const locale = useLocale();
  const { title, titleKm, institution } = record;
  const facts = [institution.name, institution.cohort, institution.faculty, institution.academicYear]
    .filter(Boolean)
    .join(" · ");
  // Never truncated; a very long title steps down instead of filling a screen.
  const titleSize =
    title.text.length > 200
      ? "text-[24px] lg:text-[32px]"
      : "text-[28px] lg:text-[38px] [&:lang(km)]:max-lg:text-[26px]";

  return (
    <header id="overview" className="scroll-mt-28 lg:scroll-mt-8">
      <p className="text-[14px] font-semibold leading-[1.6] text-brand [&:lang(km)]:leading-[1.75]">
        {record.typeLabel}
        {record.degree ? ` · ${record.degree}` : ""}
      </p>

      {/* `lang` is the title's own script, never the UI locale. */}
      <h1
        lang={title.lang}
        className={`mt-2 break-words font-record font-bold leading-[1.18] text-brand [&:lang(km)]:leading-[1.6] ${titleSize}`}
      >
        {title.text}
      </h1>

      {/* The parallel title: a paragraph, not a second heading. */}
      {titleKm && (
        <p lang="km" className="mt-3 break-words font-record text-[16px] leading-[1.8] text-text-body lg:text-[18px]">
          {titleKm}
        </p>
      )}

      <AuthorByline authors={record.authors} links={record.personLinks} />
      {(record.advisor || record.coAdvisor) && (
        <p className="mt-1 text-[15px] leading-[1.7] text-text-body [&:lang(km)]:leading-[1.8]">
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
      {facts && (
        <p className="mt-1 text-[15px] leading-[1.7] text-text-muted [&:lang(km)]:leading-[1.8]">{facts}</p>
      )}

      {record.rank != null && (
        <p className="mt-2.5 flex items-center gap-1.5 text-[14.5px] font-medium leading-[1.6] text-text-heading">
          <Award className="size-4 shrink-0 text-accent-text" aria-hidden="true" />
          {t("rankLine", {
            count: localizeDigits(String(TOP_N_PROTECTED), locale),
            rank: localizeDigits(String(record.rank), locale),
          })}
        </p>
      )}
    </header>
  );
}
