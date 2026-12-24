import "@/app/admin-ebooks.css";
import { useTranslations } from "next-intl";
import { RowsSkeleton, TabsSkeleton, ViewsSkeleton } from "@/components/admin/ebooks/EbookSkeleton";
import { PageHeader } from "@/components/admin/kit";

export default function Loading() {
  const t = useTranslations("adminRetiredUrls");
  return (
    <div className="adm-page ebk">
      <PageHeader title={t("title")} description={t("description")} />
      <div role="status" aria-label={t("loading")}>
        <TabsSkeleton />
        <ViewsSkeleton count={3} />
        <RowsSkeleton />
      </div>
    </div>
  );
}
