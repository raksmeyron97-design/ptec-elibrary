import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ExternalLink, Plus } from "lucide-react";
import { adminGetPaths, adminGetPathStats } from "@/app/actions/learning-paths";
import Figures from "@/components/admin/content/Figures";
import { dayTime } from "@/components/admin/content/dates";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { PageHeader } from "@/components/admin/kit";
import PathsAdminClient from "./_components/PathsAdminClient";
import { requireRouteAccess } from "@/lib/admin/route-guard";

export const dynamic = "force-dynamic";

export default async function AdminPathsPage() {
  /* READ. Building and editing a path is a separate write route. */
  const { can } = await requireRouteAccess("paths.manage");
  const canCreate = can("paths.create");

  const [t, locale, paths, stats] = await Promise.all([
    getTranslations("adminPaths"),
    getLocale(),
    adminGetPaths(),
    adminGetPathStats(),
  ]);
  const nf = numberFormat(locale);
  const next = paths
    .filter((path) => path.status === "scheduled" && path.scheduled_at)
    .map((path) => path.scheduled_at as string)
    .sort()[0];

  return (
    <div className="adm-page">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <>
            {canCreate && (
              <Link href="/admin/paths/create" className="ct-add">
                <Plus aria-hidden="true" /> {t("newPath")}
              </Link>
            )}
            <Link href="/paths" target="_blank" className="ct-band-link">
              <ExternalLink aria-hidden="true" /> {t("viewPublic")}
            </Link>
          </>
        }
      />

      <Figures
        figures={[
          { key: "total", label: t("metrics.total"), value: nf.format(stats.total), note: t("metrics.archivedCount", { count: stats.archived }) },
          { key: "published", label: t("metrics.published"), value: nf.format(stats.published), note: t("metrics.featuredCount", { count: stats.featured }) },
          {
            key: "waiting",
            label: t("metrics.drafts"),
            value: nf.format(stats.draft + stats.scheduled),
            note: next ? t("metrics.next", { date: dayTime(next, locale) }) : t("metrics.noneScheduled"),
          },
          {
            key: "learners",
            label: t("metrics.activeLearners"),
            value: nf.format(stats.activeLearners),
            note: stats.mostStarted ? t("metrics.mostStarted", { title: stats.mostStarted.title, count: stats.mostStarted.count }) : null,
          },
        ]}
      />

      <PathsAdminClient paths={paths} canCreate={canCreate} />
    </div>
  );
}
