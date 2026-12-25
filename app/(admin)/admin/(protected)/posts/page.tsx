import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Plus } from "lucide-react";
import { ErrorRetry } from "@/components/admin/content/ErrorRetry";
import { CanDo } from "@/components/admin/access/AdminCapabilities";
import { PageHeader, PageTabs } from "@/components/admin/kit";
import Pagination from "@/components/ui/core/Pagination";
import PostStats from "@/components/admin/posts/PostStats";
import PostFilters from "@/components/admin/posts/PostFilters";
import PostsListClient from "@/components/admin/posts/PostsListClient";
import { withUpdatedParams } from "@/lib/admin/posts-url";
import { getPosts, getPostsSummary, getPostAuthors } from "@/lib/admin/posts";
import { requireRouteAccess } from "@/lib/admin/route-guard";

const PAGE_SIZE = 20;

type SP = {
  q?: string;
  category?: string;
  status?: string;
  authorId?: string;
  dateRange?: string;
  dateFrom?: string;
  dateTo?: string;
  minViews?: string;
  maxViews?: string;
  sort?: string;
  page?: string;
};

export default async function AdminPostsPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  await requireRouteAccess("posts.manage");

  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? "1") || 1);

  const [t, postsResult, summary, authors] = await Promise.all([
    getTranslations("adminPosts"),
    getPosts({
      q: sp.q,
      category: sp.category,
      status: sp.status,
      authorId: sp.authorId,
      dateRange: (sp.dateRange as never) ?? "all",
      dateFrom: sp.dateFrom,
      dateTo: sp.dateTo,
      minViews: sp.minViews ? Number(sp.minViews) : undefined,
      maxViews: sp.maxViews ? Number(sp.maxViews) : undefined,
      sort: sp.sort,
      page,
      pageSize: PAGE_SIZE,
    }),
    getPostsSummary(),
    getPostAuthors(),
  ]);

  const totalPages = Math.max(1, Math.ceil(postsResult.total / PAGE_SIZE));
  const hasActiveFilters = Boolean(
    sp.q || sp.category || sp.status || sp.authorId || (sp.dateRange && sp.dateRange !== "all") || sp.minViews || sp.maxViews,
  );

  const params = new URLSearchParams(Object.entries(sp).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
  const tab = (key: string, label: string, count: number) => ({
    key,
    label,
    count,
    href: withUpdatedParams(params, { status: key === "all" ? null : key }),
  });

  return (
    <div className="adm-page">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          // The create route needs write; offering it to a read-only viewer
          // would only route them to a 403.
          <CanDo action="posts.create">
            <Link href="/admin/posts/new" className="ct-add">
              <Plus aria-hidden="true" />
              {t("toolbar.create")}
            </Link>
          </CanDo>
        }
      />

      <PostStats summary={summary} />

      <PageTabs
        label={t("filters.byStatus")}
        active={sp.status || "all"}
        tabs={[
          tab("all", t("tabs.all"), summary.total),
          tab("published", t("status.published"), summary.live),
          tab("draft", t("status.draft"), summary.drafts),
          tab("scheduled", t("status.scheduled"), summary.scheduled),
          tab("archived", t("status.archived"), summary.archived),
        ]}
      />

      <PostFilters
        value={{
          q: sp.q ?? "",
          category: sp.category ?? "",
          dateRange: sp.dateRange ?? "all",
          dateFrom: sp.dateFrom ?? "",
          dateTo: sp.dateTo ?? "",
          authorId: sp.authorId ?? "",
          minViews: sp.minViews ?? "",
          maxViews: sp.maxViews ?? "",
          sort: sp.sort ?? "newest",
        }}
        authors={authors}
      />

      {postsResult.error ? (
        <ErrorRetry title={t("states.loadFailed")} action={t("states.retry")} />
      ) : (
        <PostsListClient
          rows={postsResult.rows}
          hasAnyPostsAtAll={summary.total > 0}
          showing={
            <div className="ct-count">
              <span role="status">{t("toolbar.results", { count: postsResult.total })}</span>
              {hasActiveFilters && (
                <Link href="/admin/posts" scroll={false} className="adm-link">
                  {t("filters.clearFilters")}
                </Link>
              )}
            </div>
          }
        />
      )}

      <div className="ct-pages">
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalItems={postsResult.total}
          pageSize={PAGE_SIZE}
          searchParams={sp as Record<string, string | undefined>}
          basePath="/admin/posts"
        />
      </div>
    </div>
  );
}
