import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { formatFileSize, type EbooksSummary } from "@/lib/admin/ebooks-shared";
import { EBOOKS_BASE_PATH, ebooksFilterUrl } from "@/lib/admin/ebooks-url";

/** The four numbers of the collection. The first two open the list behind them. */
export default function EbookFigures({ summary }: { summary: EbooksSummary }) {
  const t = useTranslations("adminEbooks.stats");
  const nf = numberFormat(useLocale());

  const figures = [
    {
      key: "total",
      value: nf.format(summary.total),
      note: summary.archived > 0 ? t("archived", { count: summary.archived }) : null,
      href: EBOOKS_BASE_PATH,
    },
    {
      key: "live",
      value: nf.format(summary.live),
      note: summary.unverifiedLive > 0 ? t("unverifiedSub", { count: summary.unverifiedLive }) : null,
      href: ebooksFilterUrl({ status: "published" }),
    },
    {
      key: "downloads",
      value: nf.format(summary.totalDownloads),
      note: summary.totalViews > 0 ? t("views", { count: summary.totalViews }) : null,
    },
    { key: "storage", value: formatFileSize(summary.storageKb), note: t("storageNote") },
  ];

  return (
    <dl className="ebk-figures">
      {figures.map((figure) => (
        <div key={figure.key}>
          <dt>{figure.href ? <Link href={figure.href}>{t(figure.key)}</Link> : t(figure.key)}</dt>
          <dd>{figure.value}</dd>
          {figure.note && <dd className="adm-meta">{figure.note}</dd>}
        </div>
      ))}
    </dl>
  );
}
