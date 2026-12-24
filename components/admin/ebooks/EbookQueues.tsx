import { useLocale, useTranslations } from "next-intl";
import ViewLinks from "@/components/admin/ebooks/ViewLinks";
import type { EbooksSummary } from "@/lib/admin/ebooks-shared";
import { ebooksFilterUrl } from "@/lib/admin/ebooks-url";

type Params = Record<string, string | undefined>;

/**
 * The queues of the collection, as links into its own filters. "Unverified
 * live" matters most: each of those shows readers the "not yet verified by
 * library staff" warning.
 */
export default function EbookQueues({ summary, params }: { summary: EbooksSummary; params: Params }) {
  const t = useTranslations("adminEbooks.stats");
  const locale = useLocale();

  const queues: { key: string; count: number; filter: Record<string, string>; waiting?: boolean }[] = [
    { key: "needsReview", count: summary.pendingReview, filter: { status: "pending_review" }, waiting: true },
    { key: "unverifiedLive", count: summary.unverifiedLive, filter: { status: "published", verification: "unverified" }, waiting: true },
    { key: "missingCovers", count: summary.missingCovers, filter: { coverStatus: "missing_cover" }, waiting: true },
    { key: "missingPdfs", count: summary.missingPdfs, filter: { fileStatus: "missing_pdf" }, waiting: true },
    { key: "brokenFiles", count: summary.brokenFiles, filter: { fileStatus: "broken_file" }, waiting: true },
    { key: "weakMetadata", count: summary.missingMetadata, filter: { quality: "incomplete" }, waiting: true },
    { key: "drafts", count: summary.drafts, filter: { status: "draft" } },
    { key: "featured", count: summary.featured, filter: { featured: "featured" } },
    { key: "archivedLabel", count: summary.archived, filter: { status: "archived" } },
  ];

  // A queue is the open one when its filters are exactly the page's filters.
  const applied = Object.entries(params).filter(([key, value]) => value && value !== "all" && !["page", "sort"].includes(key));

  return (
    <ViewLinks
      label={t("breakdown")}
      locale={locale}
      links={queues.map(({ key, count, filter, waiting }) => ({
        key,
        label: t(key),
        count,
        waiting,
        href: ebooksFilterUrl(filter),
        active: applied.length === Object.keys(filter).length && applied.every(([name, value]) => filter[name] === value),
      }))}
    />
  );
}
