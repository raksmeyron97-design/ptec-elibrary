import { getTranslations } from "next-intl/server";
import { PageTabs } from "@/components/admin/kit";
import { catalogReviewEnabled } from "@/lib/catalogs/review-flag";
import { kohaReadsPatrons } from "@/lib/koha/patron-server";
import ActiveTabInView from "./ActiveTabInView";

export type CatalogSection = "books" | "review" | "duplicates" | "koha" | "cards";

/**
 * The one row that joins the catalog's pages. A section that is switched off,
 * or that this person may not open, has no tab.
 */
export default async function CatalogTabs({ active, canCards }: { active: CatalogSection; canCards: boolean }) {
  const t = await getTranslations("adminCatalog.nav");
  const reviewOn = catalogReviewEnabled();
  const sections: { key: CatalogSection; href: string; on: boolean }[] = [
    { key: "books", href: "/admin/catalogs", on: true },
    { key: "review", href: "/admin/catalogs/review", on: reviewOn },
    { key: "duplicates", href: "/admin/catalogs/review/duplicates", on: reviewOn },
    { key: "koha", href: "/admin/catalogs/koha-sync", on: true },
    { key: "cards", href: "/admin/catalogs/library-cards", on: canCards && kohaReadsPatrons() },
  ];
  return (
    <ActiveTabInView active={active}>
      <PageTabs
        label={t("label")}
        active={active}
        tabs={sections
          .filter((s) => s.on || s.key === active)
          .map((s) => ({ key: s.key, href: s.href, label: t(s.key) }))}
      />
    </ActiveTabInView>
  );
}
