import { useTranslations } from "next-intl";
import StatCard from "@/components/admin/dashboard/StatCard";
import type { ThesesSummary } from "@/lib/admin/theses-shared";

/**
 * Four primary metrics for the Manage Theses page.
 *
 * This was eight tinted cards. Two of them — Views and Downloads — were
 * repository-wide totals sitting above a table whose own Stats column carries
 * the per-thesis figures, so the number a librarian could act on and the
 * number they were shown were never the same one; they now live only in the
 * row. Drafts and Missing files were dropped from the strip rather than the
 * product: both are still one click away as filter chips on the rows they
 * describe, and `?status=draft` / `?fileStatus=missing_pdf` still work.
 *
 * The four that stay are the ones that answer "is there work to do?" — the
 * size of the collection, how much of it is live, what is waiting on a
 * reviewer, and what would embarrass us if it went live as-is.
 */
export default function ThesisStats({ summary }: { summary: ThesesSummary }) {
  const t = useTranslations("adminTheses.stats");
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard
        title={t("total")}
        value={summary.total}
        href="/admin/theses"
      />
      <StatCard
        title={t("published")}
        value={summary.published}
        href="/admin/theses?status=published"
      />
      <StatCard
        title={t("pendingReview")}
        value={summary.pendingReview}
        href="/admin/theses?status=pending_review"
      />
      <StatCard
        title={t("missingMetadata")}
        value={summary.missingMetadata}
        href="/admin/theses?metadataQuality=incomplete"
      />
    </div>
  );
}
