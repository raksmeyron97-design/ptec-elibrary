import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import BookmarkButton from "@/components/ui/detail/BookmarkButton";
import { BUTTON_QUIET } from "@/components/ui/record/styles";
import { cohortLabel, localizeCount } from "@/components/ui/theses/record/display";
import type { ListingRow } from "@/lib/theses/listing";
import { scriptOf } from "@/lib/theses/script";

/** Names shown before "and N more". */
const SHOWN_AUTHORS = 3;

/**
 * One thesis in a list: title, authors, where it belongs, advisor, two lines
 * of abstract, and how often it is used. Renders an <li>; the caller owns the
 * list. The title is the link and Save the only action: Cite, Share and
 * Download are on the thesis page, which knows what this reader may do with
 * the file.
 */
export default function ThesisRow({
  row,
  programLabel,
  facultyLabel,
}: {
  row: ListingRow;
  programLabel: string | null;
  facultyLabel: string | null;
}) {
  const t = useTranslations("thesisDetail");
  const tMetrics = useTranslations("metrics");
  const tActions = useTranslations("resourceActions");
  const locale = useLocale();
  const { report, authors, advisor } = row;
  const title = String(report.title);
  const shown = authors.slice(0, SHOWN_AUTHORS);
  const facts = [
    cohortLabel(row.cohort, locale, (number) => t("cohortNumber", { number })),
    // A programme without faculties is itself the closest thing to one.
    facultyLabel ?? programLabel,
    row.year,
  ].filter(Boolean);
  const abstract = String((locale === "km" && report.abstract_km?.trim()) || report.abstract || "").trim();
  // A count of zero is not information, so it is left out.
  const usage = [
    report.view_count > 0 && tMetrics("views", { count: report.view_count }),
    report.download_count > 0 && tMetrics("downloads", { count: report.download_count }),
  ].filter(Boolean);

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 border-t border-divider py-5 text-[15px] first:border-t-0 lg:py-6">
      <h3
        lang={scriptOf(title)}
        className="break-words font-record text-[19px] font-semibold leading-[1.3] max-lg:col-span-2 lg:text-[21px] [&:lang(km)]:text-[17.5px] [&:lang(km)]:leading-[1.7] lg:[&:lang(km)]:text-[19px]"
      >
        <Link href={`/theses/${report.slug ?? report.id}`} prefetch={false} className="jr-title focus-field rounded-sm text-brand">
          {title}
        </Link>
      </h3>

      <div className="col-span-2 min-w-0 break-words leading-[1.6] text-text-body [&:lang(km)]:leading-[1.75]">
        {shown.length > 0 && (
          <p className="mt-1.5 text-text-heading">
            {shown.map((name, i) => (
              <span key={`${name}-${i}`}>
                {i > 0 && ", "}
                <span lang={scriptOf(name)}>{name}</span>
              </span>
            ))}
            {authors.length > SHOWN_AUTHORS &&
              ` ${t("andMore", { count: localizeCount(authors.length - SHOWN_AUTHORS, locale) })}`}
          </p>
        )}
        {facts.length > 0 && <p className="mt-0.5">{facts.join(" · ")}</p>}
        {advisor && (
          <p className="mt-0.5">
            <span className="text-text-muted">{t("metaAdvisor")} </span>
            <span lang={scriptOf(advisor)}>{advisor}</span>
          </p>
        )}
        {abstract && (
          <p lang={scriptOf(abstract)} className="mt-1.5 line-clamp-2 [&:lang(km)]:leading-[1.8]">
            {abstract}
          </p>
        )}
      </div>

      <p className="self-center text-[14px] text-text-muted lg:col-span-2 lg:mt-1.5 lg:empty:hidden">{usage.join(" · ")}</p>
      <BookmarkButton
        id={report.id}
        contentType="thesis"
        plain
        motion
        label={{ saved: tActions("saved"), unsaved: tActions("bookmarkSave") }}
        className={`${BUTTON_QUIET} lg:-mt-2 lg:col-start-2 lg:row-start-1 lg:min-w-[72px] lg:justify-end lg:self-start`}
      />
    </li>
  );
}
