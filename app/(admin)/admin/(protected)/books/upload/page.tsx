import { getTranslations } from "next-intl/server";
import { createServiceClient } from "@/lib/supabase/server";

import { PageHeader } from "@/components/admin/kit";
import BooksBreadcrumb from "@/components/admin/ebooks/BooksBreadcrumb";
import BooksWorkspaceNav from "@/components/admin/ebooks/BooksWorkspaceNav";
import UploadPageClient from "./_components/UploadPageClient";
import type { RecentBook } from "./_components/single/UploadAside";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import "@/app/admin-bookform.css";

/**
 * The creation workflow.
 *
 * The page owns identity and context (header, workspace nav, recent uploads);
 * the client component owns the single/bulk switch and the forms. The guard is
 * explicit here rather than inherited: every other write surface in the
 * workspace states its own permission, and `/api/admin/upload` plus
 * `saveBookRecord` re-check server-side regardless — this one only decides
 * whether the page renders at all.
 */
export default async function BooksUploadPage({
  searchParams,
}: {
  searchParams: Promise<{ title?: string }>;
}) {
  await requireRouteAccess("books.upload");

  const supabase = createServiceClient();
  // "Add book from search gap" prefill (dashboard collection opportunities).
  const rawTitle = (await searchParams).title;
  const initialTitle = typeof rawTitle === "string" ? rawTitle.trim().slice(0, 200) : "";

  const [{ data: recentBooks }, t] = await Promise.all([
    supabase
      .from("books")
      .select(`id, title, slug, cover_url, published_at, created_at, authors(name), book_files(file_size_kb)`)
      // Most recently *uploaded* — published_at is NULL for undated imports.
      .order("created_at", { ascending: false })
      .limit(5),
    getTranslations("adminUpload"),
  ]);

  return (
    <div className="adm-page af-shell">
      <PageHeader
        breadcrumb={<BooksBreadcrumb current={t("title")} />}
        title={t("title")}
        description={t("description")}
      />

      <BooksWorkspaceNav current="upload" />

      <UploadPageClient recentBooks={(recentBooks ?? []) as unknown as RecentBook[]} initialTitle={initialTitle} />
    </div>
  );
}
