import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import {
  EBOOKS_BASE_PATH,
  EBOOKS_DUPLICATES_PATH,
  EBOOKS_FEATURED_PATH,
  EBOOKS_RETIRED_URLS_PATH,
  EBOOKS_UPLOAD_PATH,
} from "@/lib/admin/ebooks-url";
import { countDuplicateGroups, countFeaturedBooks, countPendingRetiredUrls } from "@/lib/admin/books-nav-counts";
import { canRoute } from "@/lib/admin/route-guard";
import RevealCurrent from "@/components/admin/ebooks/RevealCurrent";

export type BooksWorkspace = "manage" | "upload" | "featured" | "duplicates" | "retiredUrls";

/**
 * The section tabs that make the book pages read as one place. Put it directly
 * after the page header: the tabs stick to the top while the page scrolls.
 *
 * Each tab is a real page, so these are links and not a `tablist`. The set of
 * tabs is the set of pages the viewer may open, asked of the route registry
 * (`canRoute`), never taken from a prop a call site could get wrong.
 *
 * A page that already has a count passes it; the rest are read here, and only
 * for tabs the viewer can see.
 */
export default async function BooksWorkspaceNav({
  current,
  duplicateCount,
  featuredCount,
  retiredUrlCount,
}: {
  current: BooksWorkspace;
  duplicateCount?: number;
  featuredCount?: number;
  retiredUrlCount?: number;
}) {
  const [t, locale, canUpload, canCurate, canSweepDuplicates, canDecideRetiredUrls] = await Promise.all([
    getTranslations("adminEbooks.workspace"),
    getLocale(),
    canRoute("books.upload"),
    canRoute("books.featured"),
    canRoute("books.duplicates"),
    canRoute("books.retiredUrls"),
  ]);
  const [featured, duplicates, retired] = await Promise.all([
    canCurate ? (featuredCount ?? countFeaturedBooks()) : null,
    canSweepDuplicates ? (duplicateCount ?? countDuplicateGroups()) : null,
    canDecideRetiredUrls ? (retiredUrlCount ?? countPendingRetiredUrls()) : null,
  ]);

  const items: { key: BooksWorkspace; href: string; show: boolean; count?: number | null }[] = [
    { key: "manage", href: EBOOKS_BASE_PATH, show: true },
    { key: "upload", href: EBOOKS_UPLOAD_PATH, show: canUpload },
    { key: "featured", href: EBOOKS_FEATURED_PATH, show: canCurate, count: featured },
    { key: "duplicates", href: EBOOKS_DUPLICATES_PATH, show: canSweepDuplicates, count: duplicates },
    { key: "retiredUrls", href: EBOOKS_RETIRED_URLS_PATH, show: canDecideRetiredUrls, count: retired },
  ];

  return (
    <nav aria-label={t("label")} className="adm-tabs">
      {items
        .filter((item) => item.show)
        .map((item) => (
          <Link key={item.key} href={item.href} className="adm-tab" aria-current={item.key === current ? "page" : undefined}>
            {t(item.key)}
            {item.count ? <span>{numberFormat(locale).format(item.count)}</span> : null}
          </Link>
        ))}
      <RevealCurrent />
    </nav>
  );
}
