"use client";

import { useTranslations } from "next-intl";
import { BookOpenText, Download, ExternalLink, Mail, Quote } from "lucide-react";
import { Link } from "@/i18n/navigation";
import BookmarkButton from "@/components/ui/detail/BookmarkButton";
import ReadingListButton from "@/components/ui/books/ReadingListButton";
import ShareButton from "@/components/ui/books/ShareButton";
import { BUTTON_PRIMARY, BUTTON_QUIET, BUTTON_SECONDARY } from "@/components/ui/record/styles";
import { activatePublicationPreview } from "@/lib/publications/preview-bus";
import type { ArticleAccess } from "@/lib/publications/article-access";

/** The id FloatingDock watches: the phone dock appears once this has scrolled away. */
export const ARTICLE_ACTIONS_ID = "article-actions";

/** The article's one main action, for the panel and the phone dock alike. */
export function ArticleMainAction({
  access,
  askHref,
  className,
}: {
  access: Pick<ArticleAccess, "mainAction" | "publisherHref">;
  askHref: string;
  className: string;
}) {
  const t = useTranslations("publicationDetail");

  if (access.mainAction === "read") {
    return (
      // A real in-page link first: without JavaScript it still jumps to the
      // full-text section.
      <a
        href="#fulltext"
        onClick={(event) => {
          event.preventDefault();
          activatePublicationPreview();
        }}
        className={className}
      >
        <BookOpenText aria-hidden="true" />
        <span className="truncate">{t("readArticle")}</span>
      </a>
    );
  }
  if (access.mainAction === "publisher" && access.publisherHref) {
    return (
      <a href={access.publisherHref} target="_blank" rel="noopener noreferrer" className={className}>
        <ExternalLink aria-hidden="true" />
        <span className="truncate">{t("readAtPublisher")}</span>
        <span className="sr-only"> ({t("opensPublisherNewTab")})</span>
      </a>
    );
  }
  return (
    <Link href={askHref} className={className}>
      <Mail aria-hidden="true" />
      <span className="truncate">{t("askLibrarian")}</span>
    </Link>
  );
}

/**
 * What a reader can do with this article: one main button, Download PDF only
 * where the file route would hand the file out, one sentence saying so in
 * words, then Save, Share, Cite and Add to list.
 *
 * `access` is lib/publications/article-access.ts, which names the decision
 * /api/publications/[slug]/file enforces. The PDF link goes through
 * `?download=1`, where the route counts it. Mounted once, in the left column
 * on a laptop and under the title on a phone.
 */
export default function ArticleAccessPanel({
  id,
  title,
  fileHref,
  shareUrl,
  access,
  note,
  askHref,
}: {
  id: string;
  title: string;
  fileHref: string;
  shareUrl: string;
  access: ArticleAccess;
  /** What this reader may do, in one sentence. */
  note: string;
  askHref: string;
}) {
  const t = useTranslations("publicationDetail");

  return (
    <div id={ARTICLE_ACTIONS_ID} role="group" aria-label={t("actionsLabel")}>
      <div className="grid gap-2.5">
        <ArticleMainAction access={access} askHref={askHref} className={`${BUTTON_PRIMARY} jr-press`} />
        {access.canDownload && (
          <a href={`${fileHref}?download=1`} className={`${BUTTON_SECONDARY} jr-press`}>
            <Download aria-hidden="true" />
            {t("downloadPdf")}
          </a>
        )}
      </div>
      <p role="note" className="mt-2.5 text-[13.5px] max-lg:text-center leading-[1.55] text-text-muted [&:lang(km)]:leading-[1.75]">
        {note}
      </p>

      <div className="mt-2 flex flex-wrap items-center gap-x-5 max-lg:justify-between max-lg:gap-x-3">
        <BookmarkButton
          id={id}
          contentType="publication"
          plain
          motion
          label={{ saved: t("bookmarkSaved"), unsaved: t("save") }}
          className={BUTTON_QUIET}
        />
        <ShareButton url={shareUrl} title={title} label={t("share")} className={BUTTON_QUIET} />
        <a href="#cite" className={BUTTON_QUIET}>
          <Quote aria-hidden="true" />
          {t("cite")}
        </a>
        {/* Save is this browser's shortcut list; this is the account's own
            collections (0136), and the page is the only way to add an article. */}
        <ReadingListButton
          recordId={id}
          recordType="publication"
          className={BUTTON_QUIET}
          label={{ add: t("addToList"), inLists: (count) => t("inLists", { count }) }}
        />
      </div>
    </div>
  );
}
