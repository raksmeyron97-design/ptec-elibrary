import { useTranslations } from "next-intl";
import CatalogLoading from "./_components/CatalogLoading";

export default function Loading() {
  const t = useTranslations("adminCatalog");
  return <CatalogLoading title={t("list.title")} description={t("list.description")} label={t("ui.loading")} />;
}
