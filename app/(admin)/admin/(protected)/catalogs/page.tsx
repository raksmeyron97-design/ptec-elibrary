// app/admin/catalogs/page.tsx
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { createServiceClient } from "@/lib/supabase/server";
import { computeCopyStats, CATALOG_SCAN_CAP } from "@/lib/catalog";
import { pagedScan } from "@/lib/db/paged-scan";
import { EmptyState, PageHeader } from "@/components/admin/kit";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import Pagination from "@/components/ui/core/Pagination";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { kohaOwnsLinkedRecords } from "@/lib/koha/catalog-writes";
import { catalogReviewEnabled } from "@/lib/catalogs/review-flag";
import { loadReviewRows, openTaskCounts } from "@/lib/catalogs/review-server";
import { reviewCounts, reviewQueueOf } from "@/lib/catalogs/review";
import AdminCatalogToolbar from "./_components/AdminCatalogToolbar";
import CatalogStats from "./_components/CatalogStats";
import CatalogTable from "./_components/CatalogTable";
import CatalogTabs from "./_components/CatalogTabs";
import CopiesHost from "./_components/copies/CopiesHost";
import ReviewOverview from "./_components/ReviewOverview";
import { loadCatalogPage, PAGE_SIZE, readFilters, type CatalogListParams, type Need } from "./_components/list-query";
import CsvImportWizard from "./import/CsvImportWizard";

export const dynamic = "force-dynamic";

const unique = (values: (string | null)[]) => [...new Set(values.filter(Boolean) as string[])].sort();

export default async function AdminCatalogsPage({ searchParams }: { searchParams?: Promise<CatalogListParams> }) {
  /* READ — the physical collection is browsable by anyone with `catalog: read`.
     Creating, importing and editing are separate write routes. It reads through
     the service client, so this guard is the whole access control of the page. */
  const { can } = await requireRouteAccess("catalog.manage");
  const canCreate = can("catalog.create");
  const kohaOn = kohaOwnsLinkedRecords();

  const sp = (await searchParams) ?? {};
  const supabase = createServiceClient();
  const filters = readFilters(sp);
  const page = Math.max(1, Number(sp.page ?? "1") || 1);
  const { books, count: totalItems } = await loadCatalogPage(supabase, filters, page);

  // ── Meta query: stats + filter options over the WHOLE collection ──
  // Paged: a one-shot select is clipped at 1,000 records, so every figure
  // below described an arbitrary 1,000 once the PMB import landed. A read that
  // fails or is cut short renders "—", never a count of what it happened to get.
  const metaScan = await pagedScan<{
    id: string;
    title: string | null;
    author: string | null;
    language: string | null;
    category: string | null;
    department: string | null;
    ddc: string | null;
    shelf_location: string | null;
    publisher: string | null;
    description: string | null;
    is_active: boolean;
    isbn: string | null;
    year: number | null;
    cover_url: string | null;
    catalog_copies: { status: string | null; shelf_location: string | null }[];
  }>(
    (from, to) =>
      supabase
        .from("catalog_books")
        // The review's task fields ride on the same scan (no second read): the
        // overview's work figures and the Review column are derived from it.
        .select("id, title, author, language, category, department, ddc, shelf_location, publisher, description, is_active, isbn, year, cover_url, catalog_copies(status, shelf_location)")
        .order("id", { ascending: true })
        .range(from, to),
    CATALOG_SCAN_CAP,
  );
  const metaUnavailable = Boolean(metaScan.error) || metaScan.truncated;
  if (metaScan.error) console.error("[admin/catalogs] collection stats read failed:", metaScan.error.message);
  const meta = metaUnavailable ? [] : metaScan.data;

  const listed = meta.filter((m) => m.is_active);
  const stats = listed.map((m) => computeCopyStats(m.catalog_copies));
  const sum = (pick: (s: (typeof stats)[number]) => number) => stats.reduce((n, s) => n + pick(s), 0);
  const copies = sum((s) => s.total);
  const available = sum((s) => s.available);
  const unlisted = meta.length - listed.length;

  // Librarian review (docs/CATALOG-REVIEW.md), behind CATALOG_REVIEW. The
  // per-language counts come from the scan above plus the review rows — no
  // second read of the catalogue. Unknown renders as unknown, never as zero.
  const reviewOn = catalogReviewEnabled();
  const reviewRows = reviewOn && !metaUnavailable ? await loadReviewRows(supabase) : null;
  const review = reviewRows?.ok ? reviewCounts(meta, reviewRows.rows) : null;
  const work = reviewRows?.ok ? openTaskCounts(meta, reviewRows.rows) : null;

  const tl = await getTranslations("adminCatalog.list");
  const tu = await getTranslations("adminCatalog.ui");
  const locale = await getLocale();
  const nf = numberFormat(locale);
  const figure = (n: number) => (metaUnavailable ? null : nf.format(n));

  // These count the whole collection, unlisted records included, because that
  // is what the list they open shows.
  const every = meta.map((m) => ({ book: m, copies: computeCopyStats(m.catalog_copies) }));
  const attention: { key: Need | "cover" | "unlisted"; value: number; href: string }[] = [
    { key: "nocopy" as const, value: every.filter((e) => e.copies.total === 0).length, href: "?need=nocopy" },
    { key: "copies" as const, value: every.filter((e) => e.copies.unavailable > 0).length, href: "?need=copies" },
    { key: "meta" as const, value: meta.filter((m) => m.isbn === null || m.year === null || m.category === null).length, href: "?need=meta" },
    { key: "nolang" as const, value: meta.filter((m) => !reviewQueueOf(m.language)).length, href: "?need=nolang" },
    { key: "cover" as const, value: meta.filter((m) => m.cover_url === null).length, href: "?cover=missing" },
    { key: "unlisted" as const, value: unlisted, href: "?status=deleted" },
  ].filter((a) => a.value > 0);
  const activeNeed =
    filters.need || (filters.cover === "missing" ? "cover" : filters.status === "deleted" ? "unlisted" : "");

  const filtered = !!(filters.q || filters.cat || filters.dept || filters.status || filters.cover || filters.need);
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const from = (page - 1) * PAGE_SIZE + 1;

  return (
    <div className="adm-page cat">
      {/* CSV import and "Add book" both end in `catalog: write` actions. */}
      <PageHeader
        title={tl("title")}
        description={tl("description")}
        actions={
          canCreate && (
            <>
              <CsvImportWizard />
              <Link href="/admin/catalogs/add" className="adm-btn bg-brand">{tl("addBook")}</Link>
            </>
          )
        }
      />
      <CatalogStats
        label={tl("stats.label")}
        unknown={tu("unknown")}
        items={[
          { label: tl("stats.books"), value: figure(listed.length), note: tl("stats.unlisted", { n: nf.format(unlisted) }) },
          {
            label: tl("stats.copies"),
            value: figure(copies),
            note: tl("stats.perBook", { n: nf.format(listed.length ? Math.round((copies / listed.length) * 10) / 10 : 0) }),
          },
          {
            label: tl("stats.available"),
            value: figure(available),
            note: tl("stats.availableShare", { n: nf.format(copies ? Math.round((available / copies) * 100) : 0) }),
          },
          {
            label: tl("stats.onLoan"),
            value: figure(sum((s) => s.onLoan + s.reserved)),
            note: tl("stats.problem", { n: nf.format(sum((s) => s.unavailable)) }),
          },
        ]}
      />
      <CatalogTabs active="books" canCards={canCreate} />
      {metaUnavailable && <p role="status" className="cat-hint adm-word--wait">{tl("stats.failed")}</p>}

      {reviewOn && <ReviewOverview counts={review} tasks={work?.counts ?? null} />}

      {attention.length > 0 && (
        <nav className="cat-attention" aria-label={tl("attention.label")}>
          {attention.map((a) => (
            <Link
              key={a.key}
              href={activeNeed === a.key ? "/admin/catalogs" : `/admin/catalogs${a.href}`}
              scroll={false}
              aria-current={activeNeed === a.key ? "true" : undefined}
            >
              {tl(`attention.${a.key}`)} <b>{nf.format(a.value)}</b>
            </Link>
          ))}
        </nav>
      )}

      <AdminCatalogToolbar
        categories={unique(meta.map((m) => m.category))}
        departments={unique(meta.map((m) => m.department))}
        filters={filters}
        count={tl("count", { count: totalItems, n: nf.format(totalItems) })}
      />

      {books.length === 0 ? (
        <EmptyState
          title={filtered ? tl("emptyTitle") : tl("blankTitle")}
          description={filtered ? tl("emptyBody") : tl("blankBody")}
        />
      ) : (
        <CopiesHost>
          <CatalogTable
            books={books}
            review={work && reviewRows?.ok ? { rows: reviewRows.rows, tasksById: work.tasksById } : null}
            kohaOn={kohaOn}
          />
        </CopiesHost>
      )}

      <div className="cat-pages">
        <Pagination
          variant="bar"
          currentPage={page}
          totalPages={totalPages}
          totalItems={totalItems}
          pageSize={PAGE_SIZE}
          searchParams={sp as Record<string, string | undefined>}
          basePath="/admin/catalogs"
          formatNumber={(n) => nf.format(n)}
          summary={tu("range", { from: nf.format(from), to: nf.format(Math.min(totalItems, from + PAGE_SIZE - 1)), total: nf.format(totalItems) })}
        />
      </div>
    </div>
  );
}
