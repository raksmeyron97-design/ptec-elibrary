// /journals/<journal>/issues — every public issue of one journal, newest first,
// grouped by year, in the journal page's own two columns. An issue is listed only when it has a published article
// (the same rule its own page and the sitemap use), so every link here resolves.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import PageJsonLd from "@/components/seo/PageJsonLd";
import JournalLayout, { JOURNAL_H1, JOURNAL_LINK, JournalNameplate, JournalWebsiteButton } from "@/components/ui/journals/JournalLayout";
import SectionNav from "@/components/ui/record/SectionNav";
import { SECTION, SECTION_HEADING_LATIN_FIRST } from "@/components/ui/record/styles";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { buildIssuesListMetadata, issuesListJsonLd, type JournalPageSeoInput } from "@/lib/seo/journal-seo";
import { getJournalBySlug, getJournalOverview, type JournalSummary } from "@/lib/journals/data";
import { formatJournalDate, issueLabel, issueSubtitle, journalTitle, officialTitleKm } from "@/lib/journals/types";
import { issuePath, journalIssuesPath, journalPath, JOURNALS_PATH } from "@/lib/journals/urls";
import { journalIssns } from "@/lib/journals/issn";
import { groupIssuesByYear } from "@/lib/journals/order";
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

type PageProps = { params: Promise<{ slug: string; locale: string }> };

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

const TITLE_ID = "issues-title";

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug: rawSlug, locale } = await params;
  const slug = decodeSlugParam(rawSlug);
  const journal = await getJournalBySlug(slug);
  if (!journal) return { title: "Journal not found", robots: { index: false, follow: true } };
  const [t, overview, org] = await Promise.all([
    getTranslations({ locale, namespace: "journals" }),
    getJournalOverview(journal.id),
    getOrgIdentity(),
  ]);
  const name = journalTitle(journal, locale);
  return buildIssuesListMetadata(
    toSeo(journal),
    locale,
    { title: t("issuesTitle", { journal: name }), description: t("issuesDescription", { journal: name }) },
    overview.issues.length,
    org,
  );
}

export default async function JournalIssuesPage({ params }: PageProps) {
  const { slug: rawSlug, locale } = await params;
  const slug = decodeSlugParam(rawSlug);
  const journal = await getJournalBySlug(slug);
  if (!journal) notFound();

  const [t, overview] = await Promise.all([
    getTranslations({ locale, namespace: "journals" }),
    getJournalOverview(journal.id),
  ]);
  const name = journalTitle(journal, locale);
  const crumbs = [
    { label: t("breadcrumbHome"), href: "/" },
    { label: t("breadcrumbJournals"), href: JOURNALS_PATH },
    { label: name, href: journalPath(journal.slug) },
    { label: t("breadcrumbIssues") },
  ];

  const years = groupIssuesByYear(overview.issues);
  const yearId = (year: number | null) => `issues-${year ?? "undated"}`;
  // No year on any issue: the one group is simply "Issues".
  const yearLabel = (year: number | null) =>
    year ? String(year) : years.length === 1 ? t("issuesHeading") : t("yearNotStated");
  const nav = years.map((g) => ({ id: yearId(g.year), label: yearLabel(g.year) }));

  return (
    <>
      <PageJsonLd
        nodes={[
          issuesListJsonLd(
            toSeo(journal),
            locale,
            overview.issues.map((i) => ({ slug: i.slug, label: issueLabel(i, locale) })),
            t("issuesTitle", { journal: name }),
          ),
          breadcrumbSchema(
            [
              { name: crumbs[0].label, path: "/" },
              { name: crumbs[1].label, path: JOURNALS_PATH },
              { name, path: journalPath(journal.slug) },
              { name: crumbs[3].label, path: journalIssuesPath(journal.slug) },
            ],
            { locale },
          ),
        ]}
      />
      <JournalLayout
        crumbs={crumbs}
        labelledBy={TITLE_ID}
        head={
          <h1 id={TITLE_ID} className={JOURNAL_H1}>
            {t("issuesTitle", { journal: name })}
          </h1>
        }
        aside={
          <>
            <JournalNameplate
              label={t("issuesOf")}
              name={name}
              lang={langFor(name, locale) ?? undefined}
              href={journalPath(journal.slug)}
              issns={journalIssns(journal).map((r) => `${t(r.key)} ${r.value}`)}
            />
            <JournalWebsiteButton href={safeExternalUrl(journal.website_url)} locale={locale} />
            <div className="mt-4 hidden lg:block">
              <SectionNav motion variant="rail" items={nav} />
            </div>
          </>
        }
      >
        <SectionNav motion variant="tabs" items={nav} />
        {years.length === 0 && <p className="mt-6 text-[15px] text-text-muted">{t("noIssues")}</p>}
        {years.map((group, i) => (
          <section
            key={yearId(group.year)}
            id={yearId(group.year)}
            aria-labelledby={`${yearId(group.year)}-heading`}
            className={i === 0 && years.length > 1 ? `${SECTION} max-lg:mt-0 max-lg:border-t-0` : SECTION}
          >
            <h2 id={`${yearId(group.year)}-heading`} className={`${SECTION_HEADING_LATIN_FIRST} tabular-nums`}>
              {yearLabel(group.year)}
            </h2>
            <ul className="mt-2 divide-y divide-divider">
              {group.issues.map((issue) => {
                const subtitle = issueSubtitle(issue, locale);
                return (
                  <li key={issue.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 py-3.5">
                    <div className="min-w-0">
                      <Link href={issuePath(journal.slug, issue.slug)} className={`${JOURNAL_LINK} text-[17px] font-semibold`}>
                        {issueLabel(issue, locale)}
                      </Link>
                      {issue.is_special_issue && (
                        <span className="ml-2 text-[14px] font-semibold text-accent-text">{t("specialIssue")}</span>
                      )}
                      {subtitle && (
                        <p lang={langFor(subtitle, locale) ?? undefined} className="mt-0.5 break-words text-[15px] text-text-body">
                          {subtitle}
                        </p>
                      )}
                    </div>
                    <p className="text-[14px] text-text-muted">
                      {[
                        formatJournalDate(issue.published_date, locale),
                        t("articleCount", { count: overview.issueArticleCounts[issue.id] ?? 0 }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </JournalLayout>
    </>
  );
}
