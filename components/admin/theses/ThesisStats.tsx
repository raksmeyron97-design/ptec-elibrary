import { useLocale, useTranslations } from "next-intl";
import Figures from "@/components/admin/content/Figures";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import type { ThesesSummary } from "@/lib/admin/theses-shared";

/** How much is read, and what still needs work. Each count of work opens the list it counts. */
export default function ThesisStats({ summary }: { summary: ThesesSummary }) {
  const t = useTranslations("adminTheses.stats");
  const nf = numberFormat(useLocale());
  return (
    <Figures
      figures={[
        { key: "views", label: t("views"), value: nf.format(summary.totalViews), note: t("downloadsNote", { count: nf.format(summary.totalDownloads) }) },
        { key: "review", label: t("pendingReview"), value: nf.format(summary.pendingReview), note: t("pendingReviewNote"), href: "/admin/theses?status=pending_review" },
        { key: "metadata", label: t("missingMetadata"), value: nf.format(summary.missingMetadata), note: t("missingMetadataNote"), href: "/admin/theses?metadataQuality=unfinished" },
        { key: "files", label: t("missingFiles"), value: nf.format(summary.missingFiles), note: t("missingFilesNote"), href: "/admin/theses?fileStatus=missing_pdf" },
      ]}
    />
  );
}
