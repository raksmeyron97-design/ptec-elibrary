import { Suspense, cache } from "react";
import { decodeSlugParam } from "@/lib/slug";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import NextLink from "next/link";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { AppRole } from "@/lib/types/roles";
import { ADMIN_PANEL_ROLES } from "@/lib/types/roles";
import { getPublicationBySlug, getPublicationFigures, getPublicationTables } from "@/app/actions/publications";
import { articleIsOpenAccess } from "@/lib/journals/open-access";
import type { PublicationAffiliation } from "@/lib/publications";
import { toCitationLine, citationYear, authorList } from "@/lib/citations";
import PublicationViewPing from "@/components/ui/publications/PublicationViewPing";
import PDFPreviewSection from "@/components/ui/publications/PDFPreviewSection";
import ReferencesSection from "@/components/ui/publications/ReferencesSection";
import TableOfContentsSection from "@/components/ui/publications/TableOfContentsSection";
import LearningOutcomesSection from "@/components/ui/publications/LearningOutcomesSection";
import AuthorBiosSection from "@/components/ui/publications/AuthorBiosSection";
import PublicationFAQ from "@/components/ui/publications/PublicationFAQ";
import ArticleMediaProvider from "@/components/ui/publications/ArticleMedia";
import PublicationFigures from "@/components/ui/publications/PublicationFigures";
import PublicationTables from "@/components/ui/publications/PublicationTables";
import SimilarBooks from "@/components/ui/publications/SimilarBooks";
import PublicationReviewsSection from "@/components/ui/publications/PublicationReviewsSection";
import { getPublicationRatingStats } from "@/app/actions/publication-reviews";
import PublicationAbstractSection from "@/components/ui/publications/PublicationAbstractSection";
import ArticleHeader, { ARTICLE_TITLE_ID } from "@/components/ui/publications/article/ArticleHeader";
import ArticleSectionHeading from "@/components/ui/publications/article/ArticleSectionHeading";
import ArticleKeywords, { TermLinks } from "@/components/ui/publications/article/ArticleKeywords";
import ArticleAccessPanel from "@/components/ui/publications/article/ArticleAccessPanel";
import CitePanel from "@/components/ui/record/CitePanel";
import DetailsTable, { type DetailsRow } from "@/components/ui/record/DetailsTable";
import SectionNav, { type SectionNavItem } from "@/components/ui/record/SectionNav";
import { BUTTON_QUIET, SECTION, SECTION_HEADING_LATIN_FIRST } from "@/components/ui/record/styles";
import { articleAccess, articleAccessNote } from "@/lib/publications/article-access";
import { articleCitations } from "@/lib/publications/article-cite";
import ArticlePrevNext from "@/components/ui/publications/article/ArticlePrevNext";
import ArticleScholarship from "@/components/ui/publications/article/ArticleScholarship";
import ArticleMobileDock from "@/components/ui/publications/article/ArticleMobileDock";
import {
  academicTextToPlainText,
  collectCitationOccurrences,
} from "@/lib/publications/citations";
import {
  getRelatedPublications,
  getLibraryFallbackBooks,
  getJournalSiblings,
  getAuthorOtherWorks,
  relatedToItems,
} from "@/lib/publications/related";
import {
  affiliationMarkers,
  articleDates,
  articleSections,
  type ArticleSectionId,
  dedupeScholarship,
  type ArticleSectionFlags,
} from "@/lib/publications/article-layout";
import { reviewsEnabled, aggregateRatingAllowed } from "@/lib/reviews/policy";
import PageJsonLd from "@/components/seo/PageJsonLd";
import ResourceConnections from "@/components/seo/ResourceConnections";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { citationLocale, publicationScholarMeta } from "@/lib/seo/citation";
import { doiUrl, isValidIssn, normalizeDoi, normalizeIssn } from "@/lib/seo/identifiers";
import {
  buildPublicationMetadata,
  publicationJsonLd,
  type PublicationSeoInput,
} from "@/lib/seo/publication-seo";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth/session";
import { SITE_URL } from "@/lib/seo/site";
import { ArrowLeft, Pencil } from "lucide-react";
import { getOrgIdentity, getSiteConfig } from "@/lib/system-settings/config";
import type { OrgIdentity } from "@/lib/system-settings/org-identity";
import { publicationContributorViews } from "@/lib/publications/contributors";
import { getArticleJournalContext, getIssue, type ArticleJournalContext as JournalContext } from "@/lib/journals/data";
import { issueNeighbours } from "@/lib/journals/order";
import MetricsLink from "@/components/metrics/public/MetricsLink";
import { articlePath, issuePath, journalFilterPath, journalPath, JOURNALS_PATH } from "@/lib/journals/urls";
import { formatJournalDate, issueLabel, issueYear, journalTitle, languageName, officialTitleKm } from "@/lib/journals/types";
import BreadcrumbNav from "@/components/ui/core/BreadcrumbNav";

/**
 * Adapt a Publication row into the typed, browser-safe SEO input.
 *
 * `contributors` is the SEO 3.2 half: the article's authorship relation
 * (0052's `publication_authorships`, already ordered and identified) expressed
 * as contributor views, so the builder spends a decision already made instead
 * of re-classifying the comma-joined byline those same rows produced. When the
 * query did not embed authorships the views are empty and `authors` carries
 * the page, exactly as before.
 */
function toPublicationSeoInput(
  pub: import("@/lib/publications").Publication,
  org?: OrgIdentity,
  ctx?: JournalContext | null,
): PublicationSeoInput {
  const contributors = publicationContributorViews(pub, org);
  return {
    journalRef: ctx
      ? {
          slug: ctx.journal.slug,
          title: ctx.journal.title,
          titleKm: officialTitleKm(ctx.journal),
          issn: ctx.journal.issn,
          eIssn: ctx.journal.e_issn,
          printIssn: ctx.journal.print_issn,
          publisher: ctx.journal.publisher_name,
          issue: ctx.issue
            ? {
                slug: ctx.issue.slug,
                issueNumber: ctx.issue.issue_number,
                volumeNumber: ctx.issue.volume?.volume_number ?? null,
                title: ctx.issue.title,
                datePublished: ctx.issue.published_date,
              }
            : null,
        }
      : null,
    slug: pub.slug,
    title: pub.title,
    titleKm: pub.title_km,
    abstractText: academicTextToPlainText(pub.abstract, pub.references),
    authors: authorList(pub),
    contributors: contributors.length > 0 ? contributors : null,
    journalName: pub.journal_name,
    volume: pub.volume,
    issue: pub.issue_no,
    pageStart: pub.page_start,
    pageEnd: pub.page_end,
    doi: pub.doi,
    issn: pub.issn,
    // The article's OWN date — never the repository import timestamp (created_at).
    publicationDate: pub.publication_date ?? pub.published_at,
    keywords: pub.keywords,
    subjects: pub.subjects,
    publisher: pub.publisher,
    license: pub.license,
    copyright: pub.copyright,
    language: pub.language,
    coverUrl: pub.cover_url,
  };
}

export const revalidate = 3600;

type PageProps = { params: Promise<{ slug: string; locale: string }> };

// generateMetadata and the page render both need the publication;
// React cache() collapses them into one query per request.
const getPublicationOnce = cache(getPublicationBySlug);

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug: rawSlug, locale } = await params;
  const slug = decodeSlugParam(rawSlug);
  const { data: pub } = await getPublicationOnce(slug);

  if (!pub) {
    return { title: "Article not found" };
  }

  // Typed, localized metadata (validated identifiers, Khmer-aware). Google
  // Scholar citation_* tags are merged in via `other`.
  const metaOrg = await getOrgIdentity();
  const base = buildPublicationMetadata(
    toPublicationSeoInput(pub, metaOrg),
    locale,
    { seoTitle: pub.seo_title, seoDescription: pub.seo_description, ogImage: pub.og_image },
    metaOrg,
  );
  // A PDF is named to Google Scholar only when the article's licence lets
  // anyone have it (SEO Phase 3.7) — then at its own public full-text URL, in
  // this page's directory. Otherwise no citation_pdf_url at all.
  const canonical = typeof base.alternates?.canonical === "string" ? base.alternates.canonical : null;
  const publicPdf = canonical && articleIsOpenAccess(pub) ? `${canonical}/fulltext.pdf` : null;
  // One Scholar record per work: citation_* only on the page in the article's
  // own language (SEO Phase 3.3; lib/seo/citation.ts citationLocale).
  const scholar =
    citationLocale(pub.language, pub.title) === locale ? publicationScholarMeta(pub, { pdfUrl: publicPdf }) : {};
  return { ...base, other: scholar };
}

/** Two strings that say the same thing, once trimmed and case-folded. */
function sameText(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
}

export default async function PublicationDetailPage({ params }: PageProps) {
  const { slug: rawSlug, locale } = await params;
  const slug = decodeSlugParam(rawSlug);
  const { data: pub, error } = await getPublicationOnce(slug);

  if (error || !pub) {
    notFound();
  }

  const t = await getTranslations("publicationDetail");
  const supabase = await createClient();

  const authorships = pub.authorships ?? [];
  const affiliationIds = [...new Set(authorships.flatMap((a) => a.affiliation_ids))];
  const primaryAuthor = authorships[0]?.author ?? null;

  // Reader reviews are disabled for publications (lib/reviews/policy.ts), so
  // the rating query is skipped entirely rather than fetched and discarded.
  const showReviews = reviewsEnabled("publication");

  // Everything that depends only on the article runs concurrently — one wave
  // of round-trips, not a stack of them. The related blocks are fetched HERE
  // rather than inside their components so the page can de-duplicate them and
  // know, before it emits a nav entry, whether each region has content.
  const [
    isAdmin,
    affiliations,
    ratingStats,
    relatedItems,
    libraryBooks,
    figures,
    tables,
    authorWorks,
    journalCtx,
    pageOrg,
    siteConfig,
  ] = await Promise.all([
    // Admin-only edit link — best-effort, non-blocking
    (async () => {
      try {
        const user = await getSessionUser();
        if (!user) return false;
        const { data: profile } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .single();
        return ADMIN_PANEL_ROLES.includes((profile?.role ?? "reader") as AppRole);
      } catch {
        return false; // non-fatal
      }
    })(),
    // ── Affiliations for superscript markers ────────────────────────────
    (async (): Promise<PublicationAffiliation[]> => {
      if (affiliationIds.length === 0) return [];
      const { data: affRows } = await supabase
        .from("publication_affiliations")
        .select("id, name, name_km, city, country")
        .in("id", affiliationIds);
      return (affRows ?? []) as PublicationAffiliation[];
    })(),
    showReviews
      ? getPublicationRatingStats(pub.id)
      : Promise.resolve({ average: 0, count: 0 }),
    getRelatedPublications({
      currentId: pub.id,
      journalName: pub.journal_name,
      keywords: pub.keywords,
      firstAuthorId: primaryAuthor?.id ?? null,
    }),
    getLibraryFallbackBooks({ keywords: pub.keywords, subjects: pub.subjects }),
    // Its own query rather than an embed in PUBLICATION_DETAIL_SELECT (see
    // getPublicationFigures for why). Returns [] rather than throwing when the
    // table is not there yet, so the section simply does not render.
    getPublicationFigures(pub.id),
    getPublicationTables(pub.id),
    getAuthorOtherWorks({ currentId: pub.id, authorId: primaryAuthor?.id ?? null }),
    getArticleJournalContext(pub),
    getOrgIdentity(),
    getSiteConfig(),
  ]);

  // Second wave: what needs the journal context. Both reads are cached
  // (unstable_cache, tagged journals + publications) and shared with the
  // journal and issue pages.
  const [journalSiblings, issueDetail] = await Promise.all([
    getJournalSiblings({
      currentId: pub.id,
      journalId: journalCtx?.journal.id ?? null,
      journalName: journalCtx ? null : pub.journal_name,
    }),
    journalCtx?.issue
      ? getIssue(journalCtx.journal.id, journalCtx.issue.slug).catch(() => null)
      : Promise.resolve(null),
  ]);

  // ── The journal chain: Article → Issue → Journal ─────────────────────────
  const journalHref = journalCtx ? journalPath(journalCtx.journal.slug) : null;
  const issueHref = journalCtx?.issue ? issuePath(journalCtx.journal.slug, journalCtx.issue.slug) : null;
  const journalName = journalCtx ? journalTitle(journalCtx.journal, locale) : pub.journal_name;
  // The issue's own label when it is a public issue; otherwise the same label
  // built from the numbers the article carries. Nothing is invented for a
  // missing volume or number.
  const issueName = journalCtx?.issue
    ? issueLabel(journalCtx.issue, locale)
    : pub.volume || pub.issue_no
      ? issueLabel(
          {
            issue_number: pub.issue_no,
            issue_label: null,
            title: null,
            title_km: null,
            volume: pub.volume ? { volume_number: pub.volume } : null,
          },
          locale,
        ) || null
      : null;
  const neighbours = issueDetail ? issueNeighbours(issueDetail.articles, pub.id) : { previous: null, next: null };

  // ── Header facts ─────────────────────────────────────────────────────────
  const { markerFor, ordered: orderedAffiliations } = affiliationMarkers(authorships, affiliations);
  const citationLine = toCitationLine(pub);
  const year = citationYear(pub);
  const dates = articleDates({
    publicationDate: pub.publication_date,
    publishedAt: pub.published_at,
    issueDate: journalCtx?.issue?.published_date,
  });
  // The issue page's own rule, so the two never name different years.
  const yearOfIssue = (journalCtx?.issue && issueYear(journalCtx.issue)) || year;
  const typeLabel =
    pub.article_type === "review"
      ? t("typeReview")
      : pub.article_type === "account"
        ? t("typeAccount")
        : pub.article_type === "editorial"
          ? t("typeEditorial")
          : t("typeArticle");
  // The same validation JSON-LD and the Scholar tags apply: a placeholder or
  // malformed DOI is never presented as a resolvable identifier.
  const doi = normalizeDoi(pub.doi);
  const doiHref = doi ? doiUrl(doi) : null;
  // The file API keeps its /api/publications path: it is not part of the
  // information architecture, and it is the ONE place the rights gate runs.
  const fileHref = `/api/publications/${slug}/file`;

  // ONE decision about access, on top of the resolver the file route enforces.
  // Every control on the page draws from it, so the page can never advertise a
  // download the server is going to refuse, nor hide one it would allow.
  const access = articleAccess(pub);
  const askHref = `/contact?${new URLSearchParams({ subject: `Article: ${pub.title}`.slice(0, 200), category: "other" })}`;
  const note = articleAccessNote(pub);
  const accessNote = "text" in note ? note.text : t(note.key, { license: note.license ?? "" });
  const shareUrl = `${SITE_URL}${articlePath(slug)}`;

  // Inline-citation anchors rendered inside the abstracts, used by the
  // References section to link each entry back into the text.
  const citationOccurrences = collectCitationOccurrences(
    [
      { id: "abstract-en", text: pub.abstract },
      { id: "abstract-km", text: pub.abstract_km },
    ],
    pub.references,
  );

  // ── Related scholarship, each item once, under its strongest relation ────
  const scholarship = dedupeScholarship({
    journal: journalSiblings,
    authors: authorWorks,
    related: relatedToItems(relatedItems),
    relatedId: (r) => r.id,
  });

  // ── What actually has content ────────────────────────────────────────────
  //
  // Every section below is gated on one of these booleans, and the "On this
  // page" list is built from the SAME booleans (articleSections), so a nav
  // entry can never point at a section that did not render.
  const has: ArticleSectionFlags = {
    abstract: !!(pub.abstract?.trim() || pub.abstract_km?.trim()),
    toc: pub.table_of_contents.length > 0,
    outcomes: pub.learning_outcomes.length > 0,
    fulltext: pub.has_pdf,
    figures: figures.length > 0,
    tables: tables.length > 0,
    references: pub.references.length > 0,
    authors: authorships.length > 0,
    reviews: showReviews,
    faq: pub.faqs.length > 0,
    details: true,
    cite: true,
    related:
      scholarship.journal.length > 0 ||
      scholarship.authors.length > 0 ||
      scholarship.related.length > 0 ||
      libraryBooks.books.length > 0,
  };
  const sections = articleSections(has, {
    abstract: t("sectionAbstract"),
    toc: t("sectionToc"),
    outcomes: t("sectionOutcomes"),
    fulltext: t("sectionFullText"),
    figures: t("sectionFigures"),
    tables: t("sectionTables"),
    references: t("sectionReferences"),
    authors: t("sectionAuthors"),
    reviews: t("sectionReviews"),
    faq: t("sectionFaq"),
    details: t("sectionDetails"),
    cite: t("citeArticle"),
    related: t("sectionRelated"),
  });
  const counts: Partial<Record<string, number>> = { figures: figures.length, tables: tables.length, references: pub.references.length };
  const navItems: SectionNavItem[] = sections.map((s) => ({
    ...s,
    count: counts[s.id],
    short: s.id === "cite" ? t("cite") : undefined,
  }));

  // ── Details: every fact once, unknown ones left out ─────────────────────
  const validIssn = (v: string | null | undefined) => (v && isValidIssn(v) ? normalizeIssn(v) ?? v : null);
  const printIssn = validIssn(journalCtx?.journal.print_issn);
  const onlineIssn = validIssn(journalCtx?.journal.e_issn);
  const plainIssn = validIssn(journalCtx?.journal.issn) ?? validIssn(pub.issn);
  const issnText =
    [printIssn && t("issnPrint", { issn: printIssn }), onlineIssn && t("issnOnline", { issn: onlineIssn })]
      .filter(Boolean)
      .join(", ") || plainIssn;
  const pages = pub.page_start ? [pub.page_start, pub.page_end].filter(Boolean).join("–") : null;
  const publishedLabel = formatJournalDate(dates.published, locale);
  const issueDateLabel = formatJournalDate(dates.issue, locale);
  const language = languageName(pub.language, locale);
  const subjects = (pub.subjects ?? []).map((v) => v.trim()).filter(Boolean);
  const detailLink = "focus-field rounded-sm text-brand hover:underline";
  // An article whose journal has no public page links the list filtered to it.
  const journalLink = journalHref ?? (pub.journal_name ? journalFilterPath(pub.journal_name) : null);
  const row = (key: string, label: string, value: DetailsRow["value"], mono = false): DetailsRow | null =>
    value ? { key, label, value, mono } : null;
  const details: (DetailsRow | null)[] = [
    row("type", t("fieldType"), typeLabel),
    row("journal", t("fieldJournal"), journalName && (journalLink ? <Link href={journalLink} className={detailLink}>{journalName}</Link> : journalName)),
    row(
      "issue",
      t("fieldIssue"),
      issueName && (
        <>
          {/* Underlined: the pages follow on the same line, so colour alone
              would be the only sign of the link. */}
          {issueHref ? <Link href={issueHref} className={`${detailLink} underline underline-offset-2`}>{issueName}</Link> : issueName}
          {pages && `, ${t("detailsPages", { pages })}`}
        </>
      ),
    ),
    !issueName ? row("pages", t("fieldPages"), pages) : null,
    !pages ? row("articleNo", t("fieldArticleNumber"), pub.article_no) : null,
    row("published", t("fieldPublished"), publishedLabel),
    // Only when the issue carries a date of its own that is not the same fact.
    issueDateLabel !== publishedLabel ? row("issueDate", t("fieldIssueDate"), issueDateLabel) : null,
    // A publication with no publisher of its own is published by the
    // institution, resolved from the published settings, never compiled in.
    row("publisher", t("fieldPublisher"), pub.publisher || pageOrg.institutionName),
    row("issn", t("fieldIssn"), issnText),
    row("isbn", t("fieldIsbn"), pub.isbn, true),
    row("language", t("fieldLanguage"), language),
    row("subjects", t("subjectsHeading"), subjects.length > 0 && <TermLinks terms={subjects} param="subject" locale={locale} />),
    row("license", t("fieldLicense"), pub.license),
    // Staff often paste the same notice into both fields; say it once.
    !sameText(pub.copyright, pub.license) ? row("copyright", t("fieldCopyright"), pub.copyright) : null,
    // A DOI that fails validation is still the record's data: stated as text,
    // never offered as a resolvable identifier.
    row(
      "doi",
      t("fieldDoi"),
      doiHref ? <a href={doiHref} target="_blank" rel="noopener noreferrer" className={detailLink}>{doiHref}</a> : pub.doi,
      true,
    ),
  ];

  // ── JSON-LD (ScholarlyArticle) ────────────────────────────────────────────
  // Validated identifiers, verified-license-only, locale-correct URLs, and no
  // "Unknown Author" fabrication — see lib/seo/publication-seo.ts.
  const scholarlyArticleSchema = publicationJsonLd(
    toPublicationSeoInput(pub, pageOrg, journalCtx),
    locale,
    // An aggregateRating may only be emitted where the rating is actually
    // shown. Publications have reviews disabled, so no rating goes into the
    // structured data either — a rating that appears nowhere on the page is a
    // structured-data mismatch.
    aggregateRatingAllowed("publication") && ratingStats.count > 0
      ? { ratingValue: ratingStats.average, reviewCount: ratingStats.count }
      : null,
    pageOrg,
  );

  const faqSchema =
    pub.faqs.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: pub.faqs.map((f) => ({
            "@type": "Question",
            name: f.question,
            acceptedAnswer: { "@type": "Answer", text: f.answer },
          })),
        }
      : null;

  // Mirrors the visible trail. Journal and issue are real, indexable pages
  // since 0148, so they are real crumbs — but only when the article is mapped
  // to a PUBLIC journal. The old journal crumb pointed at a filtered listing
  // served noindex (docs/SEO-V3-AUDIT.md D-5); an unmapped article still gets
  // no journal crumb for exactly that reason, and still states its journal on
  // the page and in `isPartOf`.
  const pubBreadcrumbSchema = breadcrumbSchema([
    { name: t("breadcrumbHome"), path: "/" },
    { name: t("breadcrumbPublications"), path: JOURNALS_PATH },
    ...(journalCtx && journalHref ? [{ name: journalName ?? journalCtx.journal.title, path: journalHref }] : []),
    ...(issueHref && journalCtx?.issue ? [{ name: issueLabel(journalCtx.issue, locale), path: issueHref }] : []),
    { name: pub.title },
  ], { locale });

  // On a phone the tabs' own line opens the first section.
  const first = sections[0].id;
  const sectionClass = (id: ArticleSectionId) => (id === first ? `${SECTION} max-lg:mt-0 max-lg:border-t-0` : SECTION);

  const crumb = "focus-field rounded-sm hover:text-brand hover:underline";
  const slash = <span aria-hidden="true" className="text-border-strong">/</span>;
  const issueWithYear = `${issueName}${yearOfIssue ? ` (${yearOfIssue})` : ""}`;
  const trail = "hidden flex-wrap items-center gap-x-2 gap-y-1 lg:flex";
  const up =
    issueName && issueHref
      ? { href: issueHref, label: issueWithYear }
      : journalName && journalHref
        ? { href: journalHref, label: journalName }
        : { href: JOURNALS_PATH, label: t("breadcrumbPublications") };

  return (
    <>
      <PageJsonLd nodes={[scholarlyArticleSchema, pubBreadcrumbSchema, faqSchema ? faqSchema : null]} />
      <PublicationViewPing id={pub.id} />

      {/* One background, thin lines, two columns: the journal, the one main
          button and "On this page" stay on the left; everything about the
          article fills the right. On a phone the left column's button sits
          under the title, then the section tabs. The panel is mounted once. */}
      <div className="journal-page bg-bg-body pb-28 lg:pb-24">
        <div className="page-container">
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-3 lg:pt-6">
            <BreadcrumbNav className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-text-muted">
              {/* A phone gets one step back, to the issue (or the nearest page
                  above it); from `lg` the whole trail. One nav for both, so a
                  screen reader never meets the trail twice. */}
              <Link href={up.href} className={`${crumb} inline-flex min-h-11 items-center gap-2 lg:hidden`}>
                <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
                {up.label}
              </Link>
              <span className={trail}>
                <Link href="/" className={crumb}>{t("breadcrumbHome")}</Link>
                {slash}
                <Link href={JOURNALS_PATH} className={crumb}>{t("breadcrumbPublications")}</Link>
                {/* An unmapped journal is named, not linked. */}
                {journalName && (
                  <>
                    {slash}
                    {journalHref ? (
                      <Link href={journalHref} className={crumb}>{journalName}</Link>
                    ) : (
                      <span>{journalName}</span>
                    )}
                  </>
                )}
                {issueName && (
                  <>
                    {slash}
                    {issueHref ? (
                      <Link href={issueHref} className={crumb}>{issueWithYear}</Link>
                    ) : (
                      <span>{issueWithYear}</span>
                    )}
                  </>
                )}
              </span>
              <span className="sr-only" aria-current="page">
                {" › "}
                {pub.title}
              </span>
            </BreadcrumbNav>
            {isAdmin && (
              <NextLink href={`/admin/publications/edit/${pub.id}`} className={BUTTON_QUIET}>
                <Pencil aria-hidden="true" />
                {t("editPublication")}
              </NextLink>
            )}
          </div>

          <article
            aria-labelledby={ARTICLE_TITLE_ID}
            className="mt-2 flex flex-col lg:mt-8 lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-x-16"
          >
            <div className="order-1 min-w-0 lg:col-start-2 lg:row-start-1">
              <ArticleHeader
                pub={pub}
                typeLabel={typeLabel}
                journal={journalName ? { name: journalName, href: journalLink } : null}
                authorships={authorships}
                markerFor={markerFor}
                affiliations={orderedAffiliations}
                fallbackNames={authorList(pub)}
                citationLine={citationLine}
                doiHref={doiHref}
              />
              <MetricsLink kind="article" slug={pub.slug} />
            </div>

            <aside className="order-2 mt-5 min-w-0 lg:sticky lg:top-6 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:max-h-[calc(100dvh-3rem)] lg:self-start lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-width:thin]">
              {journalName && (
                <div className="mb-4 hidden border-t-[3px] border-accent pt-3.5 lg:block">
                  <p className="text-[13.5px] text-text-muted">{t("publishedIn")}</p>
                  <p className="mt-1 font-record text-[23px] font-semibold leading-[1.2] text-brand [&:lang(km)]:leading-[1.6]">
                    {journalLink ? (
                      <Link href={journalLink} className="focus-field rounded-sm hover:underline">{journalName}</Link>
                    ) : (
                      journalName
                    )}
                  </p>
                  {issueName && (
                    <p className="mt-1.5 text-[15px]">
                      {issueHref ? <Link href={issueHref} className={detailLink}>{issueWithYear}</Link> : issueWithYear}
                    </p>
                  )}
                </div>
              )}
              <ArticleAccessPanel
                id={pub.id}
                title={pub.title}
                fileHref={fileHref}
                shareUrl={shareUrl}
                access={access}
                note={accessNote}
                askHref={askHref}
              />
              <div className="mt-3 hidden lg:block">
                <SectionNav motion variant="rail" items={[{ id: "publication-masthead", label: t("overview") }, ...navItems]} />
              </div>
            </aside>

            <div className="order-3 min-w-0 lg:col-start-2 lg:row-start-2">
              <SectionNav motion variant="tabs" items={navItems} />

              {has.abstract && (
                <section id="abstract" className={sectionClass("abstract")} aria-labelledby="abstract-heading">
                  <PublicationAbstractSection
                    abstract={pub.abstract || ""}
                    abstractKm={pub.abstract_km}
                    references={pub.references}
                    heading={t("sectionAbstract")}
                    publicationTitle={locale === "km" && pub.title_km ? pub.title_km : pub.title}
                    locale={locale}
                  />
                </section>
              )}
              {/* No abstract: the keywords still lead the body. */}
              <ArticleKeywords keywords={pub.keywords} className="mt-5" />

              {has.toc && (
                <section id="toc" className={sectionClass("toc")} aria-labelledby="toc-heading">
                  <ArticleSectionHeading id="toc-heading">{t("sectionToc")}</ArticleSectionHeading>
                  <TableOfContentsSection entries={pub.table_of_contents} />
                </section>
              )}

              {has.outcomes && (
                <section id="outcomes" className={sectionClass("outcomes")} aria-labelledby="outcomes-heading">
                  <ArticleSectionHeading id="outcomes-heading">{t("sectionOutcomes")}</ArticleSectionHeading>
                  <LearningOutcomesSection outcomes={pub.learning_outcomes} intro={t("outcomesIntro")} />
                </section>
              )}

              {/* Renders only when a file exists. tabIndex -1 makes it the
                  focus target "Read article" moves to. */}
              {has.fulltext && (
                <section
                  id="fulltext"
                  tabIndex={-1}
                  className={`${sectionClass("fulltext")} focus:outline-none`}
                  aria-labelledby="fulltext-heading"
                >
                  <ArticleSectionHeading id="fulltext-heading">{t("sectionFullText")}</ArticleSectionHeading>
                  <PDFPreviewSection
                    title={pub.title}
                    fileHref={fileHref}
                    publicationId={pub.id}
                    canDownload={access.canDownload}
                    publisherHref={access.publisherHref}
                    note={language ? t("fullTextIn", { language }) : t("fullTextHere")}
                    reportEmail={siteConfig.email}
                  />
                </section>
              )}

              {/* One full-size view for the figures and the tables together. */}
              <ArticleMediaProvider
                slug={slug}
                figures={figures}
                tables={tables}
                locale={locale}
                labels={{
                  figure: t("figureLabel", { n: "{n}" }),
                  table: t("tableLabel", { n: "{n}" }),
                  fullSize: t("figureFullSize"),
                  downloadCsv: t("tableDownloadCsv"),
                  close: t("figureClose"),
                  previous: t("mediaPrevious", { item: "{item}" }),
                  next: t("mediaNext", { item: "{item}" }),
                  credit: t("figureCredit"),
                }}
              >
                {has.figures && (
                  <section id="figures" className={sectionClass("figures")} aria-labelledby="figures-heading">
                    <ArticleSectionHeading id="figures-heading" count={figures.length}>
                      {t("sectionFigures")}
                    </ArticleSectionHeading>
                    <PublicationFigures />
                  </section>
                )}

                {has.tables && (
                  <section id="tables" className={sectionClass("tables")} aria-labelledby="tables-heading">
                    <ArticleSectionHeading id="tables-heading" count={tables.length}>
                      {t("sectionTables")}
                    </ArticleSectionHeading>
                    <PublicationTables />
                  </section>
                )}
              </ArticleMediaProvider>

              {has.references && (
                <section id="references" className={sectionClass("references")} aria-labelledby="references-heading">
                  <ArticleSectionHeading id="references-heading" count={pub.references.length}>
                    {t("sectionReferences")}
                  </ArticleSectionHeading>
                  <ReferencesSection references={pub.references} occurrences={citationOccurrences} />
                </section>
              )}

              {has.authors && (
                <section id="authors" className={sectionClass("authors")} aria-labelledby="authors-heading">
                  <ArticleSectionHeading id="authors-heading">{t("sectionAuthors")}</ArticleSectionHeading>
                  <AuthorBiosSection authorships={authorships} affiliations={affiliations} locale={locale} />
                </section>
              )}

              {has.reviews && (
                <section id="reviews" className={sectionClass("reviews")} aria-labelledby="reviews-heading">
                  <ArticleSectionHeading
                    id="reviews-heading"
                    count={ratingStats.count > 0 ? ratingStats.count : undefined}
                  >
                    {t("sectionReviews")}
                  </ArticleSectionHeading>
                  <Suspense fallback={<div className="skeleton mt-4 h-48" />}>
                    <PublicationReviewsSection publicationId={pub.id} slug={slug} />
                  </Suspense>
                </section>
              )}

              {has.faq && (
                <section id="faq" className={sectionClass("faq")} aria-labelledby="faq-heading">
                  <ArticleSectionHeading id="faq-heading">{t("sectionFaq")}</ArticleSectionHeading>
                  <PublicationFAQ faqs={pub.faqs} />
                </section>
              )}

              {has.details && (
                <DetailsTable
                  id="details"
                  heading={t("sectionDetails")}
                  rows={details}
                  headingClassName={SECTION_HEADING_LATIN_FIRST}
                />
              )}
              {has.cite && (
                <CitePanel
                  id="cite"
                  citations={articleCitations(pub)}
                  heading={t("citeArticle")}
                  headingClassName={SECTION_HEADING_LATIN_FIRST}
                  fullWidth
                  motion
                />
              )}

              <ArticlePrevNext {...neighbours} locale={locale} />

              {/* Journal, then author, then related articles, then books,
                  each item once under its strongest relation. */}
              {has.related && (
                <section id="related" className={SECTION} aria-labelledby="related-heading">
                  <ArticleSectionHeading id="related-heading">{t("relatedScholarship")}</ArticleSectionHeading>
                  <ArticleScholarship
                    locale={locale}
                    journal={{ name: journalName, href: journalHref, items: scholarship.journal }}
                    author={
                      primaryAuthor
                        ? {
                            name: primaryAuthor.full_name,
                            scholarUrl: `https://scholar.google.com/scholar?q=${encodeURIComponent(primaryAuthor.full_name)}`,
                            items: scholarship.authors,
                          }
                        : null
                    }
                    related={scholarship.related}
                    books={<SimilarBooks books={libraryBooks.books} matchedOnTopic={libraryBooks.matchedOnTopic} />}
                  />
                </section>
              )}
              <ResourceConnections
                locale={locale}
                subjectNames={pub.subjects ?? []}
                authorNames={authorships.map((a) => a.author?.full_name)}
                variant="links"
                className={SECTION}
                headingClassName={SECTION_HEADING_LATIN_FIRST}
              />
            </div>
          </article>
        </div>
      </div>

      <ArticleMobileDock access={access} fileHref={fileHref} askHref={askHref} />
    </>
  );
}
