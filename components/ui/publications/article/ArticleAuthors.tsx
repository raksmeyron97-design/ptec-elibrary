import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { slugify } from "@/lib/book-utils";
import { langFor } from "@/lib/i18n/script";
import type { PublicationAuthorship } from "@/lib/publications";
import type { NumberedAffiliation } from "@/lib/publications/article-layout";

/**
 * The byline as a list of people, then the institutions their numbers point to,
 * both always visible.
 *
 * The markers stay OUTSIDE the link, so the link text is the name a reader
 * would search for, not "Set Seng1,2*"; screen readers get them as words.
 * Every author is shown: a byline is credit, and "et al." on the work's own
 * page would take it away. Who the corresponding author is, is said in words
 * in the Authors section.
 */
export default async function ArticleAuthors({
  authorships,
  markerFor,
  affiliations,
  fallbackNames,
}: {
  authorships: PublicationAuthorship[];
  markerFor: Map<string, number>;
  affiliations: NumberedAffiliation[];
  /** Byline for a record with no authorship rows (split by citationNames()). */
  fallbackNames: string[];
}) {
  const t = await getTranslations("publicationDetail");
  const locale = await getLocale();
  const list = "mt-4 text-[16px] leading-[1.7] text-text-heading lg:text-[17px]";
  const comma = <span aria-hidden="true">, </span>;

  if (authorships.length === 0) {
    if (fallbackNames.length === 0) return null;
    return (
      <ul aria-label={t("authorsLabel")} className={list}>
        {fallbackNames.map((name, i) => (
          <li key={`${i}-${name}`} lang={langFor(name, locale) ?? undefined} className="inline">
            {name}
            {i < fallbackNames.length - 1 && comma}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <>
      <ul aria-label={t("authorsLabel")} className={list}>
        {authorships.map((a, i) => {
          const markers = a.affiliation_ids.map((id) => markerFor.get(id)).filter((n): n is number => !!n);
          const name = a.author.full_name.trim();
          return (
            <li key={a.author.id} className="inline">
              {name && (
                <Link
                  href={`/authors/${a.author.slug || slugify(a.author.full_name)}`}
                  lang={langFor(name, locale) ?? undefined}
                  className="focus-field rounded-sm text-brand hover:underline"
                >
                  {name}
                </Link>
              )}
              {markers.length > 0 && (
                <sup className="ml-0.5 text-[12px] text-text-muted">
                  <span className="sr-only"> ({t("affiliationsLabel")} </span>
                  {markers.join(",")}
                  <span className="sr-only">)</span>
                </sup>
              )}
              {a.is_corresponding && (
                <>
                  <sup aria-hidden="true" className="text-[12px] text-text-muted">*</sup>
                  <span className="sr-only">, {t("correspondingNote")}</span>
                </>
              )}
              {i < authorships.length - 1 && comma}
            </li>
          );
        })}
      </ul>

      {affiliations.length > 0 && (
        <ol aria-label={t("affiliationsLabel")} className="mt-1 text-[14.5px] leading-[1.7] text-text-muted">
          {affiliations.map(({ marker, affiliation }, i) => {
            const name = locale === "km" && affiliation.name_km?.trim() ? affiliation.name_km : affiliation.name;
            return (
              <li key={affiliation.id} className="inline">
                <sup className="mr-0.5 text-[12px]">{marker}</sup>
                <span lang={langFor(name, locale) ?? undefined}>
                  {[name, affiliation.city, affiliation.country].filter(Boolean).join(", ")}
                </span>
                {i < affiliations.length - 1 && <span aria-hidden="true"> · </span>}
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
