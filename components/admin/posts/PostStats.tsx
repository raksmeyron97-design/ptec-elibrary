import { useTranslations } from "next-intl";
import StatCard from "@/components/admin/dashboard/StatCard";
import type { PostsSummary } from "@/lib/admin/posts-shared";

/** The five figures above the Manage Posts list. */
export default function PostStats({ summary }: { summary: PostsSummary }) {
  const t = useTranslations("adminPosts.stats");
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <StatCard
        title={t("total")}
        value={summary.total}
        href="/admin/posts"
      />
      <StatCard
        title={t("live")}
        value={summary.live}
        href="/admin/posts?status=published"
      />
      <StatCard
        title={t("drafts")}
        value={summary.drafts}
        href="/admin/posts?status=draft"
      />
      <StatCard
        title={t("scheduled")}
        value={summary.scheduled}
        href="/admin/posts?status=scheduled"
      />
      <StatCard
        title={t("totalViews")}
        value={summary.totalViews.toLocaleString()}
      />
    </div>
  );
}
