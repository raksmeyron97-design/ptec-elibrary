/* eslint-disable @typescript-eslint/no-explicit-any */
import { Suspense, cache, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import NextLink from "next/link";
import { notFound } from "next/navigation";
import { BookOpen, ShieldCheck } from "lucide-react";
import Icon from "@/components/ui/core/Icon";
import PDFReaderLauncher from "@/components/ui/reader/PDFReaderLauncher";
import { resolveBookAccess, audienceNotice } from "@/lib/books/audience";
import { institutionalAccessEnabled } from "@/lib/institutional/flag";
import { getMembershipViewer } from "@/lib/institutional/membership-server";
import { isMissingColumn } from "@/lib/db/missing-column";
import BookViewPing from "@/components/ui/books/BookViewPing";
import PDFCover from "@/components/ui/reader/PDFCover";
import BookCover from "@/components/ui/books/BookCover";
import RatingStars from "@/components/ui/reviews/RatingStars";
import ReviewForm from "@/components/ui/reviews/ReviewForm";
import ReviewList from "@/components/ui/reviews/ReviewList";
import SaveButton from "@/components/ui/pwa/SaveButton";
import OfflineSaveButton from "@/components/ui/pwa/OfflineSaveButton";
import PhysicalCopiesList from "@/components/ui/books/PhysicalCopiesList";
import BookLearningPaths from "@/components/seo/BookLearningPaths";
import { type Book, mapRowToBook } from "@/lib/books";
import { getPublicResourceContributors } from "@/lib/resources/public-contributors";
import { contributorNames, viewsFromLegacy } from "@/lib/resources/contributor-view";
import { decodeSlugParam } from "@/lib/slug";

import { createServiceClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth/session";
import { getReadingProgress } from "@/app/actions/reading-progress";
import { getBookNote } from "@/app/actions/book-notes";
import { getListsContainingBook } from "@/app/actions/reading-lists";
import { getReviews, getUserReview } from "@/app/actions/reviews";
import { isBookSaved } from "@/app/actions/saved-books";
import { isSubscribed } from "@/app/actions/subscriptions";
import SubscribeButton from "@/components/ui/books/SubscribeButton";
import { getTranslations, getLocale } from "next-intl/server";
import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import PageJsonLd from "@/components/seo/PageJsonLd";
import { buildBookMetadata, bookCanonicalUrl, bookJsonLd, type BookSeoInput } from "@/lib/seo/book-seo";
import { pdfTitleSuffixEnabled } from "@/lib/seo/seo-flags";
import ResourceConnections from "@/components/seo/ResourceConnections";
import BookTopics from "@/components/ui/books/BookTopics";
import { hubLinkLabel, resolveAuthorLinks, resolveSubjectLinks } from "@/lib/resources/connections";
import RelatedBooks from "@/components/ui/books/RelatedBooks";
import MobileReadDock, { AskAboutBookButton } from "@/components/ui/books/MobileReadDock";
import CiteBook from "@/components/ui/books/CiteBook";
import BookNotes from "@/components/ui/books/BookNotes";
import ReadingListButton from "@/components/ui/books/ReadingListButton";
import ShareButton from "@/components/ui/books/ShareButton";
import BookOnThisPage from "@/components/ui/books/BookOnThisPage";
import BookSummary from "@/components/ui/books/BookSummary";
import RecentlyViewedRecorder from "@/components/ui/books/RecentlyViewedRecorder";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { publicMetricsEnabled } from "@/lib/metrics/public-flag";

// The public book shell (title, cover, description, metadata) is served from
// unstable_cache (tag: "books") and renders immediately. User-specific data
// (saved status, reading progress, reviews, notes) is fetched inside
// Suspense-wrapped async components below and streams in after the shell —
// nothing personal is ever baked into a shared cache.

import { SITE_URL } from "@/lib/seo/site";
import { trustedPublicationDate } from "@/lib/seo/dates";
import { descriptionGateWithheldSlugs } from "@/lib/seo/description-gate.server";
import { bookScholarMeta, citationLocale } from "@/lib/seo/citation";
import { bookToCitationWork, hasCitableMetadata } from "@/lib/books/citation";
import { getOrgIdentity, getSiteConfig } from "@/lib/system-settings/config";
import BreadcrumbNav from "@/components/ui/core/BreadcrumbNav";


type BookDetailPageProps = {
  params: Promise<{ slug: string; locale: string }>;
};

/** Verified author names only — an empty array when the author is unknown.
 *  Never fabricates an "Unknown Author" entity. */
function authorNamesFromRelation(authors: any): string[] {
  const authorRows = Array.isArray(authors) ? authors : [authors];
  return authorRows.flatMap((author) => {
    const name = String(author?.name ?? "").trim();
    return name && name !== "Unknown" && name !== "Unknown Author" ? [name] : [];
  });
}

const getBookMeta = unstable_cache(
  async (slug: string) => {
    const supabase = createServiceClient();
    const COLUMNS = "id, title, description, cover_url, language, published_at, created_at, isbn, publisher, department, tags, seo_title, seo_description, og_image, authors(name), categories(name), departments(name)";
    const load = (columns: string) =>
      supabase
        .from("books")
        .select(columns)
        .eq("slug", slug)
        .eq("is_published", true)
        .maybeSingle();

    // allow_download (0131) and file_access (0151) decide whether
    // citation_pdf_url is emitted and whether the markup may claim online
    // access. Read with a fallback so a database without the columns still
    // gets metadata.
    //
    // audience_scope (0187) rides with them: a members-only book claims no
    // open access. One column is dropped per step, only on a MISSING column.
    let read = await load(`${COLUMNS}, allow_download, file_access, audience_scope`);
    if (isMissingColumn(read.error)) read = await load(`${COLUMNS}, allow_download, file_access`);
    if (isMissingColumn(read.error)) read = await load(COLUMNS);
    const data = read.data;
    // An import placeholder date (1 January of the import year) is "unknown"
    // everywhere this page publishes a date (SEO Phase 5.5).
    if (data) {
      const row = data as any;
      row.published_at = trustedPublicationDate(row.published_at, row.created_at);
    }
    // The column list is built at runtime, so PostgREST's inferred row type
    // degenerates to GenericStringError.
    return data as any;
  },
  // v4: audience_scope (0187). An older entry lacks it and would read public.
  ["book-meta-v4"],
  { revalidate: 3600, tags: ["books"] }
);



export async function generateMetadata({
  params,
}: BookDetailPageProps): Promise<Metadata> {
  const { slug: rawSlug, locale } = await params;
  // generateMetadata receives decoded params while the page body gets them
  // encoded — decodeSlugParam is idempotent, so normalize in both places.
  const slug = decodeSlugParam(rawSlug);
  const book = await getBookMeta(slug);

  if (!book) {
    return { title: "Book not found", robots: { index: false } };
  }

  const authorNames = authorNamesFromRelation(book.authors);
  // The subject the <title> names (Phase 2.4) is the one the breadcrumb links
  // to, in the page's language: an English page names it only once a
  // librarian has approved an English name (0161).
  const category = (book.categories as { name?: string | null } | null)?.name ?? null;
  const department = (book.departments as { name?: string | null } | null)?.name || book.department;
  const [titleSubjectLink] = await resolveSubjectLinks([category, department]);
  const titleSubject = titleSubjectLink
    ? locale === "km"
      ? titleSubjectLink.name
      : (titleSubjectLink.nameEn ?? null)
    : null;
  const seoInput: BookSeoInput = {
    slug,
    title: book.title,
    description: book.description,
    coverUrl: book.cover_url,
    language: book.language,
    publisher: book.publisher,
    isbn: book.isbn,
    publishedAt: book.published_at,
    authors: authorNames,
    department: (book.departments as any)?.name || book.department,
    category: (book.categories as any)?.name,
    tags: Array.isArray(book.tags) ? book.tags : [],
    titleSubject,
    // 0151. generateMetadata reads the RAW row here, not the mapped Book.
    fileAccess: (book as { file_access?: string | null }).file_access,
    audienceScope: (book as { audience_scope?: string | null }).audience_scope,
    // SEO5-03: the fallback description promised "download the PDF" on every
    // book, including ones the library refuses to hand over. Resolved
    // through the one access rule rather than re-derived in the SEO module —
    // the same rule bookScholarMeta() uses to decide citation_pdf_url.
    downloadable: resolveBookAccess({
      file_access: (book as { file_access?: string | null }).file_access,
      allow_download: (book as { allow_download?: boolean | null }).allow_download,
      audience_scope: (book as { audience_scope?: string | null }).audience_scope,
      fileUrl: "present",
    }).canDownload,
  };

  // SEO Phase 5.4 — OFF unless SEO_DESCRIPTION_GATE=on: a book with no
  // readable file and an empty or templated description is not offered as a
  // search result until a librarian approves a description of its own.
  const withheld = (await descriptionGateWithheldSlugs()).has(slug);

  return {
    ...buildBookMetadata(
      seoInput,
      locale,
      {
        seoTitle: (book as { seo_title?: string | null }).seo_title,
        seoDescription: (book as { seo_description?: string | null }).seo_description,
        ogImage: (book as { og_image?: string | null }).og_image,
      },
      await getOrgIdentity(),
      // Server-resolved, OFF everywhere unless SEO_PDF_TITLE_SUFFIX=on.
      // book-seo.ts stays browser-safe, so it is handed the boolean rather
      // than reading the environment itself.
      { pdfTitleSuffix: pdfTitleSuffixEnabled() },
    ),
    other: {
      // Google Scholar citation_* meta tags — see lib/seo/citation.ts.
      // citation_publisher / dc.publisher only when the record names a real
      // publisher; PTEC is the providing library, not the publisher.
      // …and only on the page in the book's own language, so Scholar sees one
      // record per work (SEO Phase 3.3; lib/seo/citation.ts citationLocale).
      ...(citationLocale(book.language, book.title) === locale ? bookScholarMeta(book, authorNames) : {}),
      "dc.type": "Book",
      ...(book.publisher ? { "dc.publisher": book.publisher } : {}),
    },
    ...(withheld ? { robots: { index: false, follow: true } } : {}),
  };
}

// The stored values are a closed English vocabulary (lib/book-utils.ts,
// lib/books/language.ts); they were printed as-is, so /km/books/<slug> read
// "● Digital" and "Khmer". Anything outside the vocabulary still prints raw.
const AVAILABILITY_KEY = {
  Available: "availabilityAvailable",
  Borrowed: "availabilityBorrowed",
  Digital: "availabilityDigital",
} as const satisfies Record<Book["availability"], string>;
const LANGUAGE_KEY = { Khmer: "languageKhmer", English: "languageEnglish" } as const;

type BookWithSource = Book & {
  fromSupabase: boolean;
  dbId: string | null;
  /** The librarian's wording for a read-online-only book (0131), when set. */
  downloadDisabledReason?: string | null;
};

const getBook = unstable_cache(
  async (slug: string): Promise<BookWithSource | null> => {
    const supabase = createServiceClient();

    const COLUMNS = `
        id, title, slug, description,
        cover_color, cover_url,
        language, department, pages, published_at, created_at, isbn, publisher, rating, tags,
        download_count, license, verified_at,
        authors ( name, bio ),
        categories ( name ),
        departments ( name )`;

    const load = (columns: string) =>
      supabase
        .from("books")
        .select(columns)
        .eq("slug", slug)
        .eq("is_published", true)
        .maybeSingle();

    // allow_download / download_disabled_reason (0131) and file_access
    // (0151) decide what this page offers. Asked for defensively — a
    // database without the columns answers the whole select with 42703, and
    // a 404 on every book detail page is a far worse failure than falling
    // back to the columns' own defaults.
    //
    // audience_scope (0187) decides who the reader is for. Each fallback
    // drops one column, and only when the database says it is MISSING.
    let { data, error } = await load(
      `${COLUMNS}, allow_download, download_disabled_reason, file_access, audience_scope`,
    );
    if (isMissingColumn(error)) {
      ({ data, error } = await load(`${COLUMNS}, allow_download, download_disabled_reason, file_access`));
    }
    if (isMissingColumn(error)) {
      ({ data, error } = await load(COLUMNS));
    }

    if (error) {
      console.error("[getBook] Supabase error:", error.message);
    }

    if (data) {
      // Same reason as getBookMeta: a runtime column list defeats inference.
      const row = data as any;
      // Phase 5.5: an import placeholder date is shown and emitted as nothing.
      row.published_at = trustedPublicationDate(row.published_at, row.created_at);
      const [{ data: files }, { data: revs }] = await Promise.all([
        supabase.from("book_files").select("id, format, file_url, file_size_kb").eq("book_id", row.id),
        supabase.from("reviews").select("rating").eq("book_id", row.id),
      ]);

      const mapped = mapRowToBook({ ...row, book_files: files ?? [], reviews: revs ?? [] });
      return {
        ...mapped,
        fromSupabase: true,
        dbId: row.id,
        downloadDisabledReason: (row.download_disabled_reason as string | null) ?? null,
      } as BookWithSource;
    }

    return null;
  },
  // v3: audience_scope (0187). An older entry lacks it and would read public.
  ["book-detail-v3"],
  { revalidate: 3600, tags: ["books"] }
);

// Per-request memoization: several streamed sections below need the current
// user / reading progress. getSessionUser (lib/auth/session) is shared with
// the layout/navbar so the whole request makes one auth round-trip.
const getProgressOnce = cache((bookId: string) => getReadingProgress(bookId));

// Physical copies are public, admin-managed data — cache with the book shell.
const getCopies = unstable_cache(
  async (bookId: string) => {
    const supabase = createServiceClient();
    const { data } = await supabase
      .from("catalog_copies")
      .select("*")
      .eq("catalog_book_id", bookId)
      .order("created_at", { ascending: true });
    return data ?? [];
  },
  ["book-copies"],
  { revalidate: 300, tags: ["books"] }
);

export default async function BookDetailPage({ params }: BookDetailPageProps) {
  const [{ slug: rawSlug, locale }, t] = await Promise.all([
    params,
    getTranslations("bookDetail"),
  ]);
  const slug = decodeSlugParam(rawSlug);
  const book = await getBook(slug);
  if (!book) notFound();

  // Both fetches above/below are unstable_cache-backed — the shell renders
  // without touching cookies or per-user tables.
  const copies = book.dbId ? await getCopies(book.dbId) : [];

  // getBook embeds review ratings; mapRowToBook already computed the real
  // average and count from them.
  const reviewCount: number = (book as any).reviewCount ?? 0;
  const avgRating = reviewCount > 0 ? book.rating : 0;

  const showPdfCover = book.fromSupabase && !!book.pdfUrl;

  const fileSrc = book.dbId ? `/api/books/${book.dbId}/file` : book.pdfUrl;

  // Every way into the reader asks the same question the /read route and the
  // file route ask. A file existing is not enough: a catalogue-only book
  // (0151) has one and serves it to nobody, so an embedded reader or a
  // "Sign in to read" prompt for it is a promise nothing on the server keeps.
  const readable =
    book.fromSupabase &&
    !!book.pdfUrl &&
    !!book.dbId &&
    // Resolved for a NEUTRAL viewer: this part of the page is shared by
    // everyone, so a members-only book (0187) draws no embedded preview, no
    // quick-nav Read link and no resume banner. A member reads it at /read,
    // which PrimaryActions links to once it knows who is asking.
    resolveBookAccess({
      file_access: book.fileAccess,
      allow_download: book.allowDownload,
      audience_scope: book.audienceScope,
      fileUrl: book.pdfUrl,
    }).canReadOnline;

  // Locale-correct canonical + breadcrumb URLs (Khmer under /km) so the
  // structured data matches the visible breadcrumbs and the page's canonical.
  const canonicalUrl = bookCanonicalUrl(slug, locale);
  // ── Contributors (SEO 3.2) ────────────────────────────────────────────────
  //
  // ONE resolution, spent by the visible byline AND the JSON-LD, so the two
  // cannot disagree about who this book is by. `getPublicResourceContributors`
  // applies the canonical read policy: graph when it has credits, the legacy
  // byline when it does not, and `unavailable` — never a silent empty — when
  // the read itself failed.
  //
  // The credits are handed to `bookJsonLd` as VIEWS rather than as strings.
  // Passing strings is what made the builder re-classify a contributor the
  // database had already typed, so a corporate body could come back out as a
  // `Person` (docs/SEO-3.2-AUDIT.md C-1).
  const legacyByline = book.author && book.author !== "Unknown" ? book.author : null;
  const orgIdentity = await getOrgIdentity();
  const contributorRead = book.dbId
    ? await getPublicResourceContributors("book", book.dbId, {
        byline: legacyByline,
        org: orgIdentity,
      })
    : { contributors: viewsFromLegacy(legacyByline, orgIdentity), source: "legacy" as const };
  const bookAuthors = contributorNames(contributorRead.contributors);
  const authorLabel = bookAuthors.length > 0 ? bookAuthors.join(", ") : book.author;
  const bookSchema = bookJsonLd(
    {
      slug,
      title: book.title,
      description: book.summary,
      coverUrl: book.coverUrl,
      language: book.language,
      publisher: book.publisher,
      isbn: book.isbn,
      publishedAt: book.publicationDate ?? null,
      pages: book.pages,
      authors: bookAuthors,
      contributors: contributorRead.contributors,
      department: book.department,
      category: book.category,
      tags: book.tags,
      // 0151: a catalogue-only book claims no online access in its markup.
      fileAccess: book.fileAccess,
      audienceScope: book.audienceScope,
    },
    locale,
    avgRating > 0 ? { ratingValue: avgRating.toFixed(1), reviewCount } : null,
    orgIdentity,
  );
  // The third crumb used to be the department, linked to `/books?dept=…` — a
  // URL this site serves as `noindex, follow` and canonicalises to `/books`
  // (docs/SEO-V3-AUDIT.md D-5). The subject hub is the real, indexable topic
  // page for a book, so it is the truthful waypoint when the book's category
  // resolves to a subject that actually has resources; otherwise the crumb is
  // omitted rather than pointed somewhere it does not belong.
  const [subjectCrumb] = await resolveSubjectLinks([book.category, book.department]);
  const bookBreadcrumbSchema = breadcrumbSchema(
    [
      { name: t("home"), path: "/" },
      { name: t("books"), path: "/books" },
      ...(subjectCrumb ? [{ name: hubLinkLabel(subjectCrumb, locale), path: subjectCrumb.href }] : []),
      { name: book.title },
    ],
    { locale, pageUrl: canonicalUrl },
  );

  // ── Presentation-only values ──────────────────────────────────────────────
  // Everything below reads data the shell already holds; nothing here fetches
  // per-viewer state, so the shell stays cacheable and streams as before.
  const [tTrust, tShare] = await Promise.all([getTranslations("trust"), getTranslations("share")]);

  // The eyebrow names where the book is filed, as plain text — the subject
  // hub link lives in the breadcrumb and the Details table.
  const eyebrow = [...new Set([book.department, book.category].map((v) => v?.trim()).filter(Boolean))].join(" · ");

  // Each byline name links to its author hub when one exists (exact match
  // only — resolveAuthorLinks never guesses), and stays plain text otherwise.
  const authorHrefs = await Promise.all(
    bookAuthors.map(async (name) => (await resolveAuthorLinks([name]))[0]?.href ?? null),
  );
  const [bylineBefore, bylineAfter = ""] = t("byAuthor", { author: "\u0000" }).split("\u0000");

  const languageLabel = book.language
    ? book.language in LANGUAGE_KEY
      ? t(LANGUAGE_KEY[book.language as keyof typeof LANGUAGE_KEY])
      : book.language
    : null;
  // Unknown or implausible values are suppressed, never rendered as "N/A",
  // "Pages: 1" or a future publication year.
  const isbn = book.isbn && book.isbn !== "N/A" ? book.isbn : null;
  const pageTotal = book.pages && book.pages > 1 ? book.pages : null;
  const year = book.year && book.year <= new Date().getFullYear() + 1 ? String(book.year) : null;
  const license = book.license && book.license !== "unknown" ? tTrust(`license.${book.license}` as any) : null;
  const downloads = book.downloadCount ?? 0;
  const formatLabel = t(AVAILABILITY_KEY[book.availability]);
  const subjectLabel = subjectCrumb ? hubLinkLabel(subjectCrumb, locale) : book.category || null;

  const detailRows: [string, ReactNode][] = (
    [
      [t("authors"), authorLabel && authorLabel !== "Unknown" ? authorLabel : null],
      [
        t("subject"),
        subjectLabel && subjectCrumb ? (
          <Link href={subjectCrumb.href} className="text-brand hover:underline">
            {subjectLabel}
          </Link>
        ) : (
          subjectLabel
        ),
      ],
      [t("publisher"), book.publisher || null],
      [t("language"), languageLabel],
      [t("pages"), pageTotal ? String(pageTotal) : null],
      [t("isbn"), isbn],
      [t("publicationYear"), year],
      [tTrust("license.label"), license],
    ] as [string, ReactNode][]
  ).filter(([, value]) => value);

  return (
    <article className="min-h-screen bg-bg-body pb-24 pt-5 lg:pt-6">
      <PageJsonLd nodes={[bookSchema, bookBreadcrumbSchema]} />
      {book.dbId && <BookViewPing bookId={book.dbId} />}
      {/* This device's "recently viewed" list — what the offline pages show. */}
      <RecentlyViewedRecorder slug={book.slug} title={book.title} author={book.author} coverUrl={book.coverUrl} />
      <div className="page-container">
        <BreadcrumbNav className="mb-6 flex flex-wrap items-center gap-1.5 overflow-hidden text-[13px] text-text-muted lg:mb-8">
          <Link href="/" className="hover:text-brand hover:underline">{t("home")}</Link>
          <span aria-hidden="true" className="text-border-strong">/</span>
          <Link href="/books" className="hover:text-brand hover:underline">{t("books")}</Link>
          <span aria-hidden="true" className="text-border-strong">/</span>
          {/* The same crumbs as the BreadcrumbList above, item for item (SEO
              Phase 2.5): Home › Books › Subject › Title. A book whose category
              resolves to no subject hub has no third crumb in either — the
              department filter it used to fall back to is a noindex URL the
              structured data could not name, so the two trails disagreed. */}
          {subjectCrumb && (
            <>
              <Link href={subjectCrumb.href} className="whitespace-nowrap hover:text-brand hover:underline">
                {hubLinkLabel(subjectCrumb, locale)}
              </Link>
              <span aria-hidden="true" className="text-border-strong">/</span>
            </>
          )}
          <span className="max-w-[200px] truncate text-text-body sm:max-w-[320px]" title={book.title}>
            {book.title}
          </span>
        </BreadcrumbNav>

        {/* ── Two columns from `lg`: a sticky aside (cover, the primary action,
            "On this page") beside the record. One column below `lg`, the cover
            centred above the title. No cards: sections sit on hairlines. ── */}
        <div
          id="details"
          className="scroll-mt-28 lg:grid lg:scroll-mt-8 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-16"
        >
          <aside className="lg:sticky lg:top-6 lg:self-start">
            <div className="mx-auto w-[168px] lg:w-full">
              {showPdfCover ? (
                <PDFCover
                  title={book.title}
                  coverUrl={book.coverUrl}
                  fallbackColor={book.cover}
                  label={book.department}
                  author={book.author}
                />
              ) : (
                <div className="overflow-hidden rounded-md bg-paper shadow-[0_1px_2px_rgba(11,21,48,0.06),0_12px_32px_rgba(11,21,48,0.12)]">
                  <div className="aspect-[3/4] w-full">
                    <BookCover title={book.title} label={book.department} author={book.author} variant="detail" />
                  </div>
                </div>
              )}
            </div>

            {/* Desktop only: below `lg` the action row under the title carries
                the primary action, and the phone's dock keeps it in reach. */}
            <div className="hidden lg:block">
              <div className="mt-5">
                <Suspense fallback={<span className="block h-12 animate-pulse rounded-lg bg-paper" aria-hidden />}>
                  <PrimaryAction book={book} slug={slug} />
                </Suspense>
              </div>
              <p className="mt-3 text-center text-[13px] text-text-muted">
                {downloads > 0 && <>{t("downloadCount", { count: downloads })} · </>}
                {formatLabel}
              </p>
              <div className="mt-6">
                <BookOnThisPage
                  variant="rail"
                  hasPdf={readable}
                  hasReviews={!!book.dbId}
                  hasCopies={copies.length > 0}
                />
              </div>
              {book.department && (
                <Suspense fallback={null}>
                  <HeroSubscribeBadge department={book.department} className="mt-4" />
                </Suspense>
              )}
            </div>
          </aside>

          <div className="min-w-0 max-lg:mt-6">
            <header className="max-lg:text-center">
              {eyebrow && (
                <p className="text-[13px] font-semibold leading-[1.7] text-brand">{eyebrow}</p>
              )}
              <h1 className="font-khmer-serif mt-2 break-words text-[24px] font-bold leading-[1.6] text-text-heading lg:mt-3 lg:max-w-[760px] lg:text-[36px] lg:leading-[1.55]">
                {book.title}
              </h1>
              <p className="mt-2 text-[15px] leading-[1.7] text-text-body lg:mt-3 lg:text-[16px]">
                {bookAuthors.length > 0 ? (
                  <>
                    {bylineBefore}
                    {bookAuthors.map((name, i) => (
                      <span key={name}>
                        {i > 0 && ", "}
                        {authorHrefs[i] ? (
                          <Link href={authorHrefs[i]!} className="text-brand hover:underline">
                            {name}
                          </Link>
                        ) : (
                          name
                        )}
                      </span>
                    ))}
                    {bylineAfter}
                  </>
                ) : (
                  t("byAuthor", { author: authorLabel })
                )}
              </p>

              {/* One muted line of facts; the full record is in Details. */}
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px] text-text-body max-lg:justify-center lg:mt-5">
                {book.verifiedAt && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-success" title={tTrust("verifiedTooltip")}>
                    <ShieldCheck className="size-4" aria-hidden="true" />
                    {tTrust("verifiedBadge")}
                  </span>
                )}
                {/* A rating only exists once someone has actually rated the
                    book — "★★★★★ 0.0" is noise, not information. */}
                {reviewCount > 0 && <RatingStars rating={avgRating} compact />}
                {languageLabel && <span>{languageLabel}</span>}
                {pageTotal ? <span>{t("pageCount", { count: pageTotal })}</span> : null}
                {isbn && <span className="max-lg:hidden">ISBN {isbn}</span>}
                {downloads > 0 && <span className="lg:hidden">{t("downloadCount", { count: downloads })}</span>}
                {publicMetricsEnabled() && (
                  <Link
                    href={`/books/${slug}/metrics`}
                    prefetch={false}
                    className="focus-field inline-flex min-h-11 items-center text-brand hover:underline lg:min-h-0"
                  >
                    {t("metrics")}
                  </Link>
                )}
              </div>
            </header>

            {/* The id is what <MobileReadDock> watches: the dock shows only
                while this row is off screen, so the primary action is never
                drawn twice and never out of reach on a phone. */}
            <div id="book-primary-actions" className="mt-6 flex flex-col gap-3 lg:mt-8 lg:flex-row lg:flex-wrap lg:items-center">
              <Suspense
                fallback={
                  <>
                    <span className="h-12 w-full animate-pulse rounded-lg bg-paper lg:hidden" aria-hidden />
                    <span className="h-14 w-full animate-pulse rounded-lg bg-paper lg:h-12 lg:w-64" aria-hidden />
                  </>
                }
              >
                <ActionButtons book={book} fileSrc={fileSrc as string | null} slug={slug} shareLabel={tShare("title")} />
              </Suspense>
            </div>

            {readable && book.dbId && (
              <Suspense fallback={null}>
                <ResumeBanner bookId={book.dbId} slug={slug} />
              </Suspense>
            )}

            {book.department && (
              <Suspense fallback={null}>
                <HeroSubscribeBadge department={book.department} className="mt-4 text-center lg:hidden" />
              </Suspense>
            )}

            {/* A direct child of the record column, so it stays stuck for the
                column's whole length (a wrapper would end the sticky range). */}
            <BookOnThisPage variant="tabs" hasPdf={readable} hasReviews={!!book.dbId} />

            <section id="about" aria-labelledby="about-heading" className={`${SECTION} max-lg:mt-2 max-lg:border-t-0`}>
              <h2 id="about-heading" className={H2}>{t("aboutThisBook")}</h2>
              <BookSummary
                text={book.summary || t("defaultSummary", { title: book.title })}
                moreLabel={t("readMore")}
                lessLabel={t("readLess")}
                className="mt-3 max-w-[720px] text-[15px] leading-[1.85] text-text-body lg:text-[16px]"
              />
              {book.tags && book.tags.length > 0 && (
                <ul aria-label={t("tags")} className="mt-5 flex flex-wrap gap-2">
                  {/* Tags route to /search (which matches title/description) —
                      /books has no tag filter, so linking there was a silent
                      dead end that returned the full unfiltered list. */}
                  {book.tags.map((tag: string) => (
                    <li key={tag}>
                      <Link
                        href={`/search?q=${encodeURIComponent(tag)}`}
                        className="focus-field inline-flex min-h-9 items-center rounded-full bg-brand/8 px-3 py-1.5 text-[13px] text-brand transition-colors hover:bg-brand/15"
                      >
                        {tag}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {detailRows.length > 0 && (
              <section id="book-details" aria-labelledby="book-details-heading" className={SECTION}>
                <h2 id="book-details-heading" className={H2}>{t("details")}</h2>
                <dl className="mt-3 grid max-w-[720px] grid-cols-[112px_minmax(0,1fr)] text-[14px] leading-[1.7] sm:grid-cols-[180px_minmax(0,1fr)]">
                  {detailRows.map(([label, value], i) => {
                    const rule = i < detailRows.length - 1 ? "border-b border-divider" : "";
                    return (
                      <div key={label} className="contents">
                        <dt className={`py-2.5 pr-4 text-text-muted ${rule}`}>{label}</dt>
                        <dd className={`min-w-0 break-words py-2.5 text-text-heading ${rule}`}>{value}</dd>
                      </div>
                    );
                  })}
                </dl>
              </section>
            )}

            {readable && (
              <div id="reader" className={`${SECTION} w-full`}>
                <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 className={H2}>{t("preview")}</h2>
                  {/* Long reading sessions get a dedicated, chrome-light route. */}
                  <Link
                    href={`/books/${slug}/read`}
                    className="focus-field inline-flex min-h-11 items-center text-[14px] font-medium text-brand hover:underline lg:min-h-0"
                  >
                    {t("openFullReader")}
                  </Link>
                </div>
                <Suspense
                  fallback={<div className="min-h-[240px] w-full animate-pulse rounded-lg bg-paper" aria-hidden />}
                >
                  <ReaderSection book={book} fileSrc={fileSrc as string} />
                </Suspense>
              </div>
            )}

            {/* Physical Copies */}
            <PhysicalCopiesList copies={copies as any} className={SECTION_SPACING} />

            {/* Reviews — streamed (needs per-user data: own review, notes) */}
            {book.dbId && (
              <Suspense
                fallback={
                  <div className={`${SECTION} grid gap-10 md:grid-cols-2`} aria-hidden>
                    <div className="h-32 animate-pulse rounded-lg bg-paper" />
                    <div className="h-32 animate-pulse rounded-lg bg-paper" />
                  </div>
                }
              >
                <ReviewsSection book={book} />
              </Suspense>
            )}

            {/* What this book demonstrably covers, from its own extracted text
                (0137). Streamed for the same reason as the hubs below: it reads a
                precomputed row rather than this request's data. Renders nothing —
                which is the common case — when the record has no insights, so the
                book page is byte-identical to before for every record the build
                script has not reached. */}
            {book.dbId && (
              <Suspense fallback={null}>
                <BookTopics bookId={book.dbId} locale={locale} className={SECTION_SPACING} />
              </Suspense>
            )}

            {/* Subject + author hubs. Streamed because both resolvers read cached
                indexes rather than this request's data, so they must not hold up
                the book itself. Renders nothing when neither name resolves to a
                hub that has resources on it. */}
            <Suspense fallback={null}>
              <ResourceConnections
                locale={locale}
                subjectNames={[book.category]}
                authorNames={bookAuthors}
                className={SECTION_SPACING}
                variant="plain"
              />
            </Suspense>

            {/* Curriculum membership — self-fetching from one cached index, so a
                book taught in no path costs nothing. Streams like the blocks
                around it rather than holding up the record itself. */}
            <Suspense fallback={null}>
              <BookLearningPaths bookId={book.dbId} locale={locale} className={SECTION_SPACING} />
            </Suspense>
          </div>
        </div>

        {/* Related Books — self-fetching; stream after the main content */}
        <Suspense fallback={null}>
          <RelatedBooks
            currentSlug={book.slug}
            department={book.department}
            category={book.category}
            authors={bookAuthors}
            language={book.language}
            tags={book.tags ?? []}
            subjectLink={subjectCrumb ? { label: hubLinkLabel(subjectCrumb, locale), href: subjectCrumb.href } : null}
          />
        </Suspense>
      </div>
    </article>
  );
}

// ── Section styles ────────────────────────────────────────────────────────────
// Sections are separated by a hairline and space, never by a card.
const SECTION_SPACING = "mt-8 border-t border-divider pt-8 lg:mt-10";
const SECTION = `${SECTION_SPACING} scroll-mt-28 lg:scroll-mt-8`;
const H2 = "text-[18px] font-semibold leading-[1.6] text-text-heading";

// The one filled button on the page (per breakpoint): "Read online", or
// "Continue reading" once the reader has progress.
const PRIMARY =
  "focus-field inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-lg bg-brand px-6 text-[15px] font-semibold text-brand-contrast transition-colors hover:bg-brand-hover";
// Where the primary action cannot be offered, a quiet box says why.
const PRIMARY_UNAVAILABLE =
  "inline-flex min-h-12 w-full items-center justify-center rounded-lg border border-divider bg-bg-surface px-4 text-center text-[14px] font-medium text-text-muted";

// Secondary actions: an icon over a short label in an equal-width row on a
// phone; from `lg`, Save keeps its label and the rest are 48×48 icon buttons
// whose label stays for screen readers.
const SECONDARY =
  "focus-field inline-flex min-h-14 w-full min-w-0 flex-col items-center justify-center gap-1 rounded-lg border border-border-strong bg-bg-surface px-1 py-1.5 text-center text-[12px] font-medium leading-snug text-text-heading transition-colors hover:border-brand hover:text-brand disabled:opacity-60 lg:min-h-12 lg:flex-row";
const SECONDARY_ITEM = "flex min-w-0 flex-1 basis-0 lg:flex-none lg:basis-auto";
const SECONDARY_LABELLED = `${SECONDARY} lg:w-auto lg:gap-2 lg:px-5 lg:text-[15px]`;
const SECONDARY_ICON = `${SECONDARY} lg:size-12 lg:p-0`;

// ── Streamed sections ─────────────────────────────────────────────────────────
// Each of these is an async Server Component rendered inside <Suspense>. They
// are the only place this route reads cookies/user state, so the shell above
// renders (and caches) independently of them.

/**
 * What THIS viewer may do with the book, resolved once per request and shared
 * by every streamed section that draws an action (the aside's primary button
 * and the action row), so the two cannot disagree.
 *
 * One resolution for every control on this page, so a drawn button and a
 * served byte stream cannot disagree (0131 + 0151 + 0187). This is per-viewer
 * already (it reads the session), so for a members-only book it asks the SAME
 * question the file route asks, for this reader — fresh, never cached across
 * requests. Only a members-only book pays for the membership read; every
 * other book resolves exactly as before.
 */
const getViewerAccess = cache(async (book: BookWithSource) => {
  const user = await getSessionUser();
  const savedProgress = book.dbId ? await getProgressOnce(book.dbId) : null;
  const resuming = !!(savedProgress && savedProgress.progressPct > 0);

  const accessInput = {
    file_access: book.fileAccess,
    allow_download: book.allowDownload,
    download_disabled_reason: book.downloadDisabledReason,
    audience_scope: book.audienceScope,
    fileUrl: book.pdfUrl,
  };
  const neutral = resolveBookAccess(accessInput);
  const enabled = institutionalAccessEnabled();
  const access =
    neutral.membersOnly && neutral.audienceDenial !== null
      ? resolveBookAccess(accessInput, {
          viewer: !user ? { kind: "anonymous" } : enabled ? await getMembershipViewer(user) : { kind: "unavailable" },
          enabled,
        })
      : neutral;
  return { user, savedProgress, resuming, access, notice: audienceNotice(access) };
});

const isSubscribedOnce = cache((department: string) => isSubscribed("department", department));

async function HeroSubscribeBadge({ department, className }: { department: string; className: string }) {
  const user = await getSessionUser();
  if (!user) return null;
  const subscribed = await isSubscribedOnce(department);
  return (
    <div className={className}>
    <SubscribeButton
      filterType="department"
      filterValue={department}
      displayLabel={department}
      initialSubscribed={subscribed}
      className="inline-flex min-h-11 items-center gap-1.5 text-[13px] font-medium lg:min-h-0"
    />
    </div>
  );
}

/** The primary action, or a quiet statement of why there is none. */
async function PrimaryAction({
  book,
  slug,
  className = "",
}: {
  book: BookWithSource;
  slug: string;
  className?: string;
}) {
  const [t, { access, notice, resuming }] = await Promise.all([
    getTranslations("bookDetail"),
    getViewerAccess(book),
  ]);
  if (book.pdfUrl && access.canReadOnline) {
    return (
      <Link href={`/books/${slug}/read`} className={`${PRIMARY} ${className}`}>
        <BookOpen className="size-[18px]" aria-hidden="true" />
        {resuming ? t("continueReading") : t("readOnline")}
      </Link>
    );
  }
  return (
    <span className={`${PRIMARY_UNAVAILABLE} ${className}`}>
      {notice ? t("membersOnly.badge") : t("pdfNotAvailable")}
    </span>
  );
}

async function ResumeBanner({ bookId, slug }: { bookId: string; slug: string }) {
  const savedProgress = await getProgressOnce(bookId);
  if (!savedProgress || savedProgress.progressPct <= 0) return null;
  const t = await getTranslations("bookDetail");

  // A slim row — words, a thin bar, a link — not a tinted box.
  return (
    <div className="mt-5 flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <p className="text-[14px] leading-[1.7] text-text-body">
          <span className="font-semibold text-text-heading">{t("continueReading")}</span>
          {" · "}
          {savedProgress.progressPct}% {t("complete")}
          <span className="text-text-muted">
            {" · "}
            {t("lastRead")}{" "}
            {savedProgress.lastReadAt ? new Date(savedProgress.lastReadAt).toLocaleDateString() : t("recently")}
          </span>
        </p>
        <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-divider" aria-hidden="true">
          <div className="h-full rounded-full bg-brand" style={{ width: `${savedProgress.progressPct}%` }} />
        </div>
      </div>
      <Link
        href={`/books/${slug}/read`}
        className="focus-field inline-flex min-h-11 shrink-0 items-center text-[14px] font-semibold text-brand hover:underline"
      >
        {t("resume")}
      </Link>
    </div>
  );
}

async function ActionButtons({
  book,
  fileSrc,
  slug,
  shareLabel,
}: {
  book: BookWithSource;
  fileSrc: string | null;
  slug: string;
  shareLabel: string;
}) {
  const [t, tHome, locale, user] = await Promise.all([
    getTranslations("bookDetail"),
    getTranslations("home"),
    getLocale(),
    getSessionUser(),
  ]);

  const [{ access, notice, resuming, savedProgress }, isSaved, listIds] = await Promise.all([
    getViewerAccess(book),
    book.dbId ? isBookSaved(book.dbId) : Promise.resolve(false),
    book.dbId && user ? getListsContainingBook(book.dbId) : Promise.resolve([]),
  ]);
  const prefix = locale === "km" ? "/km" : "";

  return (
    <>
      {/* Below `lg` only — from `lg` the aside carries the primary action and
          the floating assistant button is back. On a phone that button steps
          aside for the dock, and the dock hides while this row is on screen,
          so the row carries the assistant's entry point itself. */}
      <div className="flex gap-2.5 lg:hidden">
        <PrimaryAction book={book} slug={slug} className="min-w-0 flex-1" />
        <AskAboutBookButton label={t("askAboutBook")} />
      </div>
      {book.pdfUrl && access.canReadOnline && (
        // Phones only (lg:hidden inside). Fixed-position, so where it sits
        // in this row does not affect the row's layout.
        <MobileReadDock
          watchId="book-primary-actions"
          href={`/books/${slug}/read`}
          label={resuming ? t("continueReading") : t("readOnline")}
          progressPct={resuming ? savedProgress!.progressPct : undefined}
          progressLabel={resuming ? tHome("readPct", { pct: savedProgress!.progressPct }) : undefined}
          askLabel={t("askAboutBook")}
        />
      )}

      {/* `lg:contents`: from `lg` these are items of the action row itself. */}
      <div className="flex flex-wrap gap-2.5 lg:contents">
        {book.dbId && (
          <div className={SECONDARY_ITEM}>
            <SaveButton
              bookId={book.dbId}
              bookSlug={book.slug}
              initialSaved={isSaved}
              isLoggedIn={!!user}
              className={SECONDARY_LABELLED}
            />
          </div>
        )}
        {book.dbId && (
          <ReadingListButton
            recordId={book.dbId}
            isLoggedIn={!!user}
            initialListIds={listIds}
            className={SECONDARY_ICON}
            wrapperClassName={SECONDARY_ITEM}
            labelClassName="lg:sr-only"
            hideChevron
            menuClassName="left-1/2 -translate-x-1/2 lg:left-0 lg:translate-x-0"
          />
        )}
        {/* Saving for offline writes the whole PDF into the device's Cache
            Storage — that is keeping a copy of the file, which is the thing a
            read-online-only book withholds. Offered only when downloads are.

            A copy already on a device CANNOT be revoked: Cache Storage belongs
            to the reader's browser, not to us. Withdrawing a book stops new
            saves; it does not reach back into devices that already have one.
            Documented in docs/BOOK-DOWNLOAD-PERMISSION.md rather than claimed
            otherwise anywhere. */}
        {book.pdfUrl && access.canSaveOffline && (
          <OfflineSaveButton
            bookId={book.dbId || book.slug}
            bookSlug={book.slug}
            title={book.title}
            author={book.author}
            coverUrl={book.coverUrl || null}
            coverColor={book.cover}
            pdfUrl={fileSrc as string}
            isLoggedIn={!!user}
            userId={user?.id ?? null}
            className={`${SECONDARY_ICON} flex-1 basis-0 lg:flex-none lg:basis-auto`}
            labelClassName="lg:sr-only"
          />
        )}
        <div className={SECONDARY_ITEM}>
          <ShareButton
            url={`${SITE_URL}/books/${slug}`}
            className={SECONDARY_ICON}
            iconClassName="text-[18px]"
            label={<span className="lg:sr-only">{shareLabel}</span>}
          />
        </div>
      </div>

      {/* The notices below say what the reader CAN do, in place of an action
          they cannot. No status code, no storage vocabulary — the reader is
          not being told about an error, they are being told what this book
          is. One small muted line each, under the actions. */}
      {book.pdfUrl && access.reason === "policy" && (
        <p className="basis-full text-[13px] leading-[1.7] text-text-muted">
          <Icon name="eye" className="mr-1.5 align-[-2px] text-[15px]" aria-hidden="true" />
          {book.downloadDisabledReason?.trim() || t("readOnlineOnly")}
        </p>
      )}
      {/* Members only (0187). Said in terms of what THIS reader can do next
          — sign in, request a membership, wait for the librarian — and never
          as an error. An admitted member is told why there is no download or
          offline copy, which is the same sentence for every member. */}
      {notice && (
        <p className="basis-full text-[13px] leading-[1.7] text-text-muted">
          <Icon name="school" className="mr-1.5 align-[-2px] text-[15px]" aria-hidden="true" />
          {t(`membersOnly.${notice}`)}{" "}
          {notice === "signIn" && (
            // /auth is outside the locale scheme: a plain link, never the
            // locale-aware one, which would send it to /km/auth/login.
            <NextLink
              href={`/auth/login?callbackUrl=${encodeURIComponent(`${prefix}/books/${slug}`)}`}
              className="font-medium text-brand underline underline-offset-2"
            >
              {t("membersOnly.signInLink")}
            </NextLink>
          )}
          {(notice === "membership" || notice === "pending" || notice === "inactive") && (
            <Link href="/dashboard#institutional-membership-heading" className="font-medium text-brand underline underline-offset-2">
              {t("membersOnly.dashboardLink")}
            </Link>
          )}
        </p>
      )}
      {/* Catalogue record only (0151). A different sentence from the one
          above, because it is a different fact: not "read it here but do not
          keep it", but "the library holds the record, not the file". The
          reader is pointed at what they CAN do — request it, or find a
          physical copy — which is why those sections stay on the page. */}
      {access.reason === "catalogue-only" && (
        <p className="basis-full text-[13px] leading-[1.7] text-text-muted">
          <Icon name="library" className="mr-1.5 align-[-2px] text-[15px]" aria-hidden="true" />
          {book.downloadDisabledReason?.trim() || t("catalogueRecordOnly")}
        </p>
      )}
    </>
  );
}

async function ReaderSection({
  book,
  fileSrc,
}: {
  book: BookWithSource;
  fileSrc: string;
}) {
  const [user, savedProgress] = await Promise.all([
    getSessionUser(),
    getProgressOnce(book.dbId!),
  ]);
  const work = bookToCitationWork(book);

  return (
    <PDFReaderLauncher
      citation={hasCitableMetadata(work) ? { work, verified: !!book.verifiedAt } : null}
      title={book.title}
      pdfUrl={fileSrc}
      bookId={book.dbId!}
      totalPages={book.pages}
      initialProgressPct={savedProgress?.progressPct ?? 0}
      initialMaxProgressPct={savedProgress?.maxProgressPct ?? 0}
      initialProgressAt={savedProgress?.lastReadAt ?? null}
      // Library policy (0131). The refusal that matters is the server's, in
      // /api/books/[slug]/download; this stops the viewer offering an action
      // that would be refused.
      allowDownload={book.allowDownload !== false}
      isLoggedIn={!!user}
      accountId={user?.id ?? null}
      requireAuthToView
      reportEmail={(await getSiteConfig()).email}
      fullReaderHref={`/books/${book.slug}/read`}
    />
  );
}

async function ReviewsSection({ book }: { book: BookWithSource }) {
  const t = await getTranslations("bookDetail");
  const locale = await getLocale();
  const user = await getSessionUser();

  const [reviews, userReview, initialNote] = await Promise.all([
    getReviews(book.dbId!),
    user ? getUserReview(book.dbId!) : Promise.resolve(null),
    user ? getBookNote(book.dbId!) : Promise.resolve(""),
  ]);

  const avgRating =
    reviews.length > 0
      ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
      : 0;

  return (
    <div id="reviews" className={`${SECTION} grid gap-10 md:grid-cols-2`}>
      <section aria-labelledby="reviews-heading" className="min-w-0">
        <h2 id="reviews-heading" className={`${H2} mb-3`}>
          {t("reviews")}
        </h2>
        <ReviewList reviews={reviews} totalCount={reviews.length} avgRating={avgRating} variant="plain" />
        {user ? (
          <ReviewForm
            bookId={book.dbId!}
            bookSlug={book.slug}
            existingRating={userReview?.rating}
            existingContent={userReview?.content}
          />
        ) : (
          <NextLink
            href={`/auth/login?callbackUrl=${locale === "km" ? "/km" : ""}/books/${book.slug}#reviews`}
            className="focus-field mt-2 inline-flex min-h-11 items-center text-[14px] font-semibold text-brand hover:underline lg:min-h-9"
          >
            {t("signInToReviewButton")}
          </NextLink>
        )}
      </section>
      <div id="cite" className="min-w-0 scroll-mt-28 lg:scroll-mt-8">
        <CiteBook book={book} />
        {book.dbId && (
          <div className="mt-8">
            <BookNotes
              bookId={book.dbId}
              initialContent={initialNote}
              isLoggedIn={!!user}
              bookSlug={book.slug}
            />
          </div>
        )}
      </div>
    </div>
  );
}
