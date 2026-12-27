// app/catalogs/[slug]/page.tsx
import { Link } from "@/i18n/navigation";
import { decodeSlugParam } from "@/lib/slug";
import { catalogRobots } from "@/lib/catalogs/indexability";
import { displayAuthorName } from "@/lib/catalogs/author-name";
import { catalogDisplayTitle, splitDisplayTitle } from "@/lib/catalogs/display-title";
import { fitDescription, fitTitle } from "@/lib/seo/text-fit";
import { brandSuffixFor, libraryNameFor } from "@/lib/seo/brand";
import { languageLabelKey } from "@/lib/catalogs/facets";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import { getTranslations } from "next-intl/server";
import { createPublicClient } from "@/lib/supabase/public";
import { TAGS } from "@/lib/cache/revalidate";
import PageJsonLd from "@/components/seo/PageJsonLd";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { contributorNodes } from "@/lib/seo/contributor";
import { getOrgIdentity, getSiteConfig } from "@/lib/system-settings/config";
import { SITE_URL } from "@/lib/seo/site";
import { localeAlternates, dropHreflangWhenNoindex } from "@/lib/seo/alternates";
import { buildOpenGraph, buildTwitter } from "@/lib/seo/open-graph";
import type { CatalogBook } from "@/lib/catalog";
import {
  computeCopyStats,
  getCatalogAvailability,
  normalizeCopyStatus,
  formatIsbn,
  titleMayBeHeld,
  DEFAULT_HOLDING_LIBRARY,
  AVAILABILITY_KEY,
  AVAILABILITY_TONE,
  COPY_STATUS,
  TONE_DOT,
} from "@/lib/catalog";
import SmartBookCover from "@/components/ui/books/SmartBookCover";
import CatalogAvailabilityNotice from "@/components/ui/books/CatalogAvailabilityNotice";
import CatalogHoldAction from "@/components/ui/books/CatalogHoldAction";
import CatalogDescription from "@/components/ui/books/CatalogDescription";
import { descriptionLength, descriptionParagraphs as toParagraphs } from "@/lib/catalogs/description-text";
import { kohaHoldsForReaders } from "@/lib/koha/patron-server";
import { kohaOpacRecordUrl } from "@/lib/opac/links";
import Image from "next/image";
import { BookMarked, Building2, CalendarDays, ChevronLeft, ChevronRight, Clock, ExternalLink, Globe, List, MapPin, MessageCircle } from "lucide-react";
import BreadcrumbNav from "@/components/ui/core/BreadcrumbNav";
import { digitalTwinSlug } from "@/lib/catalogs/digital-twin-index";
import { plusJakarta } from "@/app/fonts";
import { resolveLibraryStatus } from "@/lib/about/status";
import { listingNumber } from "@/lib/books/listing";
import { localizeDigits } from "@/components/ui/theses/record/display";
import { khmerLang } from "@/lib/catalogs/card-data";
import { parseBookContents } from "@/lib/catalogs/contents";
import { loanDays } from "@/lib/catalogs/loan-days";
import { inShelfOrder, parseCallNumber, shelfNeighbours, type ShelfRecord } from "@/lib/catalogs/shelf-order";
import { parseCatalogSubject } from "@/lib/catalogs/subject-label";
import { pagedScan } from "@/lib/db/paged-scan";
import OpenStatusText from "@/components/ui/home/OpenStatusText";
import { GHOST_ON_NAVY } from "@/components/ui/books/listing/EbooksHero";
import HelpBand from "@/components/ui/books/listing/HelpBand";
import PhotoBand from "@/components/ui/books/listing/PhotoBand";
import { AskAboutBookButton } from "@/components/ui/books/MobileReadDock";
import SectionNav, { type SectionNavItem } from "@/components/ui/record/SectionNav";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/components/ui/record/styles";
import BookContents from "@/components/ui/books/record/BookContents";
import CallNumberDock from "@/components/ui/books/record/CallNumberDock";
import CopyCallNumber from "@/components/ui/books/record/CopyCallNumber";
import FindOnShelf from "@/components/ui/books/record/FindOnShelf";
import Fold from "@/components/ui/books/record/Fold";
import type { Spine } from "@/components/ui/books/record/ShelfRow";
import { HEADING, LEAD, SECTION } from "@/components/ui/books/record/styles";
import "@/components/ui/books/listing/listing-motion.css";
import "./record.css";

export const revalidate = 300;

// `revalidate` alone does not cache a dynamic segment: Next 16 renders it per
// request unless the page opts into runtime ISR. An empty list builds nothing
// and caches each path on its first visit (see theses/[slug]/page.tsx).
export function generateStaticParams() {
  return [];
}

// ── Cached data access (public client → safe inside unstable_cache) ───────────

// The barcode is shown (PTEC, 2026-10-04): a reader can name the exact copy
// at the desk or search for it, and it is no secret — the column was always
// readable through the API under the table's public policy. It used to be
// hidden as "a desk identifier, not a reader's".
type PublicCopy = {
  id: string;
  call_number: string | null;
  barcode: string | null;
  shelf_location: string | null;
  holding_library: string | null;
  status: string | null;
  copy_number?: number | null;
  created_at: string;
};

const fetchCatalogRecord = (slug: string) =>
  unstable_cache(
    async () => {
      const supabase = createPublicClient();
      const { data: book } = await supabase
        .from("catalog_books")
        .select("*")
        .eq("slug", slug)
        .eq("is_active", true)
        .single();
      if (!book) return null;

      const { data: copies } = await supabase
        .from("catalog_copies")
        .select("*")
        .eq("catalog_book_id", book.id)
        .order("created_at", { ascending: true });

      return { book: book as CatalogBook, copies: (copies ?? []) as PublicCopy[] };
    },
    [`catalog-record-${slug}`],
    { revalidate: 300, tags: [TAGS.catalogBooks, TAGS.catalogBook(slug)] },
  )();

const fetchRelated = (bookId: string, category: string | null, author: string | null) =>
  unstable_cache(
    async () => {
      if (!category && !author) return [];
      const supabase = createPublicClient();
      const ors: string[] = [];
      const safe = (v: string) => v.replace(/[,()%.\\]/g, " ").replace(/\s+/g, " ").trim();
      if (category) ors.push(`category.eq.${safe(category)}`);
      if (author) ors.push(`author.ilike.%${safe(author)}%`);
      const { data } = await supabase
        .from("catalog_books")
        .select("id, title, slug, author, year, cover_url, cover_color, category")
        .eq("is_active", true)
        .neq("id", bookId)
        .or(ors.join(","))
        .order("created_at", { ascending: false })
        .limit(6);
      return data ?? [];
    },
    [`catalog-related-${bookId}`],
    { revalidate: 3600, tags: [TAGS.catalogBooks] },
  )();

/** The books of one Dewey hundred, in shelf order. Never larger than the catalogue. */
const SHELF_SCAN_CAP = 20_000;

const fetchShelf = (hundred: string) =>
  unstable_cache(
    async (): Promise<ShelfRecord[]> => {
      const supabase = createPublicClient();
      const { data, error } = await pagedScan<{ slug: string; title: string; author: string | null; ddc: string; copies_total: number | null }>(
        (from, to) =>
          supabase
            .from("catalog_books")
            .select("slug, title, author, ddc, copies_total")
            .eq("is_active", true)
            .like("ddc", `${hundred}%`)
            .order("id", { ascending: true })
            .range(from, to),
        SHELF_SCAN_CAP,
      );
      // Thrown, so an outage is not cached for an hour as an empty shelf.
      if (error) throw new Error(`[catalogs] shelf read failed: ${error.message}`);
      return inShelfOrder(
        data.map((r) => ({ slug: r.slug, title: r.title, author: r.author, callNumber: r.ddc, copies: r.copies_total ?? 0 })),
      );
    },
    [`catalog-shelf-${hundred}`],
    { revalidate: 3600, tags: [TAGS.catalogBooks] },
  )();

// ── Metadata ──────────────────────────────────────────────────────────────────

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; locale: string }>;
}): Promise<Metadata> {
  const { slug: rawSlug, locale } = await params;
  const slug = decodeSlugParam(rawSlug);
  const [record, org] = await Promise.all([fetchCatalogRecord(slug), getOrgIdentity()]);
  if (!record) return { title: "Book not found", robots: { index: false } };
  const { book } = record;

  // Admin SEO overrides (migration 0112) win; blank/whitespace falls back to the
  // auto-generated title/description so an empty field never blanks the tag.
  const seoTitle = book.seo_title?.trim();
  const seoDescription = book.seo_description?.trim();
  const ogImage = book.og_image?.trim() || book.cover_url;

  // Display title (ISBD " : " → ": ") and a byline in the page's language:
  // /km pages said "by" (docs/seo/AUDIT-VERIFICATION.md F9, N2). The author is
  // shown as catalogued — inverted names are a librarian's call, never ours.
  const displayTitle = catalogDisplayTitle(book.title);
  const byline = book.author ? (locale === "km" ? ` ដោយ ${book.author}` : ` by ${book.author}`) : "";
  const title = seoTitle || `${displayTitle}${byline}`;
  const desc =
    seoDescription ||
    (book.description
      ? fitDescription(book.description, locale)
      : locale === "km"
        ? `${displayTitle}${byline} — សៀវភៅក្នុង${libraryNameFor(org, locale)}។`
        : `Find ${displayTitle}${byline} at ${libraryNameFor(org, locale)}. View publication details, ISBN, call number, shelf location and current availability of physical copies.`);

  const alternates = localeAlternates(`/catalogs/${slug}`, locale);
  const canonicalUrl = alternates.canonical;

  // `images: []` used to be the else-branch here, and an EMPTY array replaces
  // the shared default rather than falling through to it — so a catalog record
  // with no cover published no og:image at all. buildOpenGraph owns the
  // fallback, so "no cover" now means the site card, as it does everywhere else.
  const openGraph = buildOpenGraph({
    locale,
    org,
    title,
    description: desc,
    type: "book" as const,
    url: canonicalUrl,
    image: ogImage,
    imageAlt: displayTitle,
  });

  return dropHreflangWhenNoindex({
    // "Title: Subtitle by Author" often exceeds a result line; the brand goes
    // first, never the title (lib/seo/text-fit.ts).
    title: fitTitle(title, { locale, brandSuffix: brandSuffixFor(org, locale) }),
    description: desc,
    alternates,
    // A record carrying nothing but title, author and a call number is a
    // shelf label, not a page worth ranking — and the PMB import produces
    // those in bulk. `app/sitemap.ts` asks the SAME function, so the sitemap
    // can never advertise a URL that then answers `noindex`.
    //
    // `follow` either way: the record's links to its subject and its copies
    // are still worth crawling, and the page still answers 200 to a reader.
    // The identity fields go WITH the description: a description is only
    // credited when it says something these do not already say. Omitting
    // them is not neutral — the gate would then have nothing to compare
    // against and answers `noindex` rather than crediting a template.
    robots: catalogRobots({
      // A record whose work is an e-book here is noindex; the e-book ranks
      // and this page links to it (Phase 2.7).
      digitalBookSlug: await digitalTwinSlug({ isbn: book.isbn, title: book.title, author: book.author }),
      description: book.description,
      title: book.title,
      author: book.author,
      category: book.category,
      department: book.department,
      ddc: book.ddc,
      publisher: book.publisher,
      shelfLocation: book.shelf_location,
    }),
    openGraph,
    twitter: buildTwitter({
      card: "summary_large_image",
      title,
      description: desc,
      images: openGraph.images,
    }),
  });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

// Status tokens (bg/border/text-{success,warning,danger,info}-*), which carry
// their own dark-mode values and AA contrast — not hand-picked palette steps.
const TONE_TEXT: Record<string, string> = {
  positive: "text-success-text",
  warning:  "text-warning-text",
  danger:   "text-danger-text",
  info:     "text-info-text",
  neutral:  "text-text-muted",
};

/** Past this many, the copies fold behind "Show all". */
const COPIES_SHOWN = 8;
/** How many spines stand on each side of this book. */
const NEIGHBOURS = 6;

/** The H1's size steps down with its length, so a long title keeps every word. */
function titleSize(title: string, km: boolean): string {
  if (title.length > 50) return km ? "text-[21px] leading-[1.6] xl:text-[34px]" : "text-[22px] leading-[1.18] xl:text-[36px]";
  return km ? "text-[25px] leading-[1.6] lg:text-[34px] xl:text-[46px] xl:leading-[1.5]" : "text-[27px] leading-[1.15] lg:text-[36px] xl:text-[48px] xl:leading-[1.1]";
}

// ── Page ──────────────────────────────────────────────────────────────────────

/** Past about two short paragraphs, a description folds behind "Read more". */
const DESCRIPTION_FOLD_CHARS = 900;

export default async function CatalogBookPage({
  params,
}: {
  params: Promise<{ slug: string; locale: string }>;
}) {
  const { slug: rawSlug, locale } = await params;
  const slug = decodeSlugParam(rawSlug);
  // getOrgIdentity() is cache()d, so resolving it here costs no extra query —
  // it is needed so a byline naming PTEC itself resolves to an @id reference
  // to #organization rather than minting a second node for the institution.
  const [record, t, tNav, org, cfg] = await Promise.all([
    fetchCatalogRecord(slug),
    getTranslations("catalogs"),
    getTranslations("nav"),
    getOrgIdentity(),
    getSiteConfig(),
  ]);

  if (!record) notFound();
  const { book: b, copies: allCopies } = record;
  const displayTitle = catalogDisplayTitle(b.title);
  // The same work in the digital library, when the ISBN or the title and
  // author identify exactly one e-book (lib/catalogs/digital-twin.ts).
  const twinSlug = await digitalTwinSlug({ isbn: b.isbn, title: b.title, author: b.author });

  // Withdrawn copies are internal history — never shown to readers.
  const copies = allCopies
    .filter((c) => normalizeCopyStatus(c.status) !== "withdrawn")
    .sort((a, c) => (a.copy_number ?? 1e9) - (c.copy_number ?? 1e9));

  const stats = computeCopyStats(copies);
  const availability = getCatalogAvailability(stats);
  // Distinct, non-empty: the column is a free text[] the admin and imports write.
  const keywords = [...new Set((b.keywords ?? []).map((k) => k?.trim()).filter((k): k is string => !!k))];
  // Koha Phase 10.2: "Place a hold" only on a Koha title with no copy on the
  // shelf, and only while holds are on (which needs live availability).
  const offerHold = b.koha_biblio_id != null && titleMayBeHeld(stats) && kohaHoldsForReaders();
  // This record's page in the Koha OPAC, by its stored Koha id — never a title
  // search. Null (no link) for a record Koha does not know.
  const kohaRecordUrl = kohaOpacRecordUrl(b.koha_biblio_id);
  const tone = AVAILABILITY_TONE[availability];

  const sortedCopies = [
    ...copies.filter((c) => normalizeCopyStatus(c.status) === "available"),
    ...copies.filter((c) => normalizeCopyStatus(c.status) !== "available"),
  ];

  // The class number and author letters; without them, the shelf mark stands in.
  const callNumber = b.ddc?.trim() || b.shelf_location?.trim() || null;
  const call = parseCallNumber(b.ddc);
  const [related, shelf] = await Promise.all([
    fetchRelated(b.id, b.category, b.author),
    // The neighbours are an extra: a failed read leaves them out.
    call
      ? fetchShelf(call.number[0]).catch((error: unknown) => {
          console.error(error);
          return [];
        })
      : [],
  ]);

  // The column is catalogued surname-first ("Martin, Ann M."); a reader is
  // shown "Ann M. Martin". Computed ONCE so the visible byline, the
  // JSON-LD Person and the metadata row can never disagree. A byline that
  // does not state where its surname ends comes back unchanged — see
  // lib/catalogs/author-name.ts.
  const authorDisplay = displayAuthorName(b.author);
  // A description that is the book's contents page is shown as one.
  const contents = parseBookContents(b.description);
  const descriptionParagraphs = toParagraphs(contents ? contents.summary : b.description);

  const langLabel = (lang?: string | null) => (lang?.trim() ? t(`detail.${languageLabelKey(lang)}`) : null);

  // JSON-LD: only factual values from the record. PTEC is the holding library,
  // never the publisher — publisher appears only when the record has one.
  const bookSchema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Book",
    name: displayTitle,
    url: `${SITE_URL}/catalogs/${b.slug}`,
    inLanguage: b.language || undefined,
    author: contributorNodes(authorDisplay, org).length > 0
      ? contributorNodes(authorDisplay, org)
      : undefined,
    isbn: b.isbn || undefined,
    datePublished: b.year ? String(b.year) : undefined,
    description: b.description || undefined,
    image: b.cover_url || undefined,
    publisher: b.publisher ? { "@type": "Organization", name: b.publisher } : undefined,
  };
  Object.keys(bookSchema).forEach((k) => bookSchema[k] === undefined && delete bookSchema[k]);

  const km = locale === "km";
  const num = (n: number) => listingNumber(n, locale);
  const { main: titleMain, subtitle } = splitDisplayTitle(displayTitle);
  const subject = b.category ? parseCatalogSubject(b.category) : null;
  const language = langLabel(b.language);
  const canBorrow = availability === "available";
  const days = canBorrow ? loanDays(b.language) : null;
  const loanLine = days && t(b.language?.trim().toLowerCase() === "km" ? "record.loanKm" : "record.loanEn", { students: num(days.students), staff: num(days.staff) });
  const statusLabel = t(`avail.${AVAILABILITY_KEY[availability]}`);
  const copiesIn = t("record.copiesIn", { available: stats.available, total: stats.total });
  const note = {
    available: null,
    reference_only: t("record.referenceNote"),
    on_loan: offerHold ? null : t("record.allOut"),
    processing: t("record.unavailableNote"),
    unavailable: t("record.unavailableNote"),
    no_copies: t("detail.noCopiesBody"),
  }[availability];

  const neighbours = shelfNeighbours(shelf, b.slug, NEIGHBOURS);
  const spine = (r: ShelfRecord, current: boolean): Spine[] => {
    const parsed = parseCallNumber(r.callNumber);
    if (!parsed) return [];
    const copyCount = localizeDigits(t("record.copyCount", { count: r.copies }), locale);
    const author = displayAuthorName(r.author);
    return [{ slug: r.slug, title: catalogDisplayTitle(r.title), ...parsed, meta: author ? `${author} · ${copyCount}` : copyCount, current }];
  };
  const spines = [
    ...neighbours.before.flatMap((r) => spine(r, false)),
    ...spine({ slug: b.slug, title: b.title, author: b.author, callNumber: b.ddc ?? "", copies: stats.total }, true),
    ...neighbours.after.flatMap((r) => spine(r, false)),
  ];

  // A column the copies all agree on is said once, above the table.
  const holdings = sortedCopies.map((c) => ({
    callNumber: c.call_number?.trim() || b.ddc?.trim() || null,
    shelf: c.shelf_location?.trim() || b.shelf_location?.trim() || null,
    library: !c.holding_library || c.holding_library === DEFAULT_HOLDING_LIBRARY ? libraryNameFor(org, locale) : c.holding_library,
  }));
  const varies = (key: "callNumber" | "shelf" | "library") => new Set(holdings.map((h) => h[key])).size > 1;
  const showCall = varies("callNumber") || varies("library") || !holdings[0]?.callNumber;
  const showLibrary = showCall && varies("library");
  // The borrow card already names the record's own shelf mark.
  const showShelf = varies("shelf") || (holdings[0]?.shelf ?? null) !== (b.shelf_location?.trim() || null);

  const sections: SectionNavItem[] = [
    ...(contents ? [{ id: "inside", label: t("record.insideHeading") }] : descriptionParagraphs.length > 0 ? [{ id: "about", label: t("record.aboutHeading") }] : []),
    ...(callNumber ? [{ id: "shelf", label: t("record.shelfHeading") }] : []),
    { id: "copies", label: t("record.copiesTitle") },
  ];

  const metaFields = [
    // Always rendered, even with no author: a catalogue record that simply
    // omits the row reads as "we forgot to fill this in". The placeholder is
    // a LABEL — the database stores null, and the JSON-LD below emits no
    // author node at all, so nothing machine-readable claims a person.
    { label: t("detail.author"),      value: authorDisplay || t("detail.noAuthorListed") },
    { label: t("detail.language"),    value: langLabel(b.language) },
    { label: t("detail.year"),        value: b.year },
    { label: t("detail.isbn"),        value: formatIsbn(b.isbn) },
    { label: t("detail.publisher"),   value: b.publisher },
    { label: t("detail.category"),    value: b.category },
    { label: t("detail.ddc"),         value: b.ddc },
    { label: t("detail.department"),  value: b.department },
    { label: t("detail.totalCopies"), value: stats.total > 0 ? num(stats.total) : null },
  ].filter((f) => f.value);

  const catalogBreadcrumbSchema = breadcrumbSchema([
    { name: t("detail.home"), path: "/" },
    { name: t("title"), path: "/catalogs" },
    { name: displayTitle },
  ], { locale, pageUrl: `${SITE_URL}${locale === "km" ? "/km" : ""}/catalogs/${b.slug}` });

  const relatedHref = b.category ? `/catalogs?category=${encodeURIComponent(b.category)}` : null;
  // The card's one main action: the call number, or a person when there is none.
  const canCopy = callNumber !== null && stats.total > 0;
  const askLabel = t("record.askAssistant");
  const navy = "[--focus-color:var(--color-white)]";

  return (
    <div className={`${plusJakarta.variable} min-h-screen bg-bg-body font-ui`}>
      <PageJsonLd nodes={[bookSchema, catalogBreadcrumbSchema]} />

      {/* ── Hero: what the book is, and whether it can be borrowed ── */}
      <PhotoBand
        labelledBy="record-title"
        className="cr-hero"
        photo={
          <Image
            src="/images/catalogs/catalog-hero-4k.jpg"
            alt=""
            fill
            sizes="100vw"
            // Always under a navy veil (≥ 60%).
            quality={70}
            className="object-cover object-[50%_35%]"
          />
        }
      >
        <div className="page-container pb-8 pt-6 lg:pb-14 lg:pt-7">
          <BreadcrumbNav className="flex min-w-0 items-center gap-1.5 text-[14px] text-white/80">
            <Link href="/" className={`shrink-0 rounded-sm underline-offset-4 hover:text-white hover:underline ${navy}`}>{t("detail.home")}</Link>
            <ChevronRight aria-hidden className="size-3.5 shrink-0 text-white/55" />
            <Link href="/catalogs" className={`shrink-0 rounded-sm underline-offset-4 hover:text-white hover:underline ${navy}`}>{t("detail.library")}</Link>
            <ChevronRight aria-hidden className="size-3.5 shrink-0 text-white/55" />
            <span aria-current="page" className="truncate font-semibold text-white">{titleMain}</span>
          </BreadcrumbNav>

          <div className="mt-6 grid grid-cols-[116px_minmax(0,1fr)] items-center gap-x-[18px] gap-y-6 sm:grid-cols-[160px_minmax(0,1fr)] sm:gap-x-7 lg:mt-8 lg:grid-cols-[190px_minmax(0,1fr)_330px] lg:gap-x-8 xl:grid-cols-[252px_minmax(0,1fr)_372px] xl:gap-x-12">
            <div className={`cr-cover relative overflow-hidden ${b.cover_url ? "aspect-[2/3]" : "aspect-[3/4]"}`}>
              <SmartBookCover
                coverUrl={b.cover_url}
                title={titleMain}
                author={authorDisplay}
                category={b.category}
                callNumber={b.shelf_location}
                seed={b.id}
                variant="catalog-detail"
                sizes="(min-width: 1280px) 252px, (min-width: 1024px) 190px, (min-width: 640px) 160px, 116px"
                priority
                unoptimized
              />
            </div>

            <div className="eb-in min-w-0 [--eb-d:80ms]">
              {subject && relatedHref && (
                <Link
                  href={relatedHref}
                  lang={khmerLang(subject.name)}
                  className={`rounded-sm text-[13.5px] font-semibold leading-[1.8] text-gold-200 underline decoration-gold-200/40 underline-offset-[5px] hover:decoration-gold-200 lg:text-[15px] ${navy}`}
                >
                  {subject.code ? `${subject.code} ${subject.name}` : subject.name}
                </Link>
              )}
              <h1
                id="record-title"
                lang={khmerLang(titleMain)}
                className={`mt-1.5 text-balance break-words font-record font-bold text-white lg:mt-2.5 ${titleSize(titleMain, !!khmerLang(titleMain))}`}
              >
                {titleMain}
                {subtitle && (
                  <>
                    <span className="sr-only">: </span>
                    <span
                      lang={khmerLang(subtitle)}
                      className="mt-2 block text-pretty font-ui text-[15px] font-medium leading-[1.5] text-white/85 lg:mt-3 lg:text-[19px] [&:lang(km)]:leading-[1.8]"
                    >
                      {subtitle}
                    </span>
                  </>
                )}
              </h1>
              <p
                lang={khmerLang(authorDisplay)}
                className={`mt-2 text-[15.5px] leading-[1.7] lg:text-[18px] ${authorDisplay ? "font-medium text-white/90" : "text-white/75"}`}
              >
                {authorDisplay || t("detail.noAuthorListed")}
              </p>
              <div className="max-sm:hidden">
                <HeroFacts language={language} year={b.year} department={b.department} />
              </div>
              {twinSlug && (
                <p className="mt-3 flex flex-wrap items-center gap-x-2 text-[14.5px] leading-[1.7] text-white/80">
                  {t("detail.digitalTwinLabel")}
                  <Link href={`/books/${twinSlug}`} className={`rounded-sm font-semibold text-gold-200 underline-offset-4 hover:underline ${navy}`}>
                    {t("detail.digitalTwinCta")} →
                  </Link>
                </p>
              )}
              <div className="mt-6 hidden flex-wrap gap-2.5 lg:flex">
                {contents ? (
                  <a href="#inside" className={GHOST_ON_NAVY}>
                    <List aria-hidden className="size-4" />
                    {t("record.insideCta")}
                  </a>
                ) : (
                  callNumber && (
                    <a href="#shelf" className={GHOST_ON_NAVY}>
                      <MapPin aria-hidden className="size-4" />
                      {t("record.shelfHeading")}
                    </a>
                  )
                )}
                {canCopy && (
                  <Link href="/contact" className={GHOST_ON_NAVY}>
                    <MessageCircle aria-hidden className="size-4" />
                    {t("record.askLibrarian")}
                  </Link>
                )}
              </div>
            </div>

            <div className="col-span-2 sm:hidden">
              <HeroFacts language={language} year={b.year} department={b.department} />
            </div>

            {/* The borrow card. `#where` is where /search's "Where to find it"
                lands: call number, shelf and what is known of availability. */}
            <div
              id="where"
              className="eb-in col-span-2 scroll-mt-24 rounded-2xl bg-bg-surface p-5 text-text-heading shadow-[0_30px_60px_-30px_rgba(6,11,26,.7)] [--eb-d:160ms] sm:p-[26px] lg:col-span-1"
            >
              <p className={`flex items-center gap-2 text-[15px] font-semibold leading-[1.6] ${TONE_TEXT[tone]}`}>
                <span aria-hidden className={`size-2 shrink-0 rounded-full ${TONE_DOT[tone]}`} />
                {statusLabel}
              </p>
              {stats.total > 0 && (
                <p className="text-[14px] leading-[1.6] text-text-muted">
                  {localizeDigits(availability === "reference_only" ? t("record.copyCount", { count: stats.total }) : copiesIn, locale)}
                </p>
              )}

              {callNumber && (
                <>
                  <p className="mt-4 text-[14px] font-medium leading-[1.6] text-text-muted">
                    {b.ddc?.trim() ? t("detail.callNumber") : t("detail.shelf")}
                  </p>
                  <p className="break-words font-record text-[40px] font-bold leading-[1.2] text-brand xl:text-[46px]">
                    {call ? (
                      <>
                        {call.number}{" "}
                        <span lang={khmerLang(call.letters)} className="text-gold-700 dark:text-gold-300">{call.letters}</span>
                      </>
                    ) : (
                      callNumber
                    )}
                  </p>
                </>
              )}
              {b.ddc?.trim() && b.shelf_location?.trim() && (
                <p className="text-[14.5px] leading-[1.6] text-text-body">
                  {t("detail.shelf")}: <span className="font-semibold text-text-heading">{b.shelf_location}</span>
                </p>
              )}

              {note && <p className="mt-3 text-[14.5px] leading-[1.65] text-text-body">{note}</p>}
              {stats.total > 0 && (
                <CatalogAvailabilityNotice text={t("availabilityNotice")} plain className="mt-3" />
              )}
              {offerHold && <CatalogHoldAction slug={b.slug} />}

              <div className="mt-4 flex flex-col gap-2.5">
                <div className="flex gap-2.5">
                  {canCopy ? (
                    <CopyCallNumber
                      value={callNumber}
                      label={t("record.copyCallNumber")}
                      copiedLabel={t("record.copied")}
                      className="flex-1"
                    />
                  ) : (
                    <Link href="/contact" className={`${BUTTON_PRIMARY} flex-1`}>
                      <MessageCircle aria-hidden />
                      {t("record.askLibrarian")}
                    </Link>
                  )}
                  <AskAboutBookButton label={askLabel} className="lg:hidden" />
                </div>
                {/* The same record in the Koha OPAC, where a reader signs in for
                    loans and holds. nofollow: this page is `noindex, follow`, and
                    the OPAC (two Plack workers, noindex itself) has no use for a
                    crawler walking every record into it. */}
                {kohaRecordUrl && (
                  <a
                    href={kohaRecordUrl}
                    target="_blank"
                    rel="nofollow noopener noreferrer"
                    className={BUTTON_SECONDARY}
                  >
                    {t("detail.viewInOpac")}
                    <ExternalLink aria-hidden />
                    <span className="sr-only">({tNav("opensNewTab")})</span>
                  </a>
                )}
              </div>

              <ul className="mt-5 space-y-2 border-t border-divider pt-4 text-[14px] leading-[1.6] text-text-body">
                {loanLine && (
                  <li className="flex gap-2.5">
                    <BookMarked aria-hidden className="mt-[3px] size-4 shrink-0 text-gold-700 dark:text-gold-300" />
                    {loanLine}
                  </li>
                )}
                <li className="flex gap-2.5">
                  <Clock aria-hidden className="mt-[3px] size-4 shrink-0 text-gold-700 dark:text-gold-300" />
                  <OpenStatusText
                    initialStatus={resolveLibraryStatus(new Date(), cfg.hours.openingHoursSpec, cfg.hours.closures)}
                    spec={[...cfg.hours.openingHoursSpec]}
                    closures={cfg.hours.closures}
                    locale={km ? "km" : "en"}
                  />
                </li>
              </ul>
            </div>
          </div>
        </div>
      </PhotoBand>

      <div className="page-container py-10 lg:py-16">
        <div className="grid gap-14 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-x-14 xl:gap-x-[72px]">
          {/* On a phone the details come after the copies. */}
          <aside className="order-last flex flex-col gap-8 lg:order-none lg:self-start lg:[@media(min-height:820px)]:sticky lg:[@media(min-height:820px)]:top-[96px]">
            {sections.length > 1 && (
              <div className="hidden lg:block">
                <SectionNav items={sections} variant="rail" motion />
              </div>
            )}

            <section aria-labelledby="details-title">
              <h2 id="details-title" className="text-[20px] font-bold leading-[1.6] text-brand lg:text-[15px]">{t("detail.detailsHeading")}</h2>
              <dl className="mt-2 text-[14.5px] leading-[1.6] lg:text-[14px]">
                {metaFields.map(({ label, value }) => (
                  <div key={label} className="grid grid-cols-[104px_minmax(0,1fr)] gap-3 border-b border-divider py-2.5 lg:grid-cols-[92px_minmax(0,1fr)]">
                    <dt className="text-text-muted">{label}</dt>
                    <dd className="break-words font-medium text-text-heading">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* Keywords: each one searches the Physical Library for it */}
            {keywords.length > 0 && (
              <section aria-labelledby="keywords-title">
                <h2 id="keywords-title" className="text-[20px] font-bold leading-[1.6] text-brand lg:text-[15px]">{t("detail.keywordsHeading")}</h2>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {keywords.map((k) => (
                    <li key={k}>
                      <Link
                        href={`/catalogs?q=${encodeURIComponent(k)}&in=subject`}
                        lang={khmerLang(k)}
                        className="focus-field inline-flex min-h-9 items-center rounded-lg border border-divider px-3 py-1 text-[14px] leading-[1.6] text-text-body transition-colors hover:border-brand hover:text-brand"
                      >
                        {k}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <Link
              href="/catalogs"
              className="focus-field inline-flex items-center gap-1.5 self-start rounded-sm text-[14.5px] font-semibold text-brand underline-offset-4 hover:underline print:hidden"
            >
              <ChevronLeft aria-hidden className="size-4" />
              {t("detail.back")}
            </Link>
          </aside>

          <div className="min-w-0 space-y-14 lg:space-y-[72px]">
            {contents ? (
              <BookContents contents={contents} summary={descriptionParagraphs.map((lines) => lines.join(" "))} locale={locale} />
            ) : (
              descriptionParagraphs.length > 0 && (
                <section id="about" aria-labelledby="about-title" className={SECTION}>
                  <h2 id="about-title" className={`${HEADING} mb-4`}>{t("record.aboutHeading")}</h2>
                  <CatalogDescription
                    paragraphs={descriptionParagraphs}
                    collapsible={descriptionLength(descriptionParagraphs) > DESCRIPTION_FOLD_CHARS}
                    showMoreLabel={t("detail.descriptionShowMore")}
                    showLessLabel={t("detail.descriptionShowLess")}
                  />
                </section>
              )
            )}

            {callNumber && (
              <FindOnShelf
                call={call}
                subject={call && subject?.code?.[0] === call.number[0] ? subject.name : null}
                spines={spines}
                days={days}
                locale={locale}
              />
            )}

            <section id="copies" aria-labelledby="copies-title" className={SECTION}>
              <h2 id="copies-title" className={HEADING}>{t("record.copiesTitle")}</h2>
              {sortedCopies.length === 0 ? (
                <p className={LEAD}>{t("detail.noCopiesBody")}</p>
              ) : (
                <>
                  {!showCall && (
                    <p className={LEAD}>
                      {localizeDigits(
                        t("record.copiesSame", { count: sortedCopies.length, library: holdings[0].library, callNumber: "\u0000" }),
                        locale,
                      ).replace("\u0000", () => holdings[0].callNumber ?? "")}
                    </p>
                  )}
                  <Fold
                    active={sortedCopies.length > COPIES_SHOWN}
                    moreLabel={t("record.showAllCopies", { count: num(sortedCopies.length) })}
                    lessLabel={t("record.showFewer")}
                  >
                    <div className="mt-5 overflow-x-auto rounded-2xl border border-divider bg-bg-surface">
                      <table className="w-full text-left text-[15px] leading-[1.6]">
                        <caption className="sr-only">{t("record.copiesTitle")}</caption>
                        <thead className="bg-paper text-[14px] text-text-muted">
                          <tr>
                            <th scope="col" className={CELL}>{t("record.copyColumn")}</th>
                            {showCall && <th scope="col" className={CELL}>{t("detail.callNumber")}</th>}
                            <th scope="col" className={CELL}>{t("detail.barcode")}</th>
                            {showShelf && <th scope="col" className={CELL}>{t("detail.shelf")}</th>}
                            {showLibrary && <th scope="col" className={CELL}>{t("detail.holdingLibrary")}</th>}
                            <th scope="col" className={CELL}>{t("detail.status")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sortedCopies.map((copy, idx) => {
                            const { publicKey, tone: copyTone } = COPY_STATUS[normalizeCopyStatus(copy.status)];
                            const at = holdings[idx];
                            return (
                              <tr key={copy.id} className={`border-t border-divider ${idx >= COPIES_SHOWN ? "cr-extra" : ""}`}>
                                <th scope="row" className={`${CELL} whitespace-nowrap font-semibold text-text-heading`}>
                                  {t("detail.copyNumber", { number: num(copy.copy_number ?? idx + 1) })}
                                </th>
                                {showCall && <td className={CELL}>{at.callNumber ?? <span aria-hidden className="text-text-muted">—</span>}</td>}
                                <td className={`${CELL} tabular-nums`}>
                                  {copy.barcode ?? <span aria-hidden className="text-text-muted">—</span>}
                                </td>
                                {showShelf && <td className={CELL}>{at.shelf ?? <span aria-hidden className="text-text-muted">—</span>}</td>}
                                {showLibrary && <td className={CELL}>{at.library}</td>}
                                {/* Always the words and a dot — never colour alone. */}
                                <td className={`${CELL} font-medium ${TONE_TEXT[copyTone]}`}>
                                  <span className="inline-flex items-center gap-2">
                                    <span aria-hidden className={`size-2 shrink-0 rounded-full ${TONE_DOT[copyTone]}`} />
                                    {t(`copyStatus.${publicKey}`)}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </Fold>
                </>
              )}
            </section>
          </div>
        </div>

        {related.length > 0 && (
          <section aria-labelledby="related-title" className="mt-14 lg:mt-20 print:hidden">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h2 id="related-title" className={HEADING}>{t("detail.relatedHeading")}</h2>
              {relatedHref && (
                <Link href={relatedHref} className="focus-field rounded-sm text-[14.5px] font-semibold leading-[1.7] text-brand underline-offset-4 hover:underline">
                  {t("record.seeAllSubject")}
                </Link>
              )}
            </div>
            <ul className="-mx-[var(--page-gutter)] mt-5 flex snap-x gap-4 overflow-x-auto px-[var(--page-gutter)] pb-2 [scrollbar-width:none] scroll-px-[var(--page-gutter)] lg:mx-0 lg:grid lg:grid-cols-6 lg:gap-6 lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden">
              {related.map((r) => {
                const title = catalogDisplayTitle(r.title);
                const author = displayAuthorName(r.author);
                return (
                  <li key={r.id} className="w-[148px] shrink-0 snap-start lg:w-auto">
                    <Link href={`/catalogs/${r.slug}`} className="focus-field group block rounded-lg">
                      <div className="relative aspect-[3/4] overflow-hidden rounded-lg shadow-[0_10px_22px_-12px_rgb(14_27_63/0.45)] transition-transform duration-300 group-hover:-translate-y-1 motion-reduce:transform-none">
                        <SmartBookCover
                          coverUrl={r.cover_url}
                          title={title}
                          category={r.category}
                          seed={r.id}
                          variant="catalog"
                          sizes="(min-width: 1024px) 200px, 148px"
                          unoptimized
                        />
                      </div>
                      <p
                        lang={khmerLang(title)}
                        className="mt-3 line-clamp-2 text-[15px] font-semibold leading-[1.45] text-text-heading transition-colors group-hover:text-brand [&:lang(km)]:font-kh [&:lang(km)]:leading-[1.75]"
                      >
                        {title}
                      </p>
                      {author && <p lang={khmerLang(author)} className="mt-0.5 truncate text-[14px] leading-[1.7] text-text-muted">{author}</p>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      <HelpBand
        km={km}
        className="cr-help"
        photo={<Image src="/images/catalogs/catalog-shelves.jpg" alt="" fill sizes="100vw" quality={70} className="object-cover" />}
        labels={{ title: t("record.helpTitle"), text: t("record.helpText"), ask: t("record.askLibrarian") }}
      />

      {canCopy && (
        <CallNumberDock
          watchId="where"
          callNumber={callNumber}
          status={statusLabel}
          copyLabel={t("record.copyShort")}
          copiedLabel={t("record.copied")}
          askLabel={askLabel}
        />
      )}
    </div>
  );
}

const CELL = "px-4 py-3 font-medium sm:px-[22px]";

/** Language, year and department, white on the hero. */
function HeroFacts({ language, year, department }: { language: string | null; year: number | null; department: string | null }) {
  const facts = [
    [Globe, language],
    [CalendarDays, year],
    [Building2, department],
  ] as const;
  if (!facts.some(([, value]) => value)) return null;
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-1.5 text-[15px] font-medium leading-[1.6] text-white sm:mt-4">
      {facts.map(([Icon, value]) =>
        value ? (
          <li key={value} className="flex items-center gap-2">
            <Icon aria-hidden className="size-4 shrink-0 text-gold-200" />
            {value}
          </li>
        ) : null,
      )}
    </ul>
  );
}
