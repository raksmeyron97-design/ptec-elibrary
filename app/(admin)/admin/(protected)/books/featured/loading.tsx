import "@/app/admin-ebooks.css";
import { useTranslations } from "next-intl";
import { RowsSkeleton, TabsSkeleton } from "@/components/admin/ebooks/EbookSkeleton";
import { PageHeader } from "@/components/admin/kit";

export default function Loading() {
  const t = useTranslations("adminEbooks");
  return (
    <div className="adm-page ebk">
      <PageHeader title={t("featured.title")} description={t("featured.description")} />
      <div role="status" aria-label={t("loading")}>
        <TabsSkeleton />
        <div className="ebk-line">
          <span className="ebk-wait-line skeleton" />
        </div>
        <div className="ebk-shelf ebk-wait-shelf">
          {Array.from({ length: 8 }, (_, i) => (
            <span key={i} className="ebk-cover ebk-cover--shelf skeleton" />
          ))}
        </div>
        <RowsSkeleton rows={5} />
      </div>
    </div>
  );
}
