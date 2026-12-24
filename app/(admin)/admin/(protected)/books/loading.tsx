import "@/app/admin-ebooks.css";
import { useTranslations } from "next-intl";
import { FiguresSkeleton, RowsSkeleton, TabsSkeleton, ToolsSkeleton, ViewsSkeleton } from "@/components/admin/ebooks/EbookSkeleton";
import { PageHeader } from "@/components/admin/kit";

/** The page's own band, then its zones, still empty. */
export default function Loading() {
  const t = useTranslations("adminEbooks");
  return (
    <div className="adm-page ebk">
      <PageHeader title={t("title")} description={t("description")} />
      <div role="status" aria-label={t("loading")}>
        <FiguresSkeleton />
        <TabsSkeleton />
        <ViewsSkeleton count={6} />
        <ToolsSkeleton picks={3} />
        <RowsSkeleton />
      </div>
    </div>
  );
}
