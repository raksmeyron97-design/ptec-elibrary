import { ArrowRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { RelatedThesis } from "@/lib/theses/record";
import { citationNames } from "@/lib/resources/contributor-identity";
import { scriptOf } from "@/lib/theses/script";
import { SECTION, SECTION_HEADING_LATIN_FIRST } from "@/components/ui/record/styles";
import { localizeCount } from "./display";

/**
 * Related theses — the same advisor, the same program and cohort, the same
 * program and faculty (lib/theses/record.server.ts) — as a plain list: the
 * title, then the first author, the year. A record with none renders nothing:
 * the old section topped itself up with "popular" theses related to nothing.
 */
export default function RelatedTheses({ items }: { items: RelatedThesis[] }) {
  const t = useTranslations("thesisDetail");
  const locale = useLocale();
  if (items.length === 0) return null;

  const browseAll = (
    <Link href="/theses" className="focus-field inline-flex min-h-11 items-center gap-1.5 rounded-sm text-[14px] font-semibold text-brand hover:underline lg:min-h-0">
      {t("relatedBrowseAll")}
      <ArrowRight className="size-4" aria-hidden="true" />
    </Link>
  );

  return (
    <section id="related" aria-labelledby="related-theses-heading" className={SECTION}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="related-theses-heading" className={SECTION_HEADING_LATIN_FIRST}>
          {t("relatedTitle")}
        </h2>
        <span className="max-sm:hidden">{browseAll}</span>
      </div>

      <ul className="mt-1">
        {items.map((item) => {
          const names = item.byline ? citationNames(item.byline) : [];
          const first = names[0] ?? null;
          const titleLang = scriptOf(item.title);
          return (
            <li key={item.slug} className="border-b border-divider py-3.5 last:border-b-0 lg:py-4">
              <Link
                href={`/theses/${item.slug}`}
                lang={titleLang}
                className="focus-field break-words rounded-sm font-record text-[17px] font-semibold leading-[1.35] text-brand hover:underline lg:text-[18px] [&:lang(km)]:leading-[1.7] [&:lang(km)]:lg:text-[17px]"
              >
                {item.title}
              </Link>
              {(first || item.academicYear) && (
                <p className="mt-1 text-[14.5px] leading-[1.6] text-text-muted [&:lang(km)]:leading-[1.75]">
                  {first && (
                    <>
                      <span lang={scriptOf(first)}>
                        {first}
                      </span>
                      {names.length > 1 && ` ${t("andMore", { count: localizeCount(names.length - 1, locale) })}`}
                    </>
                  )}
                  {first && item.academicYear && " · "}
                  {item.academicYear}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <div className="sm:hidden">{browseAll}</div>
    </section>
  );
}
