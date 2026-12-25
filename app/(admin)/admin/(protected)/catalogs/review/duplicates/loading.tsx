import { useTranslations } from "next-intl";
import CatalogLoading from "../../_components/CatalogLoading";

export default function Loading() {
  const t = useTranslations("adminCatalog");
  return <CatalogLoading title={t("duplicates.title")} description={t("duplicates.intro")} label={t("ui.loading")} />;
}
