import { useTranslations } from "next-intl";
import "@/app/admin-book-analytics.css";
import { PageHeader } from "@/components/admin/kit";

/** The page's own band, then the shapes of the figures, the book and the graph. */
export default function Loading() {
  const t = useTranslations("adminBookAnalytics");
  return (
    <div className="adm-page cma">
      <PageHeader title={t("title")} description={t("description")} />
      <div role="status" aria-label={t("loading")}>
        <div className="cma-figures">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i}>
              <span className="cma-wait-number skeleton" />
              <span className="cma-wait-line skeleton" />
            </div>
          ))}
        </div>
        <div className="cma-wait-tabs" />
        <div className="cma-book">
          <span className="cma-cover skeleton" />
          <div className="cma-about">
            <span className="cma-wait-line skeleton" />
            <span className="cma-wait-line skeleton" />
          </div>
        </div>
        <span className="cma-wait-graph skeleton" />
      </div>
    </div>
  );
}
