import { useLocale, useTranslations } from "next-intl";
import Figures from "@/components/admin/content/Figures";
import { dayTime } from "@/components/admin/content/dates";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import type { PostsSummary } from "@/lib/admin/posts-shared";

/** The four figures above the Manage Posts list. */
export default function PostStats({ summary }: { summary: PostsSummary }) {
  const t = useTranslations("adminPosts.stats");
  const locale = useLocale();
  const nf = numberFormat(locale);
  return (
    <Figures
      figures={[
        { key: "total", label: t("total"), value: nf.format(summary.total), note: t("archived", { count: summary.archived }) },
        { key: "live", label: t("live"), value: nf.format(summary.live), note: t("liveNote") },
        {
          key: "waiting",
          label: t("waiting"),
          value: nf.format(summary.drafts + summary.scheduled),
          note: summary.nextScheduledAt ? t("next", { date: dayTime(summary.nextScheduledAt, locale) }) : t("noneScheduled"),
        },
        { key: "views", label: t("totalViews"), value: nf.format(summary.totalViews), note: t("top", { views: nf.format(summary.topViews) }) },
      ]}
    />
  );
}
