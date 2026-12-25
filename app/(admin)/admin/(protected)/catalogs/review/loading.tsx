import { useTranslations } from "next-intl";
import CatalogLoading from "../_components/CatalogLoading";

export default function Loading() {
  const t = useTranslations("adminCatalog");
  return <CatalogLoading title={t("review.title")} description={t("review.intro")} label={t("ui.loading")} stats={5} />;
}
