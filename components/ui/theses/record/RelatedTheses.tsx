import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { RelatedThesis } from "@/lib/theses/record";
import { citationNames } from "@/lib/resources/contributor-identity";
import { scriptOf } from "@/lib/theses/script";
import { SECTION, SECTION_HEADING } from "@/components/ui/record/styles";

/**
 * Related theses — the same advisor, the same program and cohort, the same
 * program and faculty (lib/theses/record.server.ts) — as a plain list: the
 * title, then the first author, the year. A record with none renders nothing:
 * the old section topped itself up with "popular" theses related to nothing.
 */
export default function RelatedTheses({ items }: { items: RelatedThesis[] }) {
  const t = useTranslations("thesisDetail");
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
        <h2 id="related-theses-heading" className={SECTION_HEADING}>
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
                className={`focus-field rounded-sm text-[15px] font-semibold text-brand hover:underline lg:text-[15.5px] ${
                  titleLang === "km" ? "font-kh leading-[1.75]" : "leading-[1.5]"
                }`}
              >
                {item.title}
              </Link>
              {(first || item.academicYear) && (
                <p className="mt-1 text-[13.5px] leading-[1.6] text-text-muted lg:text-[14px]">
                  {first && (
                    <>
                      <span lang={scriptOf(first)} className="[&:lang(km)]:font-kh">
                        {first}
                      </span>
                      {names.length > 1 && ` ${t("andMore", { count: names.length - 1 })}`}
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
