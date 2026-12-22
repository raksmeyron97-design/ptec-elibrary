// /journals/<journal>/issues/<issue> — one issue: which journal, volume and
// number, when it appeared, and its table of contents in printed order
// (lib/journals/order.ts: first page, then article number, then date).
//
// The whole table of contents is one page. An issue is tens of articles and a
// publisher's own issue page lists them all; splitting a table of contents
// across ?page= would also make every issue page per-request instead of
// prerendered. The read is still bounded (ISSUE_ARTICLE_CAP).
//
// An issue with no published article is a 404 (the edge gate reads
// journal_issues_public, and getIssue() returns null) — never an empty page.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import PageJsonLd from "@/components/seo/PageJsonLd";
import IssueToc from "@/components/ui/journals/IssueToc";
import JournalLayout, { JOURNAL_H1, JOURNAL_LINK, JournalNameplate, JournalWebsiteButton } from "@/components/ui/journals/JournalLayout";
import { SECTION, SECTION_HEADING_LATIN_FIRST } from "@/components/ui/record/styles";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { buildIssueMetadata, issueJsonLd, type JournalPageSeoInput } from "@/lib/seo/journal-seo";
import { getIssue, getJournalBySlug, getJournalOverview, type JournalSummary } from "@/lib/journals/data";
import {
  formatJournalDate,
  issueHeading,
  issueLabel,
  issueLabelWithYear,
  issueSubtitle,
  journalTitle,
  officialTitleKm,
  type JournalIssue,
} from "@/lib/journals/types";
import { journalIssns } from "@/lib/journals/issn";
import { adjacentIssues } from "@/lib/journals/order";
import { issuePath, journalIssuesPath, journalPath, JOURNALS_PATH } from "@/lib/journals/urls";
import { langFor } from "@/lib/i18n/script";
import { safeExternalUrl } from "@/lib/authors/links";
import { getOrgIdentity } from "@/lib/system-settings/config";
import { decodeSlugParam } from "@/lib/slug";

export const revalidate = 3600;

// `revalidate` alone does not cache a dynamic segment: Next 16 renders it per
// request unless the page opts into runtime ISR. An empty list builds nothing
// and caches each path on its first visit (see theses/[slug]/page.tsx).
export function generateStaticParams() {
  return [];
}

const TITLE_ID = "issue-title";
/** Other issues named in the left column; the issues page has every one. */
const OTHER_ISSUES = 8;

type PageProps = { params: Promise<{ slug: string; issue: string; locale: string }> };

function toSeo(j: JournalSummary): JournalPageSeoInput {
  return {
    slug: j.slug,
    title: j.title,
    titleKm: officialTitleKm(j),
    issn: j.issn,
    eIssn: j.e_issn,
    printIssn: j.print_issn,
    publisher: j.publisher_name,
    articleCount: j.articleCount,
    isIndexable: j.is_indexable,
  };
}

function issueSeo(issue: JournalIssue, locale: string) {
  return {
    slug: issue.slug,
    issueNumber: issue.issue_number,
    volumeNumber: issue.volume?.volume_number ?? null,
    title: (locale === "km" && issue.title_km) || issue.title,
    datePublished: issue.published_date,
    label: issueLabel(issue, locale),
    description: (locale === "km" && issue.description_km) || issue.description,
  };
}

async function load(rawSlug: string, rawIssue: string) {
  const journal = await getJournalBySlug(decodeSlugParam(rawSlug));
  if (!journal) return null;
  const detail = await getIssue(journal.id, decodeSlugParam(rawIssue));
  return detail ? { journal, ...detail } : null;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug, issue: issueSlug, locale } = await params;
  const [found, org] = await Promise.all([load(slug, issueSlug), getOrgIdentity()]);
  if (!found) return { title: "Issue not found", robots: { index: false, follow: true } };
  return buildIssueMetadata(toSeo(found.journal), issueSeo(found.issue, locale), locale, org);
}

export default async function JournalIssuePage({ params }: PageProps) {
  const { slug, issue: issueSlug, locale } = await params;
  const found = await load(slug, issueSlug);
  if (!found) notFound();
  const { journal, issue, articles } = found;
  const [t, issues] = await Promise.all([
    getTranslations({ locale, namespace: "journals" }),
    // Supplementary here: a failed read hides the links to other issues, never the contents.
    getJournalOverview(journal.id)
      .then((o) => o.issues)
      .catch((e): JournalIssue[] => {
        console.warn("[journals] other issues unavailable:", e instanceof Error ? e.message : e);
        return [];
      }),
  ]);

  const name = journalTitle(journal, locale);
  const label = issueLabel(issue, locale);
  const issueTitle = issueSubtitle(issue, locale);
  const description = (locale === "km" && issue.description_km) || issue.description;
  const published = formatJournalDate(issue.published_date, locale);
  const crumbs = [
    { label: t("breadcrumbHome"), href: "/" },
    { label: t("breadcrumbJournals"), href: JOURNALS_PATH },
    { label: name, href: journalPath(journal.slug) },
    { label: t("breadcrumbIssues"), href: journalIssuesPath(journal.slug) },
    { label },
  ];

  const others = issues.filter((i) => i.id !== issue.id);
  const { newer, older } = adjacentIssues(issues, issue.id);
  const step = "focus-field inline-flex min-h-11 items-center gap-2 rounded-sm text-brand hover:underline";

  return (
    <>
      <PageJsonLd
        nodes={[
          issueJsonLd(
            toSeo(journal),
            issueSeo(issue, locale),
            articles.map((a) => ({ slug: a.slug, title: a.title, doi: a.doi, pageStart: a.page_start, pageEnd: a.page_end })),
            locale,
          ),
          breadcrumbSchema(
            [
              { name: crumbs[0].label, path: "/" },
              { name: crumbs[1].label, path: JOURNALS_PATH },
              { name, path: journalPath(journal.slug) },
              { name: crumbs[3].label, path: journalIssuesPath(journal.slug) },
              { name: label, path: issuePath(journal.slug, issue.slug) },
            ],
            { locale },
          ),
        ]}
      />
      <JournalLayout
        crumbs={crumbs}
        labelledBy={TITLE_ID}
        head={
          <header>
            <p className="text-[14px] font-semibold leading-[1.6] text-brand [&:lang(km)]:leading-[1.75]">
              {t("eyebrowIssue")}
              {/* The left column names the journal from `lg`. */}
              <span className="lg:hidden">
                <span aria-hidden="true" className="font-normal text-text-muted">{" · "}</span>
                <Link href={journalPath(journal.slug)} className="focus-field rounded-sm hover:underline">{name}</Link>
              </span>
              {issue.is_special_issue && (
                <>
                  <span aria-hidden="true" className="font-normal text-text-muted">{" · "}</span>
                  <span className="text-accent-text">{t("specialIssue")}</span>
                </>
              )}
              {journal.access_model === "open" && (
                <>
                  <span aria-hidden="true" className="font-normal text-text-muted">{" · "}</span>
                  <span className="text-success-text">{t("accessModel.open")}</span>
                </>
              )}
            </p>
            <h1 id={TITLE_ID} className={`mt-2 ${JOURNAL_H1}`}>{issueHeading(issue, locale)}</h1>
            {issueTitle && (
              <p lang={langFor(issueTitle, locale) ?? undefined} className="mt-2.5 break-words font-record text-[18px] leading-[1.5] text-text-body lg:text-[21px] [&:lang(km)]:leading-[1.7]">
                {issueTitle}
              </p>
            )}
            <p className="mt-3 text-[15px] text-text-muted">
              {[published ? t("issuePublished", { date: published }) : null, t("articlesInLibrary", { count: articles.length })]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {description && (
              <p lang={langFor(description, locale) ?? undefined} className="mt-4 whitespace-pre-line text-[16px] leading-[1.75] text-text-body">
                {description}
              </p>
            )}
          </header>
        }
        aside={
          <>
            <JournalNameplate
              label={t("issueOf")}
              name={name}
              lang={langFor(name, locale) ?? undefined}
              href={journalPath(journal.slug)}
              issns={journalIssns(journal).map((r) => `${t(r.key)} ${r.value}`)}
            />
            <JournalWebsiteButton href={safeExternalUrl(journal.website_url)} locale={locale} />
            {/* A phone has the older and newer links under the contents. */}
            {others.length > 0 && (
              <nav aria-label={t("otherIssues")} className="mt-4 hidden border-t border-divider pt-4 text-[14.5px] lg:block">
                <p className="mb-1.5 text-[13px] font-semibold text-text-muted">{t("otherIssues")}</p>
                <ul>
                  {others.slice(0, OTHER_ISSUES).map((i) => (
                    <li key={i.id} className="py-[7px] leading-snug">
                      <Link href={issuePath(journal.slug, i.slug)} className={JOURNAL_LINK}>{issueLabelWithYear(i, locale)}</Link>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
          </>
        }
      >
        <section aria-labelledby="issue-toc" className={SECTION}>
          <h2 id="issue-toc" className={SECTION_HEADING_LATIN_FIRST}>
            {t("issueArticlesHeading")}
          </h2>
          <div className="mt-4">
            <IssueToc articles={articles} locale={locale} />
          </div>
        </section>

        <nav
          aria-label={t("issueNav")}
          className="mt-8 flex flex-wrap justify-between gap-x-6 border-t border-divider pt-3 text-[15px] font-semibold"
        >
          {older && (
            <Link href={issuePath(journal.slug, older.slug)} className={step}>
              <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
              {t("olderIssue", { issue: issueLabelWithYear(older, locale) })}
            </Link>
          )}
          <Link href={journalIssuesPath(journal.slug)} className={step}>{t("allIssues")}</Link>
          {newer && (
            <Link href={issuePath(journal.slug, newer.slug)} className={step}>
              {t("newerIssue", { issue: issueLabelWithYear(newer, locale) })}
              <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
            </Link>
          )}
        </nav>
      </JournalLayout>
    </>
  );
}
