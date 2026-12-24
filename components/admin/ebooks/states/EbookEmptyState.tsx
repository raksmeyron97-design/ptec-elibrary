import Link from "next/link";
import { useTranslations } from "next-intl";
import { BookOpen, Plus, SearchX } from "lucide-react";
import { EmptyState } from "@/components/admin/kit";
import { EBOOKS_BASE_PATH, EBOOKS_UPLOAD_PATH } from "@/lib/admin/ebooks-url";

/** Nothing has ever been uploaded. The way in is offered only to someone who
 *  can take it. */
export function EbookEmptyState({ canUpload = false }: { canUpload?: boolean }) {
  const t = useTranslations("adminEbooks.states");
  return (
    <EmptyState
      icon={<BookOpen />}
      title={t("emptyTitle")}
      description={canUpload ? t("emptyBody") : t("emptyBodyReadOnly")}
      action={
        canUpload ? (
          <Link href={EBOOKS_UPLOAD_PATH} className="adm-btn adm-btn--main">
            <Plus aria-hidden="true" /> {t("uploadCta")}
          </Link>
        ) : undefined
      }
    />
  );
}

/** Books exist, but the filters leave none of them. */
export function EbookNoResultsState() {
  const t = useTranslations("adminEbooks.states");
  return (
    <EmptyState
      icon={<SearchX />}
      title={t("noResultsTitle")}
      description={t("noResultsBody")}
      action={
        <Link href={EBOOKS_BASE_PATH} className="adm-btn">
          {t("clearFilters")}
        </Link>
      }
    />
  );
}
