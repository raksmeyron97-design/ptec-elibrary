import { useTranslations } from "next-intl";
import CatalogLoading from "../_components/CatalogLoading";

export default function Loading() {
  const t = useTranslations("adminCatalog");
  return <CatalogLoading title={t("cards.title")} description={t("cards.intro")} label={t("ui.loading")} stats={3} covers={false} />;
}
