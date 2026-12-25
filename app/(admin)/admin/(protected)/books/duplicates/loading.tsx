import "@/app/admin-ebooks.css";
import { useTranslations } from "next-intl";
import { RowsSkeleton, TabsSkeleton, ToolsSkeleton, ViewsSkeleton } from "@/components/admin/ebooks/EbookSkeleton";
import { PageHeader } from "@/components/admin/kit";

export default function Loading() {
  const t = useTranslations("adminDuplicates");
  return (
    <div className="adm-page ebk">
      <PageHeader title={t("title")} description={t("description")} />
      <div role="status" aria-label={t("loading")}>
        <TabsSkeleton />
        <ViewsSkeleton count={4} />
        <ToolsSkeleton picks={2} />
        <RowsSkeleton />
      </div>
    </div>
  );
}
