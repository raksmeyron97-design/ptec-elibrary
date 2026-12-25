// /journals/<journal> — a journal the library INDEXES (decision 2026-10-02:
// PTEC Library records journals, it does not publish them). The left column
// holds the cover, the way to the journal's own website and "On this page";
// the right one the name, the current issue's contents, every issue by year,
// what the journal is, its PTEC authors, and ONE Details table in which each
// fact appears once. Every block renders only when the record (or its
// articles) holds the fact: no invented editorial board, aims, ISSN or
// indexing.
//
// Prerendered (ISR) and cookie-free: lib/journals/data.ts reads through the
// anon client under unstable_cache, invalidated by TAGS.journals.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import PageJsonLd from "@/components/seo/PageJsonLd";
import IssueToc from "@/components/ui/journals/IssueToc";
import JournalLayout, { JOURNAL_H1, JOURNAL_LINK, JournalWebsiteButton } from "@/components/ui/journals/JournalLayout";
import JournalSearchForm from "@/components/ui/journals/JournalSearchForm";
import PublicationListItem from "@/components/ui/publications/PublicationListItem";
import DetailsTable, { type DetailsRow } from "@/components/ui/record/DetailsTable";
import SectionNav from "@/components/ui/record/SectionNav";
import { SECTION, SECTION_HEADING_LATIN_FIRST } from "@/components/ui/record/styles";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { buildJournalMetadata, journalJsonLd, type JournalPageSeoInput } from "@/lib/seo/journal-seo";
import { getJournalBySlug, getJournalOverview, getJournalPtecAuthors, type JournalSummary } from "@/lib/journals/data";
import {
  formatJournalDate,
  issueHeading,
  issueLabel,
  issueSubtitle,
  journalTitle,
  languageName,
  officialTitleKm,
  translatedTitleKm,
} from "@/lib/journals/types";
import { journalIssns } from "@/lib/journals/issn";
import { groupIssuesByYear } from "@/lib/journals/order";
import { countryName, frequencyCode, indexServiceName, licenseName } from "@/lib/journals/vocab";
import MetricsLink from "@/components/metrics/public/MetricsLink";
import { issuePath, journalIssuesPath, journalPath, JOURNALS_PATH } from "@/lib/journals/urls";
import { langFor } from "@/lib/i18n/script";
import { normalizeIssn } from "@/lib/seo/identifiers";
import { resolveAuthorLinks } from "@/lib/resources/connections";
import { getOrgIdentity } from "@/lib/system-settings/config";
import { safeExternalUrl } from "@/lib/authors/links";
import { decodeSlugParam } from "@/lib/slug";

export const revalidate = 3600;

// `revalidate` alone does not cache a dynamic segment: Next 16 renders it per
// request unless the page opts into runtime ISR. An empty list builds nothing
// and caches each path on its first visit (see theses/[slug]/page.tsx).
export function generateStaticParams() {
  return [];
}

type PageProps = { params: Promise<{ slug: string; locale: string }> };

/** Entries of the current issue listed on the journal page; the issue page has them all. */
const TOC_ON_JOURNAL_PAGE = 10;
/** Years of issues listed here; the issues page has every one. */
const YEARS_ON_JOURNAL_PAGE = 10;
const TITLE_ID = "journal-title";

function toSeo(j: JournalSummary): JournalPageSeoInput {
  return {
    slug: j.slug,
    title: j.title,
    // A library translation is not a name of the journal (decision 2026-10-02).
    titleKm: officialTitleKm(j),
    issn: j.issn,
    eIssn: j.e_issn,
    printIssn: j.print_issn,
    publisher: j.publisher_name,
    description: j.description,
    descriptionKm: j.description_km,
    language: j.language,
    coverUrl: j.cover_url,
    articleCount: j.articleCount,
    isIndexable: j.is_indexable,
    accessModel: j.access_model,
    startYear: j.start_year,
  };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug: rawSlug, locale } = await params;
  const slug = decodeSlugParam(rawSlug);
  const [journal, org] = await Promise.all([getJournalBySlug(slug), getOrgIdentity()]);
  if (!journal) return { title: "Journal not found", robots: { index: false, follow: true } };
  return buildJournalMetadata(toSeo(journal), locale, org);
}

/** Stands in for a cover the library does not have. Decorative: it repeats the title beside it. */
function TitlePlate({ title, lang, lines }: { title: string; lang?: string; lines: readonly string[] }) {
  return (
    <div aria-hidden="true" className="flex aspect-[3/4] flex-col justify-between rounded-md bg-plate px-[22px] py-6 text-white">
      <p
        lang={lang}
        className={`line-clamp-[8] break-words font-record font-semibold leading-[1.2] [&:lang(km)]:leading-[1.6] ${title.length > 90 ? "text-[20px]" : "text-[25px]"}`}
      >
        {title}
      </p>
      {lines.length > 0 && (
        <p className="border-t border-accent pt-3 text-[13px] leading-[1.6] text-white/85">
          {lines.map((line) => <span key={line} className="block">{line}</span>)}
        </p>
      )}
    </div>
  );
}

export default async function JournalPage({ params }: PageProps) {
  const { slug: rawSlug, locale } = await params;
  const slug = decodeSlugParam(rawSlug);
  const journal = await getJournalBySlug(slug);
  if (!journal) notFound();

  const [t, tP, overview, ptecAuthors, org] = await Promise.all([
    getTranslations({ locale, namespace: "journals" }),
    getTranslations({ locale, namespace: "publicationDetail" }),
    getJournalOverview(journal.id),
    // The block is supplementary: a failed read hides it, never the page.
    getJournalPtecAuthors(journal.id).catch((e) => {
      console.warn("[journals] PTEC authors unavailable:", e instanceof Error ? e.message : e);
      return [];
    }),
    getOrgIdentity(),
  ]);

  // ── Identity ──────────────────────────────────────────────────────────────
  const title = journalTitle(journal, locale);
  const officialKm = officialTitleKm(journal);
  // The other official spelling of the name, when the publisher has two.
  const otherTitle = officialKm ? (locale === "km" ? journal.title : officialKm) : null;
  const translation = translatedTitleKm(journal);
  const publisher = (locale === "km" && journal.publisher_name_km) || journal.publisher_name;
  const description = (locale === "km" && journal.description_km) || journal.description;
  const aims = (locale === "km" && journal.aims_scope_km) || journal.aims_scope;
  const website = safeExternalUrl(journal.website_url);
  const guidelines = safeExternalUrl(journal.author_guidelines_url);
  const board = safeExternalUrl(journal.editorial_board_url);
  const freqCode = frequencyCode(journal.frequency);
  const frequency = freqCode ? t(`frequencyValue.${freqCode}`) : journal.frequency;
  const issns = journalIssns(journal);
  const issnLines = issns.map((r) => `${t(r.key)} ${r.value}`);
  const issnL = normalizeIssn(journal.issn_l);

  // ── Contents ──────────────────────────────────────────────────────────────
  const current = overview.issues[0] ?? null;
  const currentCount = current ? (overview.issueArticleCounts[current.id] ?? overview.currentIssueArticles.length) : 0;
  // One issue is the current one, already in full above.
  const years = overview.issues.length > 1 ? groupIssuesByYear(overview.issues) : [];
  // Articles in an issue are reached through it; these belong to none.
  const publicIssueIds = new Set(overview.issues.map((i) => i.id));
  const loose = overview.latestArticles.filter((a) => !a.issue_id || !publicIssueIds.has(a.issue_id));

  const authorLinks = ptecAuthors.length > 0 ? await resolveAuthorLinks(ptecAuthors.map((a) => a.name)) : [];
  const hrefByName = new Map(authorLinks.map((l) => [l.name.trim().toLowerCase(), l.href]));

  // ── Details: every fact once, unknown ones left out ───────────────────────
  const indexNames = journal.indexed_in.map(indexServiceName).filter((n): n is string => !!n);
  const license = journal.default_license
    ? journal.default_license === "publisher"
      ? t("publisherTerms")
      : (licenseName(journal.default_license) ?? journal.default_license)
    : null;
  const atPublisher = [
    ...(guidelines ? [{ href: guidelines, label: t("authorGuidelines") }] : []),
    ...(board ? [{ href: board, label: t("editorialBoard") }] : []),
  ];
  const row = (key: string, label: string, value: DetailsRow["value"]): DetailsRow | null =>
    value ? { key, label, value } : null;
  const details = [
    row("publisher", t("publisher"), publisher),
    row(
      "issn",
      t("issn"),
      issns
        .map((r) => (r.key === "issn" ? r.value : tP(r.key === "eIssn" ? "issnOnline" : "issnPrint", { issn: r.value })))
        .join(", "),
    ),
    row("issnL", t("issnL"), issnL),
    row("frequency", t("frequency"), frequency),
    row(
      "access",
      t("accessLabel"),
      journal.access_model && (
        <>
          {t(`accessModel.${journal.access_model}`)}
          <span className="block text-text-muted">{t(`accessModelHint.${journal.access_model}`)}</span>
        </>
      ),
    ),
    row("license", t("licenseLabel"), license),
    row("peerReview", t("peerReviewLabel"), journal.peer_review && t(`peerReview.${journal.peer_review}`)),
    row("indexedIn", t("indexedInLabel"), indexNames.join(", ")),
    row("language", t("language"), languageName(journal.language, locale)),
    row("country", t("country"), countryName(journal.country, locale)),
    row("since", t("startYearLabel"), journal.start_year),
    row("subjects", t("subjectsLabel"), journal.subjects.join(", ")),
    row(
      "atPublisher",
      t("linksHeading"),
      atPublisher.length > 0 && (
        <ul className="flex flex-wrap gap-x-6 gap-y-1">
          {atPublisher.map((l) => (
            <li key={l.href}>
              <a href={l.href} target="_blank" rel="noopener noreferrer" className={JOURNAL_LINK}>
                {l.label}
                <span className="sr-only"> ({t("opensNewTab")})</span>
              </a>
            </li>
          ))}
        </ul>
      ),
    ),
  ];
  const hasDetails = details.some(Boolean);

  // The ids predate this layout and are kept: links and tests use them.
  const sections = [
    ...(current ? [{ id: "journal-current", label: t("currentIssue") }] : []),
    ...(years.length > 0 ? [{ id: "journal-earlier", label: t("allIssues") }] : []),
    ...(loose.length > 0 || !current ? [{ id: "journal-more", label: current ? t("moreArticles") : t("latestArticles") }] : []),
    ...(description || aims ? [{ id: "journal-about", label: t("aboutHeading") }] : []),
    ...(ptecAuthors.length > 0 ? [{ id: "journal-ptec-authors", label: t("ptecAuthorsHeading") }] : []),
    ...(hasDetails ? [{ id: "journal-details", label: t("details") }] : []),
  ];
  // On a phone the tabs' own line opens the first section.
  const sectionClass = (id: string) =>
    id === sections[0]?.id && sections.length > 1 ? `${SECTION} max-lg:mt-0 max-lg:border-t-0` : SECTION;

  const crumbs = [
    { label: t("breadcrumbHome"), href: "/" },
    { label: t("breadcrumbJournals"), href: JOURNALS_PATH },
    { label: title },
  ];

  return (
    <>
      <PageJsonLd
        nodes={[
          journalJsonLd(toSeo(journal), locale, org),
          breadcrumbSchema(
            [
              { name: crumbs[0].label, path: "/" },
              { name: crumbs[1].label, path: JOURNALS_PATH },
              { name: title, path: journalPath(journal.slug) },
            ],
            { locale },
          ),
        ]}
      />
      <JournalLayout
        crumbs={crumbs}
        labelledBy={TITLE_ID}
        head={
          <header id="journal-masthead">
            <p className="text-[14px] font-semibold leading-[1.6] text-brand [&:lang(km)]:leading-[1.75]">
              {t("eyebrow")}
              {journal.access_model === "open" && (
                <>
                  <span aria-hidden="true" className="font-normal text-text-muted">{" · "}</span>
                  <span className="text-success-text">{t("accessModel.open")}</span>
                </>
              )}
            </p>
            <h1 id={TITLE_ID} lang={langFor(title, locale) ?? undefined} className={`mt-2 ${JOURNAL_H1}`}>
              {title}
            </h1>
            {otherTitle && (
              <p
                lang={langFor(otherTitle, locale) ?? undefined}
                className="mt-2.5 font-record text-[18px] leading-[1.7] text-text-body lg:text-[21px]"
              >
                {otherTitle}
              </p>
            )}
            {/* The publisher does not use this title, and the line says so. */}
            {translation && (
              <p className="mt-2.5 text-[13.5px] text-text-muted">
                <span lang="km" className="font-record text-[18px] text-text-body lg:text-[21px]">{translation}</span>
                {" · "}
                {t("titleTranslation")}
                <span className="sr-only"> {t("titleTranslationHint")}</span>
              </p>
            )}
            {publisher && (
              <p lang={langFor(publisher, locale) ?? undefined} className="mt-3.5 text-[17px] text-text-heading">
                {publisher}
              </p>
            )}
            {(frequency || issnLines.length > 0) && (
              <p className="mt-0.5 text-[15px] text-text-muted">{[frequency, ...issnLines].filter(Boolean).join(" · ")}</p>
            )}
            <MetricsLink kind="journal" slug={journal.slug} />
            {journal.articleCount > 0 && <JournalSearchForm journalSlug={journal.slug} />}
          </header>
        }
        aside={
          <>
            <div className="hidden lg:block">
              {journal.cover_url ? (
                <div className="relative aspect-[3/4] overflow-hidden rounded-md bg-paper">
                  <Image src={journal.cover_url} alt="" fill sizes="260px" className="object-cover" />
                </div>
              ) : (
                <TitlePlate title={title} lang={langFor(title, locale) ?? undefined} lines={issnLines} />
              )}
            </div>
            <JournalWebsiteButton href={website} locale={locale} note />
            <div className="mt-4 hidden lg:block">
              <SectionNav motion variant="rail" items={sections} />
            </div>
          </>
        }
      >
        <SectionNav motion variant="tabs" items={sections} />

        {current && (
          <section id="journal-current" aria-labelledby="journal-current-heading" className={sectionClass("journal-current")}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h2 id="journal-current-heading" className={SECTION_HEADING_LATIN_FIRST}>
                {t("currentIssue")}
              </h2>
              <Link href={issuePath(journal.slug, current.slug)} className={`${JOURNAL_LINK} inline-flex min-h-8 items-center text-[15px] font-semibold`}>
                {t("openThisIssue")}
              </Link>
            </div>
            <p className="mt-1.5 text-[16px] text-text-muted">
              <strong className="font-semibold text-text-heading">{issueHeading(current, locale)}</strong>
              {current.is_special_issue && <span className="text-accent-text"> · {t("specialIssue")}</span>}
              {" · "}
              {[
                formatJournalDate(current.published_date, locale),
                t("articlesInLibrary", { count: currentCount }),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {issueSubtitle(current, locale) && (
              <p className="mt-1 text-[15px] text-text-body">{issueSubtitle(current, locale)}</p>
            )}
            <div className="mt-4">
              <IssueToc articles={overview.currentIssueArticles} locale={locale} limit={TOC_ON_JOURNAL_PAGE} />
            </div>
            {currentCount > TOC_ON_JOURNAL_PAGE && (
              <p className="mt-2 text-[15px] font-semibold">
                <Link href={issuePath(journal.slug, current.slug)} className={JOURNAL_LINK}>
                  {t("viewFullIssue", { count: currentCount })}
                </Link>
              </p>
            )}
          </section>
        )}

        {years.length > 0 && (
          <section id="journal-earlier" aria-labelledby="journal-earlier-heading" className={sectionClass("journal-earlier")}>
            <h2 id="journal-earlier-heading" className={SECTION_HEADING_LATIN_FIRST}>
              {t("allIssues")}
            </h2>
            <dl className="mt-2.5 text-[16px]">
              {years.slice(0, YEARS_ON_JOURNAL_PAGE).map((group) => (
                <div
                  key={group.year ?? "none"}
                  className="grid gap-x-6 border-b border-divider py-3 last:border-b-0 sm:grid-cols-[72px_minmax(0,1fr)]"
                >
                  <dt className={group.year ? "font-semibold tabular-nums text-text-heading" : "text-[14px] text-text-muted"}>
                    {group.year ?? (years.length === 1 ? t("issuesHeading") : t("yearNotStated"))}
                  </dt>
                  <dd>
                    <ul className="flex flex-wrap gap-x-7 gap-y-1">
                      {group.issues.map((issue) => (
                        <li key={issue.id}>
                          <Link href={issuePath(journal.slug, issue.slug)} className={JOURNAL_LINK}>
                            {issueLabel(issue, locale)}
                          </Link>
                          {issue.is_special_issue && (
                            <span className="ml-1.5 text-[14px] text-accent-text">{t("specialIssue")}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-[15px] font-semibold">
              <Link href={journalIssuesPath(journal.slug)} className={`${JOURNAL_LINK} inline-flex min-h-8 items-center`}>
                {t("viewAllIssues")}
              </Link>
            </p>
          </section>
        )}

        {(loose.length > 0 || !current) && (
          <section id="journal-more" aria-labelledby="journal-more-heading" className={sectionClass("journal-more")}>
            <h2 id="journal-more-heading" className={SECTION_HEADING_LATIN_FIRST}>
              {current ? t("moreArticles") : t("latestArticles")}
            </h2>
            {loose.length === 0 ? (
              <p className="mt-3 text-[15px] text-text-muted">{t("noArticles")}</p>
            ) : (
              <ol className="mt-1">
                {loose.map((pub) => (
                  <PublicationListItem key={pub.id} publication={pub} />
                ))}
              </ol>
            )}
          </section>
        )}

        {(description || aims) && (
          <section id="journal-about" aria-labelledby="journal-about-heading" className={sectionClass("journal-about")}>
            <h2 id="journal-about-heading" className={SECTION_HEADING_LATIN_FIRST}>
              {t("aboutHeading")}
            </h2>
            {description && (
              <p lang={langFor(description, locale) ?? undefined} className="mt-3.5 whitespace-pre-line text-[16px] leading-[1.75] text-text-body">
                {description}
              </p>
            )}
            {aims && (
              <>
                <h3 className="mt-6 text-[17px] font-semibold text-text-heading">{t("aimsScopeHeading")}</h3>
                <p lang={langFor(aims, locale) ?? undefined} className="mt-2 whitespace-pre-line text-[16px] leading-[1.75] text-text-body">
                  {aims}
                </p>
              </>
            )}
          </section>
        )}

        {ptecAuthors.length > 0 && (
          <section id="journal-ptec-authors" aria-labelledby="journal-ptec-heading" className={sectionClass("journal-ptec-authors")}>
            <h2 id="journal-ptec-heading" className={SECTION_HEADING_LATIN_FIRST}>
              {t("ptecAuthorsHeading")}
            </h2>
            <p className="mt-1.5 text-[15px] text-text-muted">{t("ptecAuthorsIntro")}</p>
            <ul className="mt-2 divide-y divide-divider">
              {ptecAuthors.map((a) => {
                const href = hrefByName.get(a.name.toLowerCase());
                const name = locale === "km" && a.nameKm ? a.nameKm : a.name;
                return (
                  <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-6 py-3 text-[16px]">
                    {href ? (
                      <Link href={href} lang={langFor(name, locale) ?? undefined} className={`${JOURNAL_LINK} font-semibold`}>{name}</Link>
                    ) : (
                      <span lang={langFor(name, locale) ?? undefined} className="font-semibold text-text-heading">{name}</span>
                    )}
                    <span className="text-[14px] text-text-muted">{t("articleCount", { count: a.articleCount })}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <DetailsTable
          id="journal-details"
          heading={t("details")}
          rows={details}
          headingClassName={SECTION_HEADING_LATIN_FIRST}
        />
      </JournalLayout>
    </>
  );
}
