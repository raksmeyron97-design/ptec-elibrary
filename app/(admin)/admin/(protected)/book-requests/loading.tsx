import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/admin/kit";

/** The page's own band, then its tabs, tools and rows, still empty. */
export default function Loading() {
  const t = useTranslations("adminBookRequests");
  return (
    <div className="adm-page">
      <PageHeader title={t("title")} description={t("description")} />
      <div role="status" aria-label={t("loading")}>
        <div className="req-wait-tabs">
          {Array.from({ length: 5 }, (_, i) => (
            <span key={i} className="skeleton" />
          ))}
        </div>
        <div className="adm-tools">
          <span className="req-wait-field skeleton" />
          <span className="req-kind skeleton" />
        </div>
        <div className="req-wait-rows">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i}>
              <span className="skeleton" />
              <span className="skeleton" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
