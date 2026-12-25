import { useTranslations } from "next-intl";
import CatalogLoading from "../_components/CatalogLoading";

export default function Loading() {
  const t = useTranslations("adminCatalog");
  return <CatalogLoading title={t("kohaSync.title")} description={t("kohaSync.intro")} label={t("ui.loading")} covers={false} />;
}
