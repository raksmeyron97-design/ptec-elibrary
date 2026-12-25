import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader, PageTabs } from "@/components/admin/kit";
import BackTrail from "@/components/admin/insights/BackTrail";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import Pagination from "@/components/ui/core/Pagination";
import { Nothing } from "@/components/admin/insights/parts";
import DescriptionReviewRow from "@/components/admin/data-quality/DescriptionReviewRow";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { createServiceClient } from "@/lib/supabase/server";
import { pagedScan } from "@/lib/db/paged-scan";
import { clusterSizes, templateKey } from "@/lib/seo/description-template";
import { TEMPLATED_CLUSTER_MIN } from "@/lib/seo/description-gate";
import "@/app/admin-insights.css";

// The book description review queue (SEO Phase 5.2). Books whose description
// is missing or repeats a template, most-viewed first, each with its draft.
export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;
const VIEWS = ["templated", "drafts", "all"] as const;
type View = (typeof VIEWS)[number];

type BookRow = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  cover_url: string | null;
  language: string | null;
  view_count: number | null;
  description_status?: string | null;
  categories: { name: string | null } | null;
  authors: { name: string | null } | null;
};
type DraftRow = { book_id: string; draft_en: string | null; draft_km: string | null; source: string | null };

const BASE = "id, slug, title, description, cover_url, language, view_count, categories(name), authors(name)";

async function loadBooks() {
  const supabase = createServiceClient();
  const scan = (columns: string) =>
    pagedScan<BookRow>(
      (from, to) =>
        supabase.from("books").select(columns).eq("is_published", true).order("id", { ascending: true }).range(from, to),
      50_000,
    );
  // 0164's status first; the old projection as the retry, so the page opens
  // (with every book "no draft") before the migration has reached a database.
  let books = await scan(`${BASE}, description_status`);
  if (books.error) books = await scan(BASE);
  const drafts = await pagedScan<DraftRow>(
    (from, to) =>
      supabase.from("book_description_drafts").select("book_id, draft_en, draft_km, source").order("book_id", { ascending: true }).range(from, to),
    50_000,
  );
  return { books: books.data, drafts: drafts.error ? [] : drafts.data, complete: !books.error && !books.truncated };
}

const PAGE = "/admin/data-quality/descriptions";

export default async function DescriptionReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; page?: string }>;
}) {
  // The guard first: nothing is read for someone the registry refuses.
  await requireRouteAccess("books.descriptions");
  const [sp, t, tq, locale, { books, drafts, complete }] = await Promise.all([
    searchParams,
    getTranslations("adminDataQuality.descriptions"),
    getTranslations("adminDataQuality"),
    getLocale(),
    loadBooks(),
  ]);
  const view: View = (VIEWS as readonly string[]).includes(sp.view ?? "") ? (sp.view as View) : "templated";
  const page = Math.max(1, Number(sp.page) || 1);
  const draftsById = new Map(drafts.map((d) => [d.book_id, d]));
  const keyed = books.map((b) => ({
    b,
    key: templateKey(b.description, { title: b.title, subject: b.categories?.name, author: b.authors?.name }),
  }));
  const sizes = clusterSizes(keyed.map((k) => k.key));
  const inView = (v: View) =>
    keyed.filter(({ b, key }) => {
      if (v === "drafts") return b.description_status === "draft";
      if (v === "templated") {
        return b.description_status !== "approved" && (key === "empty" || (sizes.get(key) ?? 0) >= TEMPLATED_CLUSTER_MIN);
      }
      return true;
    });
  const nf = numberFormat(locale);
  const rows = inView(view).sort(
    (a, c) => (c.b.view_count ?? 0) - (a.b.view_count ?? 0) || a.b.id.localeCompare(c.b.id),
  );
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));

  return (
    <div className="adm-page ains">
      <PageHeader breadcrumb={<BackTrail href="/admin/data-quality" label={tq("title")} />} title={t("title")} description={t("subtitle")} />
      <PageTabs
        label={t("title")}
        active={view}
        format={(n) => nf.format(n)}
        tabs={VIEWS.map((v) => ({
          key: v,
          label: t(v === "templated" ? "tabTemplated" : v === "drafts" ? "tabDrafts" : "tabAll"),
          count: inView(v).length,
          href: `${PAGE}?view=${v}`,
        }))}
      />
      {!complete && (
        <p role="alert" className="ains-note ains-note--bad">
          {t("errorFailed")}
        </p>
      )}
      {pageRows.length === 0 ? (
        <Nothing title={t("empty")} />
      ) : (
        <ul className="ains-review">
          {pageRows.map(({ b, key }) => {
            const draft = draftsById.get(b.id);
            return (
              <li key={b.id}>
                <DescriptionReviewRow
                  bookId={b.id}
                  slug={b.slug}
                  title={b.title}
                  coverUrl={b.cover_url}
                  views={b.view_count ?? 0}
                  sameTemplate={key === "empty" ? 0 : Math.max(0, (sizes.get(key) ?? 1) - 1)}
                  description={b.description}
                  status={(b.description_status as "none" | "draft" | "approved" | null) ?? "none"}
                  draftEn={draft?.draft_en ?? ""}
                  draftKm={draft?.draft_km ?? ""}
                  draftSource={draft?.source ?? null}
                />
              </li>
            );
          })}
        </ul>
      )}
      {totalPages > 1 && (
        <div className="ains-pager">
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={rows.length}
            pageSize={PAGE_SIZE}
            searchParams={{ view }}
            basePath={PAGE}
          />
        </div>
      )}
    </div>
  );
}
