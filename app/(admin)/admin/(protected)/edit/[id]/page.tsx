/* eslint-disable @typescript-eslint/no-explicit-any */
// app/admin/edit/[id]/page.tsx
import { createServiceClient } from "@/lib/supabase/server";
import { isMissingColumn } from "@/lib/db/missing-column";
import { toBookFileAccess } from "@/lib/books/access";
import { readBookAudience } from "@/lib/books/audience";
import { institutionalAccessEnabled } from "@/lib/institutional/flag";
import { normalizeBookLanguage } from "@/lib/books/language";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import EditForm from "./_components/EditForm";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import "@/app/admin-bookform.css";

export default async function EditBookPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRouteAccess("books.edit");

  const { id } = await params;

  const supabase = createServiceClient();

  // Fetch the book with its author + category names.
  //
  // allow_download / download_disabled_reason (0131) are asked for separately
  // from the rest: a database that has not received the migration answers the
  // whole select with 42703, which would 404 the edit page for every book.
  // Missing => the column default (downloadable), same reading as everywhere.
  const BOOK_COLUMNS = `
      id, title, slug, description, language, published_at, created_at,
      department, isbn, publisher, pages, cover_url, tags, license, storage_folder,
      seo_title, seo_description, og_image,
      status, verified_at, verified_by, source_attribution,
      authors(name),
      categories(name),
      departments(name),
      book_files(file_url, file_size_kb, format)`;

  // audience_scope (0187) is one more step of the same ladder. Each step is
  // taken only when the database says a column is MISSING.
  const load = (columns: string) => supabase.from("books").select(columns).eq("id", id).maybeSingle();
  // The column list is built at runtime, so PostgREST's inferred row type
  // degenerates; the row is read field by field below as before.
  let read = await load(`${BOOK_COLUMNS}, allow_download, download_disabled_reason, file_access, audience_scope, publication_year_confirmed`);
  if (isMissingColumn(read.error)) read = await load(`${BOOK_COLUMNS}, allow_download, download_disabled_reason, file_access, audience_scope`);
  if (isMissingColumn(read.error)) read = await load(`${BOOK_COLUMNS}, allow_download, download_disabled_reason, file_access`);
  if (isMissingColumn(read.error)) read = await load(BOOK_COLUMNS);
  const book = read.data as any;

  if (!book) notFound();

  /*
    Who verified this record. A second query rather than a PostgREST embed:
    books has two FKs into profiles (verified_by, created_by), so an embed
    would have to name the constraint, and this page already runs a small
    fan-out of lookups.
  */
  let verifierName: string | null = null;
  if (book.verified_by) {
    const { data: verifier } = await supabase
      .from("profiles")
      .select("full_name, email")
      .eq("id", book.verified_by as string)
      .maybeSingle();
    verifierName = verifier?.full_name || verifier?.email || null;
  }

  // Fetch departments and categories for the searchable selects
  const [{ data: deptRows }, { data: catRows }] = await Promise.all([
    supabase.from("departments").select("name").order("name", { ascending: true }),
    supabase.from("categories").select("name").order("name", { ascending: true }),
  ]);
  const departments = (deptRows ?? []).map((d) => d.name);
  const categories  = (catRows  ?? []).map((c) => c.name);

  // book_files may come back as an array or a single embedded object
  // depending on how PostgREST infers the relation cardinality.
  const fileRows = Array.isArray(book.book_files) ? book.book_files : book.book_files ? [book.book_files] : [];
  const primaryFile = fileRows.find((f: any) => f?.file_url) ?? fileRows[0] ?? null;

  // Flatten relations for the form
  const initial = {
    id:         book.id as string,
    slug:       (book.slug as string) ?? "",
    title:      (book.title as string) ?? "",
    author:     ((book.authors as any)?.name as string) ?? "",
    category:   ((book.categories as any)?.name as string) ?? "",
    department: ((book.departments as any)?.name as string) ?? (book.department as string) ?? "Research",
    // Shown as the list words it ("en" is English); a save stores the same.
    language:   normalizeBookLanguage(book.language as string | null) ?? "English",
    isbn:       (book.isbn as string) ?? "",
    publisher:  (book.publisher as string) ?? "",
    year:       book.published_at
                  ? new Date(book.published_at as string).getUTCFullYear()
                  : null,
    yearConfirmed: book.publication_year_confirmed === true,
    createdYear: book.created_at ? new Date(book.created_at as string).getUTCFullYear() : null,
    pages:      (book.pages as number) ?? 1,
    summary:    (book.description as string) ?? "",
    tags:       Array.isArray(book.tags) ? (book.tags as string[]) : [],
    coverUrl: (book.cover_url as string | null) ?? null,
    // Where this book's files actually live (migration 0128). NEVER recompute
    // this from the title: the uid is random and the slug is truncated.
    storageFolder: (book.storage_folder as string | null) ?? null,
    license:  (book.license as string | null) ?? "",
    seoTitle:       (book.seo_title as string | null) ?? "",
    seoDescription: (book.seo_description as string | null) ?? "",
    ogImage:        (book.og_image as string | null) ?? "",
    // Presence, never the address: the form is a client component and the
    // raw storage URL is a permanent uncredentialed link to the PDF.
    hasFile:     Boolean(primaryFile?.file_url),
    fileSizeKb:  (primaryFile?.file_size_kb as number | null) ?? null,
    fileFormat:  (primaryFile?.format as string | null) ?? null,
    // Only an explicit false restricts — an absent column (pre-0131) is the
    // column's default, which is "downloadable".
    // file_access (0151) is authoritative. An absent column (pre-migration,
    // or a select that fell back) is read through the shared resolver rather
    // than defaulted here, so the form and the routes agree on what a row
    // with no policy means.
    fileAccess: toBookFileAccess((book as any).file_access),
    downloadDisabledReason: ((book as any).download_disabled_reason as string | null) ?? "",
    // 0187. Read through the shared reading, so an unknown value shows as
    // what it is rather than as "public".
    audienceScope: readBookAudience((book as any).audience_scope),
    status:            (book.status as string | null) ?? "draft",
    verifiedAt:        (book.verified_at as string | null) ?? null,
    verifierName,
    sourceAttribution: (book.source_attribution as string | null) ?? "",
  };

  /*
    Breadcrumb, heading, tabs, context sidebar and action bar all come from
    FormShell inside EditForm — the sidebar previews the form's own live state,
    so it cannot be assembled here. The route stays a data loader.

    The h1 used to be `sr-only`, so the page rendered with no visible heading at
    all: an admin arriving from a list of near-identical Khmer titles had to read
    the Title field to confirm which record they had opened. It is the real
    heading now, and it names the book.
  */
  const t = await getTranslations("adminEbooks.edit");

  return (
    <EditForm
      initial={initial}
      departments={departments}
      categories={categories}
      institutionalAccess={institutionalAccessEnabled()}
      pageTitle={initial.title.trim() || t("untitled")}
      pageDescription={t("description")}
    />
  );
}