import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Plus } from "lucide-react";

import { requireRouteAccess } from "@/lib/admin/route-guard";
import { articleSearchFilter, shortByline } from "@/lib/publications/admin-list";
import { createServiceClient } from "@/lib/supabase/server";
import { JournalPageHeader, LinkTabs } from "../journals/_components/PageParts";
import { PRIMARY } from "../journals/_components/styles";
import ArticleList, { type ArticleRow } from "./_components/ArticleList";

const PAGE_SIZE = 20;

const TYPES = ["article", "review", "account", "editorial"] as const;
const SORT_COLUMNS: Record<string, string> = {
  title: "title",
  views: "view_count",
  downloads: "download_count",
  created: "created_at",
};

type SP = Partial<Record<"q" | "page" | "status" | "type" | "sort" | "dir", string | string[]>>;

type Row = {
  id: string;
  slug: string;
  title: string;
  article_type: string;
  journal_id: string | null;
  journal_name: string | null;
  volume: string | null;
  issue_no: string | null;
  doi: string | null;
  publication_date: string | null;
  is_published: boolean;
  published_at: string | null;
  download_count: number | null;
  view_count: number | null;
  created_at: string;
  author_names: string | null;
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function AdminArticlesPage({ searchParams }: { searchParams: Promise<SP> }) {
  /* READ. The listing below reads every publication through the service
     client, so this is the whole access control for the route. */
  const { can } = await requireRouteAccess("publications.manage");

  const sp = await searchParams;
  const q = first(sp.q).trim().slice(0, 200);
  const status = ["live", "draft"].find((s) => s === first(sp.status)) ?? "";
  const type = TYPES.find((v) => v === first(sp.type)) ?? "";
  const sort = SORT_COLUMNS[first(sp.sort)] ? first(sp.sort) : "created";
  const dir = first(sp.dir) === "asc" ? "asc" : "desc";

  const [t, tj, locale] = await Promise.all([
    getTranslations("adminArticles"),
    getTranslations("adminJournals"),
    getLocale(),
  ]);
  const supabase = createServiceClient();

  /** What the search and the type leave, before the status: the numbers inside the status filter. */
  const counted = (published?: boolean) => {
    let query = supabase.from("publications_with_stats").select("id", { count: "exact", head: true });
    if (q) query = query.or(articleSearchFilter(q));
    if (type) query = query.eq("article_type", type);
    return published === undefined ? query : query.eq("is_published", published);
  };
  const [all, live, total] = await Promise.all([
    counted(),
    counted(true),
    supabase.from("publications").select("id", { count: "exact", head: true }),
  ]);
  const allCount = all.count ?? 0;
  const liveCount = live.count ?? 0;
  const totalItems = status === "live" ? liveCount : status === "draft" ? allCount - liveCount : allCount;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  // A page past the end (rows deleted since) shows the last one, not an error.
  const page = Math.min(Math.max(1, Math.trunc(Number(first(sp.page))) || 1), totalPages);

  let query = supabase
    .from("publications_with_stats")
    .select(
      "id, slug, title, article_type, journal_id, journal_name, volume, issue_no, doi, publication_date, is_published, published_at, download_count, view_count, created_at, author_names",
    );
  if (q) query = query.or(articleSearchFilter(q));
  if (type) query = query.eq("article_type", type);
  if (status) query = query.eq("is_published", status === "live");
  query = query.order(SORT_COLUMNS[sort], { ascending: dir === "asc" });
  if (sort !== "created") query = query.order("created_at", { ascending: false });
  const list = await query.order("id").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const failed = !!(all.error || live.error || list.error);

  const dateFmt = new Intl.DateTimeFormat(locale === "km" ? "km-KH-u-nu-latn" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Phnom_Penh",
  });
  const issueLine = (p: Row) => {
    const numbers = [p.volume && tj("volumeShort", { volume: p.volume }), p.issue_no && tj("numberShort", { number: p.issue_no })]
      .filter(Boolean)
      .join(locale === "km" ? " " : ", ");
    const year = p.publication_date?.slice(0, 4);
    return [numbers, year && (numbers ? `(${year})` : year)].filter(Boolean).join(" ");
  };
  const rows: ArticleRow[] = ((list.data ?? []) as unknown as Row[]).map((p) => {
    const { names, more } = shortByline(p.author_names);
    return {
      id: p.id,
      slug: p.slug,
      title: p.title,
      articleType: p.article_type,
      journalId: p.journal_id,
      journalName: p.journal_name,
      issueLine: issueLine(p),
      volume: p.volume,
      issueNo: p.issue_no,
      doi: p.doi,
      authorNames: p.author_names,
      byline: more > 0 ? t("authorsMore", { names, count: more }) : names,
      isPublished: p.is_published,
      dateLine: dateFmt.format(new Date((p.is_published && p.published_at) || p.created_at)),
      publishedAt: p.published_at,
      createdAt: p.created_at,
      viewCount: p.view_count ?? 0,
      downloadCount: p.download_count ?? 0,
    };
  });

  return (
    <div className="journal-page w-full space-y-5">
      <JournalPageHeader
        title={t("title")}
        description={t("subtitle")}
        actions={
          /* The create route requires write: a read-only viewer offered this
             button would land on a 403 for pressing the page's main button. */
          can("publications.create") ? (
            <Link href="/admin/publications/new" aria-label={t("newArticle")} className={PRIMARY}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span className="max-sm:hidden">{t("newArticle")}</span>
              <span className="sm:hidden">{tj("newShort")}</span>
            </Link>
          ) : null
        }
      />
      <LinkTabs
        label={t("title")}
        tabs={[
          { href: "/admin/publications", label: t("tabArticles"), count: total.count ?? undefined, current: true },
          { href: "/admin/publications/authors", label: t("tabAuthors"), current: false },
        ]}
      />
      {failed ? (
        <p role="alert" className="rounded-lg border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger-text">
          {t("errorLoad")}
        </p>
      ) : (
        <ArticleList
          rows={rows}
          filters={{ q, status, type }}
          sort={{ column: sort, dir }}
          counts={{ all: allCount, live: liveCount }}
          paging={{ page, totalPages, totalItems, pageSize: PAGE_SIZE }}
        />
      )}
    </div>
  );
}
