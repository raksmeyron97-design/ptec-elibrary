"use client";

import { useTranslations } from "next-intl";
import { Download, Quote } from "lucide-react";
import FloatingDock from "@/components/ui/glass/FloatingDock";
import { ARTICLE_ACTIONS_ID, ArticleMainAction } from "@/components/ui/publications/article/ArticleAccessPanel";
import AssistantIcon from "@/components/ui/assistant/AssistantIcon";
import { openLibraryAssistant } from "@/lib/ask/open";
import type { ArticleAccess } from "@/lib/publications/article-access";

const iconButton =
  "focus-field flex h-12 min-w-12 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[16px] bg-glass-selected px-3 text-[13px] font-bold text-brand transition-colors hover:bg-brand hover:text-brand-contrast [&_svg]:size-5";

/**
 * The article's actions, kept within reach on a phone once the panel under the
 * title has scrolled away (FloatingDock watches it and steps aside at the
 * footer). Same access decision as the panel, so the dock can no more offer a
 * refused PDF than the panel can.
 *
 * It also carries the assistant's entry point: on article pages the floating
 * assistant button steps aside on phones (lib/nav/shell-routes.ts), so there
 * is one floating control per corner. The assistant scopes to this article
 * from the URL (lib/ask/resource-context.ts).
 */
export default function ArticleMobileDock({
  access,
  fileHref,
  askHref,
}: {
  access: ArticleAccess;
  fileHref: string;
  askHref: string;
}) {
  const t = useTranslations("publicationDetail");

  return (
    <FloatingDock watchId={ARTICLE_ACTIONS_ID} revealAfterPassed className="lg:hidden">
      <ArticleMainAction
        access={access}
        askHref={askHref}
        className="focus-field flex min-h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-[16px] bg-brand px-4 text-[15px] font-bold text-brand-contrast transition-colors hover:bg-brand-hover [&_svg]:size-5 [&_svg]:shrink-0"
      />
      {access.canDownload && (
        <a href={`${fileHref}?download=1`} className={iconButton}>
          <Download aria-hidden="true" />
          {t("pdfShort")}
          <span className="sr-only"> — {t("downloadPdf")}</span>
        </a>
      )}
      <a href="#cite" aria-label={t("cite")} title={t("cite")} className={iconButton}>
        <Quote aria-hidden="true" />
      </a>
      <button
        type="button"
        onClick={() => openLibraryAssistant()}
        aria-label={t("askAboutArticle")}
        title={t("askAboutArticle")}
        className={iconButton}
      >
        <AssistantIcon />
      </button>
    </FloatingDock>
  );
}
