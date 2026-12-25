import { useTranslations } from "next-intl";

/** One record on its way: the editor's fields on the left, the review on the right. */
export default function Loading() {
  const t = useTranslations("adminCatalog.ui");
  return (
    <div className="adm-page cat cat-wait-record" role="status" aria-label={t("loading")}>
      <div className="cat-wait-lines">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="skeleton" />
        ))}
      </div>
      <div className="cat-wait-lines">
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className="skeleton" />
        ))}
      </div>
    </div>
  );
}
