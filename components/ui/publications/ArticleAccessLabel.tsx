import { useTranslations } from "next-intl";
import { BookOpen, ExternalLink, FileText, LockOpen } from "lucide-react";
import { articleAccess, type ArticleAccessInput, type ArticleAccessKind } from "@/lib/publications/article-access";

const ICON: Record<ArticleAccessKind, typeof BookOpen> = {
  open: LockOpen,
  readHere: BookOpen,
  publisher: ExternalLink,
  recordOnly: FileText,
};

/** How an article can be read, in plain words. Green means open access only. */
export default function ArticleAccessLabel({ article }: { article: ArticleAccessInput }) {
  const t = useTranslations("journals.articleAccess");
  const { kind } = articleAccess(article);
  const Icon = ICON[kind];
  const tone =
    kind === "open"
      ? "font-semibold text-success-text"
      : kind === "readHere"
        ? "font-semibold text-brand"
        : "text-text-muted";
  return (
    <span data-access={kind} className={`inline-flex items-center gap-1.5 text-[14px] ${tone}`}>
      <Icon className="size-[15px] shrink-0" aria-hidden="true" />
      {t(kind)}
    </span>
  );
}
