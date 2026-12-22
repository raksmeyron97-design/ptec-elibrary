import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import ArticleAccessLabel from "@/components/ui/publications/ArticleAccessLabel";
import type { Publication } from "@/lib/publications";
import { authorList, citationYear } from "@/lib/citations";
import { langFor } from "@/lib/i18n/script";
import { articlePath } from "@/lib/journals/urls";
import { doiUrl } from "@/lib/seo/identifiers";

const TYPE_KEY = {
  article: "typeArticle",
  review: "typeReview",
  account: "typeAccount",
  editorial: "typeEditorial",
} as const;

/** ", 91(6), 776–777, 2014" — only the parts the record holds. */
function citationTail(pub: Publication): string {
  const issue = pub.volume
    ? pub.issue_no
      ? `${pub.volume}(${pub.issue_no})`
      : pub.volume
    : pub.issue_no
      ? `(${pub.issue_no})`
      : null;
  const pages = pub.page_start ? [pub.page_start, pub.page_end].filter(Boolean).join("–") : pub.article_no;
  // The article's own year only: citationYear() falls back to the date the
  // record was added here, which is not when the article was published.
  const year = pub.publication_date ? citationYear(pub) : null;
  return [issue, pages, year].filter(Boolean).join(", ");
}

/**
 * One article in a list: type and access, title, authors, the journal
 * citation, the DOI. Renders an <li>; the caller owns the <ol>. Rows are
 * separated by a hairline, with no box around them.
 */
export default function PublicationListItem({
  publication,
  ptecAuthor = false,
}: {
  publication: Publication;
  /** At least one author is PTEC staff. */
  ptecAuthor?: boolean;
}) {
  const t = useTranslations("publications");
  const tJ = useTranslations("journals");
  const locale = useLocale();
  const authors = authorList(publication).join(", ");
  const tail = citationTail(publication);
  const doiHref = doiUrl(publication.doi);
  const type =
    publication.article_type in TYPE_KEY
      ? t(TYPE_KEY[publication.article_type as keyof typeof TYPE_KEY])
      : publication.article_type;

  return (
    <li className="border-t border-divider py-5 first:border-t-0 lg:py-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[14px] text-text-muted">
        <span>
          {type}
          {ptecAuthor && (
            <>
              {" · "}
              <strong className="font-semibold text-accent-text">{tJ("ptecAuthor")}</strong>
            </>
          )}
        </span>
        <ArticleAccessLabel article={publication} />
      </div>
      <h3
        lang={langFor(publication.title, locale) ?? undefined}
        className="mt-1.5 break-words font-record text-[20px] font-semibold leading-[1.3] lg:text-[21px] [&:lang(km)]:leading-[1.6]"
      >
        <Link
          href={articlePath(publication.slug)}
          prefetch={false}
          className="focus-field rounded-sm text-brand underline-offset-[3px] hover:underline"
        >
          {publication.title}
        </Link>
      </h3>
      {authors && (
        <p lang={langFor(authors, locale) ?? undefined} className="mt-1.5 text-[15px] text-text-heading">
          {authors}
        </p>
      )}
      {(publication.journal_name || tail) && (
        <p className="mt-0.5 text-[15px] text-text-body">
          {publication.journal_name && (
            <cite lang={langFor(publication.journal_name, locale) ?? undefined} className="[&:lang(km)]:not-italic">
              {publication.journal_name}
            </cite>
          )}
          {publication.journal_name && tail && ", "}
          {tail}
        </p>
      )}
      {doiHref && (
        <p className="mt-1.5 text-[14px]">
          <a
            href={doiHref}
            rel="noopener noreferrer"
            className="focus-field inline-flex min-h-6 items-center rounded-sm text-text-muted [overflow-wrap:anywhere] hover:text-brand hover:underline"
          >
            {doiHref}
          </a>
        </p>
      )}
    </li>
  );
}
