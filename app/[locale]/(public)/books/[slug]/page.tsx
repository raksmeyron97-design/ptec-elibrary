/* eslint-disable @typescript-eslint/no-explicit-any */
import { Suspense, cache } from "react";
import { Link } from "@/i18n/navigation";
import NextLink from "next/link";
import { notFound } from "next/navigation";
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
import DownloadCount from "@/components/ui/pwa/DownloadCount";
import { Badge } from "@/components/ui/core/Badge";
import { VerifiedBadge, LicenseBadge } from "@/components/ui/trust/TrustBadges";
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
import { hubLinkLabel, resolveSubjectLinks } from "@/lib/resources/connections";
import RelatedBooks from "@/components/ui/books/RelatedBooks";
import MobileReadDock from "@/components/ui/books/MobileReadDock";
import CiteBook from "@/components/ui/books/CiteBook";
import BookNotes from "@/components/ui/books/BookNotes";
import ReadingListButton from "@/components/ui/books/ReadingListButton";
import ShareButton from "@/components/ui/books/ShareButton";
import BookQuickNav from "@/components/ui/books/BookQuickNav";
import RecentlyViewedRecorder from "@/components/ui/books/RecentlyViewedRecorder";
import { breadcrumbSchema } from "@/lib/seo/schema";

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

  return (
    <article className="bg-bg-body px-4 py-6 sm:px-6 sm:py-10 md:px-12 min-h-screen">
      <PageJsonLd nodes={[bookSchema, bookBreadcrumbSchema]} />
      {book.dbId && <BookViewPing bookId={book.dbId} />}
      {/* This device's "recently viewed" list — what the offline pages show. */}
      <RecentlyViewedRecorder slug={book.slug} title={book.title} author={book.author} coverUrl={book.coverUrl} />
      <div className="mx-auto max-w-[1200px]">
        <BookQuickNav
          hasPdf={readable}
          hasReviews={!!book.dbId}
          hasCopies={copies.length > 0}
        />
        
        <BreadcrumbNav className="mb-5 flex flex-wrap items-center gap-1.5 sm:gap-2 text-[13px] sm:text-[14.5px] font-medium text-text-muted overflow-hidden">
          <Link href="/" className="hover:text-brand transition-colors">{t("home")}</Link>
          <Icon name="chevron-right" className="text-[16px] text-divider" />
          <Link href="/books" className="hover:text-brand transition-colors">{t("books")}</Link>
          <Icon name="chevron-right" className="text-[16px] text-divider" />
          {/* The same crumbs as the BreadcrumbList above, item for item (SEO
              Phase 2.5): Home › Books › Subject › Title. A book whose category
              resolves to no subject hub has no third crumb in either — the
              department filter it used to fall back to is a noindex URL the
              structured data could not name, so the two trails disagreed. */}
          {subjectCrumb && (
            <>
              <Link href={subjectCrumb.href} className="whitespace-nowrap hover:text-brand transition-colors">
                {hubLinkLabel(subjectCrumb, locale)}
              </Link>
              <Icon name="chevron-right" className="text-[16px] text-divider" />
            </>
          )}
          <span className="max-w-[200px] truncate font-semibold text-text-heading sm:max-w-[300px]" title={book.title}>
            {book.title}
          </span>
        </BreadcrumbNav>


        {/* ── Hero card ── */}
        <div id="details" className="grid gap-6 sm:gap-10 rounded-[28px] border border-divider bg-bg-surface p-5 sm:p-6 shadow-md md:p-9 lg:grid-cols-[300px_1fr] scroll-mt-24">

          {/* Cover — sticky on desktop */}
          <div className="mx-auto w-full max-w-[220px] sm:max-w-none lg:sticky lg:top-[84px] lg:self-start">
            {showPdfCover ? (
              <PDFCover
                title={book.title}
                coverUrl={book.coverUrl}
                fallbackColor={book.cover}
                label={book.department}
                author={book.author}
              />
            ) : (
              <div className="overflow-hidden rounded-[20px] border border-divider/50"
                   style={{ boxShadow: "0 20px 48px rgba(30,58,138,0.18), 0 8px 16px rgba(0,0,0,0.08)" }}>
                <div className="aspect-[3/4] w-full bg-paper">
                  <BookCover title={book.title} label={book.department} author={book.author} variant="detail" />
                </div>
              </div>
            )}
          </div>

          {/* Details */}
          <div>
            <div className="flex flex-wrap gap-2 items-center">
              <Badge variant="brand">{book.department}</Badge>
              <Badge variant="neutral">{book.category}</Badge>
              <Badge variant="success">● {t(AVAILABILITY_KEY[book.availability])}</Badge>
              <DownloadCount count={book.downloadCount ?? 0} />
              {book.department && (
                <Suspense fallback={null}>
                  <HeroSubscribeBadge department={book.department} />
                </Suspense>
              )}
              <VerifiedBadge verifiedAt={book.verifiedAt} />
              <LicenseBadge license={book.license} />
            </div>

            <h1 className="font-khmer-serif mt-3 sm:mt-5 text-[clamp(24px,4vw,38px)] font-bold leading-[1.2] text-text-heading break-words">
              {book.title}
            </h1>
            <p className="mt-1.5 sm:mt-2 text-[15px] sm:text-[17px] font-medium text-text-muted">{t("byAuthor", { author: authorLabel })}</p>
            {/* A rating row only exists once someone has actually rated the
                book — "★★★★★ 0.0" is noise, not information. */}
            {reviewCount > 0 && (
              <div className="mt-3 sm:mt-4">
                <RatingStars rating={avgRating} />
              </div>
            )}

            {readable && book.dbId && (
              <Suspense fallback={null}>
                <ResumeBanner bookId={book.dbId} slug={slug} />
              </Suspense>
            )}

            <section aria-labelledby="book-summary-heading" className="mt-4 sm:mt-6">
              <h2
                id="book-summary-heading"
                className="text-[12px] font-bold uppercase tracking-[0.12em] text-text-muted"
              >
                {t("aboutHeading")}
              </h2>
              <p className="mt-2 font-sans text-[15px] leading-7 text-text-body sm:text-[15.5px] sm:leading-8">
                {book.summary || t("defaultSummary", { title: book.title })}
              </p>
            </section>

            {/* Metadata facts — suppress unknown/implausible values instead of
                rendering "N/A", "Pages: 1", or a future publication year. */}
            <dl className="mt-5 sm:mt-7 grid grid-cols-2 gap-2 sm:gap-3">
              {([
                [t("isbn"),            book.isbn && book.isbn !== "N/A" ? book.isbn : null],
                [t("language"),        book.language ? (book.language in LANGUAGE_KEY ? t(LANGUAGE_KEY[book.language as keyof typeof LANGUAGE_KEY]) : book.language) : null],
                [t("publicationYear"), book.year && book.year <= new Date().getFullYear() + 1 ? String(book.year) : null],
                [t("pages"),           book.pages && book.pages > 1 ? String(book.pages) : null],
              ] as [string, string | null][])
                .filter(([, value]) => value)
                .map(([label, value]) => (
                <div key={label} className="rounded-[13px] bg-paper border border-divider px-3 py-2.5 sm:px-4 sm:py-3.5 min-w-0">
                  <dt className="text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.06em] text-text-muted">{label}</dt>
                  <dd className="mt-0.5 sm:mt-1 text-[13px] sm:text-[15px] font-semibold text-text-heading break-words min-w-0">{value}</dd>
                </div>
              ))}
            </dl>

            {/* The id is what <MobileReadDock> watches: the dock shows only
                while this row is off screen, so the primary action is never
                drawn twice and never out of reach on a phone. */}
            <div id="book-primary-actions" className="mt-5 sm:mt-7 flex flex-col gap-3 sm:flex-row">
              <Suspense
                fallback={
                  <>
                    <span className="inline-flex h-[52px] w-full sm:w-44 animate-pulse rounded-[14px] bg-paper" aria-hidden />
                    <span className="hidden sm:inline-flex h-[52px] w-32 animate-pulse rounded-[14px] bg-paper" aria-hidden />
                  </>
                }
              >
                <ActionButtons book={book} fileSrc={fileSrc as string | null} slug={slug} />
              </Suspense>
            </div>

            {book.tags && book.tags.length > 0 && (
              <div className="mt-6">
                <p className="text-[11px] font-bold uppercase tracking-[0.07em] text-text-muted mb-2.5">
                  {t("tags")}
                </p>
                <div className="flex flex-wrap gap-2">
                  {/* Tags route to /search (which matches title/description) —
                      /books has no tag filter, so linking there was a silent
                      dead end that returned the full unfiltered list. */}
                  {book.tags.map((tag: string) => (
                    <Link
                      key={tag}
                      href={`/search?q=${encodeURIComponent(tag)}`}
                      className="text-[12.5px] font-medium text-text-muted bg-paper border border-divider rounded-[7px] px-3 py-1 hover:bg-brand hover:text-brand-contrast hover:border-brand transition-colors"
                    >
                      {tag}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {readable && (
          <div id="reader" className="mt-8 sm:mt-12 mb-8 scroll-mt-24 w-full overflow-hidden">
            {/* Long reading sessions get a dedicated, chrome-light route. */}
            <div className="mb-2.5 flex justify-end">
              <Link
                href={`/books/${slug}/read`}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold text-brand transition-colors hover:bg-brand/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
              >
                <Icon name="external-link" className="text-[14px]" />
                {t("openFullReader")}
              </Link>
            </div>
            <Suspense
              fallback={
                <div className="aspect-[3/4] w-full animate-pulse rounded-[20px] bg-paper sm:aspect-video" aria-hidden />
              }
            >
              <ReaderSection book={book} fileSrc={fileSrc as string} />
            </Suspense>
          </div>
        )}

        {/* Physical Copies */}
        <PhysicalCopiesList copies={copies as any} />

        {/* Reviews — streamed (needs per-user data: own review, notes) */}
        {book.dbId && (
          <Suspense
            fallback={
              <div className="mt-8 sm:mt-12">
                <div className="mb-6 h-8 w-56 animate-pulse rounded-lg bg-paper" aria-hidden />
                <div className="h-48 animate-pulse rounded-[20px] bg-paper" aria-hidden />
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
            <BookTopics bookId={book.dbId} locale={locale} />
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
          />
        </Suspense>

        {/* Curriculum membership — self-fetching from one cached index, so a
            book taught in no path costs nothing. Streams like the blocks
            around it rather than holding up the record itself. */}
        <Suspense fallback={null}>
          <BookLearningPaths bookId={book.dbId} locale={locale} />
        </Suspense>

        {/* Related Books — self-fetching; stream after the main content */}
        <Suspense fallback={null}>
          <RelatedBooks
            currentSlug={book.slug}
            department={book.department}
            category={book.category}
            authors={bookAuthors}
            language={book.language}
            tags={book.tags ?? []}
          />
        </Suspense>
      </div>
    </article>
  );
}

// ── Streamed sections ─────────────────────────────────────────────────────────
// Each of these is an async Server Component rendered inside <Suspense>. They
// are the only place this route reads cookies/user state, so the shell above
// renders (and caches) independently of them.

async function HeroSubscribeBadge({ department }: { department: string }) {
  const user = await getSessionUser();
  if (!user) return null;
  const subscribed = await isSubscribed("department", department);
  return (
    <SubscribeButton
      filterType="department"
      filterValue={department}
      displayLabel={department}
      initialSubscribed={subscribed}
    />
  );
}

async function ResumeBanner({ bookId, slug }: { bookId: string; slug: string }) {
  const savedProgress = await getProgressOnce(bookId);
  if (!savedProgress || savedProgress.progressPct <= 0) return null;
  const t = await getTranslations("bookDetail");

  return (
    <div className="mt-4 sm:mt-6 flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4 rounded-[14px] border border-divider bg-brand/5 px-4 py-3 sm:py-3.5 min-w-0">
      <div className="min-w-0 flex-1 w-full">
        <p className="text-[13px] sm:text-[13.5px] font-bold text-brand truncate max-w-full">
          {t("continueReading")} — {savedProgress.progressPct}% {t("complete")}
        </p>
        <p className="mt-0.5 text-[11px] sm:text-[12px] text-brand/70 font-medium">
          {t("lastRead")} {" "}
          {savedProgress.lastReadAt
            ? new Date(savedProgress.lastReadAt).toLocaleDateString()
            : t("recently")}
        </p>
        {/* Progress bar — visible on all sizes */}
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-brand/10 border border-divider sm:hidden">
          <div
            className="h-full rounded-full bg-brand"
            style={{ width: `${savedProgress.progressPct}%` }}
          />
        </div>
      </div>
      <div className="hidden h-2 w-32 shrink-0 overflow-hidden rounded-full bg-brand/10 sm:block border border-divider">
        <div
          className="h-full rounded-full bg-brand"
          style={{ width: `${savedProgress.progressPct}%` }}
        />
      </div>
      <Link
        href={`/books/${slug}/read`}
        className="shrink-0 w-full sm:w-auto text-center rounded-[10px] bg-brand px-4 py-2 sm:py-2 text-[13px] font-bold text-brand-contrast transition hover:bg-brand-hover shadow-sm"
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
}: {
  book: BookWithSource;
  fileSrc: string | null;
  slug: string;
}) {
  const [t, tHome, locale] = await Promise.all([getTranslations("bookDetail"), getTranslations("home"), getLocale()]);
  const user = await getSessionUser();

  const [savedProgress, isSaved, listIds] = await Promise.all([
    book.dbId ? getProgressOnce(book.dbId) : Promise.resolve(null),
    book.dbId ? isBookSaved(book.dbId) : Promise.resolve(false),
    book.dbId && user ? getListsContainingBook(book.dbId) : Promise.resolve([]),
  ]);
  const resuming = !!(savedProgress && savedProgress.progressPct > 0);

  // One resolution for every control on this page, so a drawn button and a
  // served byte stream cannot disagree (0131 + 0151 + 0187).
  //
  // This section is per-viewer already (it reads the session), so for a
  // members-only book it asks the SAME question the file route asks, for
  // this reader — fresh, never cached. Only a members-only book pays for the
  // membership read; every other book resolves exactly as before.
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
  const notice = audienceNotice(access);
  const prefix = locale === "km" ? "/km" : "";

  return (
    <>
      {book.pdfUrl && access.canReadOnline ? (
        <>
          <Link
            href={`/books/${slug}/read`}
            className="inline-flex items-center justify-center gap-2.5 rounded-[14px] bg-brand px-6 py-3.5 text-[15px] font-bold text-brand-contrast transition-all hover:-translate-y-0.5 hover:bg-brand-hover hover:shadow-lg hover:shadow-brand/30"
          >
            <Icon name="pdf" className="text-[20px]" />
            {resuming ? t("continueReading") : t("readOnline")}
          </Link>
          {/* Phones only (lg:hidden inside). Fixed-position, so where it sits
              in this row does not affect the row's layout. */}
          <MobileReadDock
            watchId="book-primary-actions"
            href={`/books/${slug}/read`}
            label={resuming ? t("continueReading") : t("readOnline")}
            progressPct={resuming ? savedProgress!.progressPct : undefined}
            progressLabel={resuming ? tHome("readPct", { pct: savedProgress!.progressPct }) : undefined}
            askLabel={t("askAboutBook")}
          />
        </>
      ) : (
        <span className="inline-flex items-center justify-center gap-2 rounded-[14px] bg-paper border border-divider px-6 py-3.5 text-sm font-semibold text-text-muted">
          {notice ? t("membersOnly.badge") : t("pdfNotAvailable")}
        </span>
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
        />
      )}
      {book.dbId && (
        <SaveButton
          bookId={book.dbId}
          bookSlug={book.slug}
          initialSaved={isSaved}
          isLoggedIn={!!user}
        />
      )}
      {book.dbId && (
        <ReadingListButton
          recordId={book.dbId}
          isLoggedIn={!!user}
          initialListIds={listIds}
        />
      )}
      <ShareButton url={`${SITE_URL}/books/${slug}`} />
      {/* Says what the reader CAN do, in place of an action they cannot. No
          status code, no storage vocabulary — the reader is not being told
          about an error, they are being told what this book is. */}
      {book.pdfUrl && access.reason === "policy" && (
        <p className="basis-full text-[12.5px] font-semibold text-text-muted">
          <Icon name="eye" className="mr-1.5 align-[-2px] text-[15px]" aria-hidden="true" />
          {book.downloadDisabledReason?.trim() || t("readOnlineOnly")}
        </p>
      )}
      {/* Catalogue record only (0151). A different sentence from the one
          above, because it is a different fact: not "read it here but do not
          keep it", but "the library holds the record, not the file". The
          reader is pointed at what they CAN do — request it, or find a
          physical copy — which is why those sections stay on the page. */}
      {/* Members only (0187). Said in terms of what THIS reader can do next
          — sign in, request a membership, wait for the librarian — and never
          as an error. An admitted member is told why there is no download or
          offline copy, which is the same sentence for every member. */}
      {notice && (
        <p className="basis-full text-[12.5px] font-semibold text-text-muted">
          <Icon name="school" className="mr-1.5 align-[-2px] text-[15px]" aria-hidden="true" />
          {t(`membersOnly.${notice}`)}{" "}
          {notice === "signIn" && (
            // /auth is outside the locale scheme: a plain link, never the
            // locale-aware one, which would send it to /km/auth/login.
            <NextLink
              href={`/auth/login?callbackUrl=${encodeURIComponent(`${prefix}/books/${slug}`)}`}
              className="text-brand underline underline-offset-2"
            >
              {t("membersOnly.signInLink")}
            </NextLink>
          )}
          {(notice === "membership" || notice === "pending" || notice === "inactive") && (
            <Link href="/dashboard#institutional-membership-heading" className="text-brand underline underline-offset-2">
              {t("membersOnly.dashboardLink")}
            </Link>
          )}
        </p>
      )}
      {access.reason === "catalogue-only" && (
        <p className="basis-full text-[12.5px] font-semibold text-text-muted">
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
    <div id="reviews" className="mt-8 sm:mt-12 scroll-mt-24">
      <div className="mb-5 sm:mb-6 flex items-center justify-between">
        <h2 className="font-khmer-serif text-[22px] sm:text-[28px] font-bold text-text-heading">
          {t("readerReviews")}
          {reviews.length > 0 && (
            <span className="ml-2 sm:ml-2.5 text-sm sm:text-base font-semibold text-text-muted">({reviews.length})</span>
          )}
        </h2>
        {reviews.length > 0 && (
          <div className="flex items-center gap-1.5">
            <svg viewBox="0 0 24 24" className="h-5 w-5 fill-accent stroke-accent" strokeWidth={1}>
              <path d="m12 2 3 6.4 7 .8-5.2 4.8 1.4 6.9L12 17.4 5.8 21l1.4-6.9L2 9.2l7-.8L12 2Z" />
            </svg>
            <span className="text-sm font-bold text-text-heading">{avgRating.toFixed(1)}</span>
            <span className="text-sm text-text-muted">{t("average")}</span>
          </div>
        )}
      </div>

      <div className="flex flex-col-reverse gap-6 lg:grid lg:grid-cols-[1fr_360px]">
        <ReviewList reviews={reviews} totalCount={reviews.length} avgRating={avgRating} />
        <div className="lg:sticky lg:top-6 lg:self-start flex flex-col gap-4">
          {user ? (
            <ReviewForm
              bookId={book.dbId!}
              bookSlug={book.slug}
              existingRating={userReview?.rating}
              existingContent={userReview?.content}
            />
          ) : (
            <div className="rounded-[20px] border border-divider bg-bg-surface p-6 text-center shadow-sm">
              <Icon name="star" className="mb-3 text-4xl text-accent" />
              <h3 className="text-base font-bold text-text-heading">{t("leaveAReview")}</h3>
              <p className="mt-2 text-sm text-text-muted font-sans">
                {t("signInToReview")}
              </p>
              <NextLink
                href={`/auth/login?callbackUrl=${locale === "km" ? "/km" : ""}/books/${book.slug}#reviews`}
                className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-[12px] bg-brand text-sm font-bold text-brand-contrast transition hover:bg-brand-hover"
              >
                <Icon name="account" className="text-base" />
                {t("signInToReview")}
              </NextLink>
            </div>
          )}
          <CiteBook book={book} />
          {book.dbId && (
            <BookNotes
              bookId={book.dbId}
              initialContent={initialNote}
              isLoggedIn={!!user}
              bookSlug={book.slug}
            />
          )}
        </div>
      </div>
    </div>
  );
}
