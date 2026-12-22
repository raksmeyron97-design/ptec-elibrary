import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import ArticleAccessLabel from "@/components/ui/publications/ArticleAccessLabel";
import ArticleAuthors from "@/components/ui/publications/article/ArticleAuthors";
import { hasKhmer } from "@/lib/i18n/script";
import { articleAccess } from "@/lib/publications/article-access";
import { secondaryValue } from "@/lib/publications/integrity";
import type { Publication, PublicationAuthorship } from "@/lib/publications";
import type { NumberedAffiliation } from "@/lib/publications/article-layout";

export const ARTICLE_TITLE_ID = "article-title";

const Dot = () => <span aria-hidden="true" className="font-normal text-text-muted">{" · "}</span>;

/** The citation line with the journal's name in italics, as a reference list sets it. */
function CitationLine({ line, journal }: { line: string; journal: string | null }) {
  if (!journal || !line.startsWith(journal)) return <>{line}</>;
  return (
    <>
      <em>{journal}</em>
      {line.slice(journal.length)}
    </>
  );
}

/**
 * The article's title block: type, title, translated title, authors with their
 * institutions, the citation line and the DOI as a full address.
 *
 * Nothing stands between the title, the authors and the abstract except the
 * citation line, which is what Google Scholar asks of an article page. The
 * journal and issue are in the left column and the breadcrumb; every other
 * fact is in Details. A fact the record does not hold removes its line.
 */
export default async function ArticleHeader({
  pub,
  typeLabel,
  journal = null,
  authorships,
  markerFor,
  affiliations,
  fallbackNames,
  citationLine,
  doiHref,
}: {
  pub: Publication;
  typeLabel: string;
  /** Named beside the type below `lg`, where the left column does not name it. */
  journal?: { name: string; href: string | null } | null;
  authorships: PublicationAuthorship[];
  markerFor: Map<string, number>;
  affiliations: NumberedAffiliation[];
  fallbackNames: string[];
  citationLine: string;
  /** The validated DOI's https://doi.org address, or null. */
  doiHref: string | null;
}) {
  const t = await getTranslations("publicationDetail");
  const translatedTitle = secondaryValue(pub.title, pub.title_km);
  // The title's own language, so hyphenation and the screen-reader voice
  // follow the words rather than the page.
  const titleLang = hasKhmer(pub.title) ? "km" : pub.language && pub.language !== "km" ? pub.language : "en";
  // Never truncated; a very long title steps down instead of filling a screen.
  const titleSize = pub.title.length > 200 ? "text-[24px] lg:text-[32px]" : "text-[28px] lg:text-[38px]";

  return (
    <header id="publication-masthead" className="scroll-mt-[calc(var(--ptec-sticky-top)+1rem)]">
      {/* Running text, so on a phone the line breaks inside the journal's name
          rather than leaving a separator alone at the end of a line. */}
      <p className="text-[14px] font-semibold leading-[1.6] text-brand [&:lang(km)]:leading-[1.75]">
        {typeLabel}
        {journal && (
          <span className="lg:hidden">
            <Dot />
            {journal.href ? (
              <Link href={journal.href} className="focus-field rounded-sm hover:underline">{journal.name}</Link>
            ) : (
              journal.name
            )}
          </span>
        )}
        {articleAccess(pub).kind === "open" && (
          <span className="[&_[data-access]]:align-bottom">
            {/* A space the line may break after, so it never indents a new line. */}
            {"\u2003"}
            <ArticleAccessLabel article={pub} />
          </span>
        )}
      </p>
      <h1
        id={ARTICLE_TITLE_ID}
        lang={titleLang}
        className={`mt-2 break-words font-record font-bold leading-[1.18] text-brand [&:lang(km)]:leading-[1.6] ${titleSize}`}
      >
        {pub.title}
      </h1>
      {/* A sibling, never a second <h1>; lang makes a screen reader switch voice. */}
      {translatedTitle && (
        <p
          lang={hasKhmer(translatedTitle) ? "km" : "en"}
          className="mt-3 font-record text-[16px] leading-[1.8] text-text-body lg:text-[18px]"
        >
          {translatedTitle}
        </p>
      )}

      <ArticleAuthors
        authorships={authorships}
        markerFor={markerFor}
        affiliations={affiliations}
        fallbackNames={fallbackNames}
      />

      {(citationLine || doiHref) && (
        <div className="mt-4 text-[15px] leading-[1.7] text-text-heading">
          {citationLine && (
            <p>
              <span className="sr-only">{t("fieldCiteThis")}: </span>
              <cite className="not-italic">
                <CitationLine line={citationLine} journal={pub.journal_name} />
              </cite>
            </p>
          )}
          {doiHref && (
            <p>
              <a
                href={doiHref}
                target="_blank"
                rel="noopener noreferrer"
                className="focus-field inline-block rounded-sm py-0.5 text-brand [overflow-wrap:anywhere] hover:underline"
              >
                {doiHref}
                <span className="sr-only"> ({t("doiOpensNewTab")})</span>
              </a>
            </p>
          )}
        </div>
      )}
    </header>
  );
}
