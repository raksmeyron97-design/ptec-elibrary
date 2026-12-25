import "@/app/admin-ebooks.css";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/admin/kit";
import Pagination from "@/components/ui/core/Pagination";
import EbookActiveFilters from "@/components/admin/ebooks/EbookActiveFilters";
import EbookFigures from "@/components/admin/ebooks/EbookFigures";
import EbookFilters from "@/components/admin/ebooks/EbookFilters";
import EbookQueues from "@/components/admin/ebooks/EbookQueues";
import EbookToolbar from "@/components/admin/ebooks/EbookToolbar";
import EbooksListClient from "@/components/admin/ebooks/EbooksListClient";
import EbookErrorState from "@/components/admin/ebooks/states/EbookErrorState";
import BooksBreadcrumb from "@/components/admin/ebooks/BooksBreadcrumb";
import BooksWorkspaceNav from "@/components/admin/ebooks/BooksWorkspaceNav";
import { getEbooks, getEbooksSummary, getEbookFilterOptions } from "@/lib/admin/ebooks";
import { toEbookListClientRow } from "@/lib/admin/ebooks-shared";
import { EBOOKS_BASE_PATH, EBOOKS_UPLOAD_PATH } from "@/lib/admin/ebooks-url";

import { requireRouteAccess } from "@/lib/admin/route-guard";

const PAGE_SIZE = 20;

type SP = {
  q?: string;
  status?: string;
  dept?: string;
  category?: string;
  year?: string;
  language?: string;
  fileStatus?: string;
  coverStatus?: string;
  quality?: string;
  verification?: string;
  featured?: string;
  sort?: string;
  page?: string;
};

/**
 * The collection: the band with its one action, the four numbers, the section
 * tabs, the queues, then the filters and the books themselves.
 */
export default async function BooksPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  /* READ. The workspace reads the whole collection through the service client,
     which bypasses RLS — so this guard is the only thing standing between
     `books: none` and every record. It used to be nothing at all: the route
     inherited the panel's role check and the sidebar hid the link, which a
     typed URL walks straight past.

     `can` comes back from the same resolution, so deciding what to render costs
     no second round-trip and cannot disagree with what the actions enforce. */
  const { can } = await requireRouteAccess("books.manage");
  const canWrite = can("books.create");

  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page ?? "1") || 1);

  const [t, ebooksResult, summary, filterOptions] = await Promise.all([
    getTranslations("adminEbooks"),
    getEbooks({
      q: sp.q,
      status: sp.status,
      dept: sp.dept,
      category: sp.category,
      year: sp.year,
      language: sp.language,
      fileStatus: sp.fileStatus,
      coverStatus: sp.coverStatus,
      quality: sp.quality,
      verification: sp.verification,
      featured: sp.featured,
      sort: sp.sort,
      page,
      pageSize: PAGE_SIZE,
    }),
    getEbooksSummary(),
    getEbookFilterOptions(),
  ]);

  const totalPages = Math.max(1, Math.ceil(ebooksResult.total / PAGE_SIZE));
  const filtersValue = {
    status: sp.status ?? "",
    dept: sp.dept ?? "",
    category: sp.category ?? "",
    year: sp.year ?? "",
    language: sp.language ?? "",
    fileStatus: sp.fileStatus ?? "",
    coverStatus: sp.coverStatus ?? "",
    quality: sp.quality ?? "",
    verification: sp.verification ?? "",
    featured: sp.featured ?? "",
    sort: sp.sort ?? "newest",
  };

  return (
    <div className="adm-page ebk">
      <PageHeader
        breadcrumb={<BooksBreadcrumb />}
        title={t("title")}
        description={t("description")}
        actions={
          canWrite && (
            <Link href={EBOOKS_UPLOAD_PATH} className="adm-btn bg-brand">
              <Plus aria-hidden="true" />
              {t("toolbar.upload")}
            </Link>
          )
        }
      />
      <EbookFigures summary={summary} />
      <BooksWorkspaceNav current="manage" featuredCount={summary.featured} />
      <EbookQueues summary={summary} params={sp} />
      <EbookToolbar>
        <EbookFilters value={filtersValue} options={filterOptions} />
      </EbookToolbar>

      {/* A failed read, an empty collection and "nothing matches" are three
          different answers. EbooksListClient gives the last two. */}
      {ebooksResult.error ? (
        <EbookErrorState />
      ) : (
        <EbooksListClient
          // `fileUrl` is a permanent, unlogged link to the PDF (see
          // lib/books/storage-url-exposure.test.ts). The server needs it for
          // the file filters and the browser for nothing, so it is stripped.
          rows={ebooksResult.rows.map(toEbookListClientRow)}
          departments={filterOptions.departments}
          hasAnyEbooksAtAll={summary.total > 0}
          canUpload={canWrite}
          canWrite={canWrite}
          // The whole shelf, not the featured rows on this page: the dialog
          // tells the librarian which position the book will take.
          featuredCount={summary.featured}
          showing={<EbookActiveFilters total={ebooksResult.total} value={filtersValue} options={filterOptions} />}
        />
      )}

      <div className="ebk-pages">
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          totalItems={ebooksResult.total}
          pageSize={PAGE_SIZE}
          searchParams={sp as Record<string, string | undefined>}
          basePath={EBOOKS_BASE_PATH}
        />
      </div>
    </div>
  );
}
