import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { MessageCircle, Phone } from "lucide-react";

import { SITE_URL } from "@/lib/seo/site";
import { localeAlternates } from "@/lib/seo/alternates";
import { buildOpenGraph, buildTwitter } from "@/lib/seo/open-graph";
import { getOrgIdentity, getSiteConfig } from "@/lib/system-settings/config";
import { getPublicCommitteeData } from "@/lib/committee/data";
import { publishedCount, type PublicCommitteeMember } from "@/lib/committee/public";
import { committeeRosterGroups } from "@/lib/committee/roster";
import { toAboutLocale, formatDate, formatNumber } from "@/lib/about/format";
import { ABOUT_CONTENT_REVIEWED_AT, COMMITTEE_HEAD_MESSAGE } from "@/lib/about/content";
import { resolveHeadMessage } from "@/lib/committee/presentation";
import AboutPageShell from "@/components/about/AboutPageShell";
import CommitteeMessage from "@/components/about/CommitteeMessage";
import CommitteeOrgChart from "@/components/about/CommitteeOrgChart";
import CommitteeGroupCards from "@/components/about/CommitteeGroupCards";
import PrintPageAction from "@/components/about/PrintPageAction";
import {
  AboutArrowLink,
  AboutExternalAction,
  AboutLinkAction,
  OfficialContactDetails,
} from "@/components/about/actions";
import {
  AboutSection,
  ContentLastUpdated,
  EmptyContentState,
  StatRow,
  accent,
} from "@/components/about/primitives";
import { siteNameFor } from "@/lib/seo/brand";
import { LIBRARY_ID } from "@/lib/seo/entity-ids";

// The committee changes rarely and every admin mutation revalidates this path
// (app/(admin)/admin/(protected)/team/committee/actions.ts), as does every edit
// to a team member — the same people are rendered here.
export const revalidate = 600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "about.committee" });
  const org = await getOrgIdentity();
  const alternates = localeAlternates("/about/committee", locale);
  // The document <title> gets the brand from the site's titleTemplate, so
  // `title` must not repeat it; an OG title travels alone into a social card.
  const title = t("metaTitle");
  const description = t("metaDescription");
  const socialTitle = `${title} · ${siteNameFor(org, locale)}`;

  const openGraph = buildOpenGraph({
    locale,
    org,
    title: socialTitle,
    description,
    type: "website" as const,
    url: alternates.canonical,
  });

  return {
    title,
    description,
    alternates,
    openGraph,
    twitter: buildTwitter({
      card: "summary_large_image",
      title: socialTitle,
      description,
      images: openGraph.images,
    }),
  };
}

export default async function LibraryCommitteePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = toAboutLocale(rawLocale);

  const otherLocale = locale === "km" ? "en" : "km";
  // The chart's title is printed in BOTH scripts whatever the page locale —
  // it replicates the college's bilingual document — so both catalogues are
  // read explicitly.
  const [t, tc, tr, tcKm, tcEn, { groups, unavailable }, cfg, org] = await Promise.all([
    getTranslations("about"),
    getTranslations("about.committee"),
    getTranslations("about.roster"),
    getTranslations({ locale: "km", namespace: "about.committee" }),
    getTranslations({ locale: "en", namespace: "about.committee" }),
    getPublicCommitteeData(),
    getSiteConfig(),
    getOrgIdentity(),
  ]);
  const tcOther = otherLocale === "km" ? tcKm : tcEn;

  const members = groups.flatMap((group) => group.members);
  const total = publishedCount(groups);
  // One shape for all three sections, so the message's signer, the chart and
  // the group cards cannot disagree about who sits where.
  const roster = committeeRosterGroups(groups);
  const headMessage = resolveHeadMessage(COMMITTEE_HEAD_MESSAGE, roster, locale);
  const reviewedDate = formatDate(ABOUT_CONTENT_REVIEWED_AT, locale);
  const leadershipRoles = roster
    .filter((group) => group.layout === "leadership")
    .reduce((sum, group) => sum + group.people.length, 0);
  const published = !unavailable && total > 0;

  const pageUrl = `${SITE_URL}${locale === "km" ? "/km" : ""}/about/committee`;
  const profileUrl = (slug: string) =>
    `${SITE_URL}${locale === "km" ? "/km" : ""}/about/team/${slug}`;

  /* Structured data describes what is actually published and nothing else.
     Committee members are `member` of the library Organization — not
     `employee`, which is what /about/team asserts about staff and would be a
     claim this page has no basis for: sitting on the committee is a role, and
     some holders of it are college staff rather than library staff.

     Names are admin-authored, so this goes through <PageJsonLd> (which escapes a
     "</script>" breakout), never a raw JSON.stringify. */
  const jsonLd =
    total > 0
      ? {
          "@context": "https://schema.org",
          "@type": "AboutPage",
          name: tc("metaTitle"),
          description: tc("metaDescription"),
          url: pageUrl,
          inLanguage: ["en", "km"],
          // The library, by reference: the page's graph declares it (and its
          // parent college) once. The member list is what this page adds.
          about: {
            "@id": LIBRARY_ID,
            member: members.map((m) => ({
              "@type": "Person",
              name: m.name_en || m.name_km,
              // The committee role, when one was entered — never the staff
              // position dressed up as one.
              ...(m.role_en ? { jobTitle: m.role_en } : {}),
              ...(m.slug ? { "@id": profileUrl(m.slug), url: profileUrl(m.slug) } : {}),
            })),
          },
        }
      : null;

  /* An ItemList surfaces the individual profiles as crawlable list items —
     but only members who HAVE a profile page. A list item pointing at nothing
     is worse than a shorter list, and the view already withholds the slug of
     anyone who is not published on /about/team. */
  const listed = members.filter(
    (m): m is PublicCommitteeMember & { slug: string } => Boolean(m.slug),
  );
  const itemListJsonLd =
    listed.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: tc("roster.heading"),
          url: pageUrl,
          numberOfItems: listed.length,
          itemListOrder: "https://schema.org/ItemListOrderAscending",
          itemListElement: listed.map((m, i) => ({
            "@type": "ListItem",
            position: i + 1,
            url: profileUrl(m.slug),
            item: {
              "@type": "Person",
              "@id": profileUrl(m.slug),
              name: m.name_en || m.name_km,
              ...(m.role_en ? { jobTitle: m.role_en } : {}),
              ...(m.photo_url ? { image: m.photo_url } : {}),
              url: profileUrl(m.slug),
            },
          })),
        }
      : null;

  const sectionNav = [
    { id: "about", label: tc("about.short") },
    { id: "chart", label: tc("chart.heading") },
    ...(published ? [{ id: "groups", label: tc("groups.short") }] : []),
    { id: "contact", label: tc("contact.short") },
  ];

  return (
    <AboutPageShell
      page="committee"
      locale={locale}
      jsonLd={[jsonLd, itemListJsonLd]}
      hero={{
        category: tc("category"),
        title: tc.rich("titleRich", { accent }),
        secondaryTitle: tcOther("title"),
        secondaryLang: otherLocale,
        intro: tc("intro"),
        action: (
          <>
            <AboutLinkAction href="/contact" icon={Phone} variant="primary">
              {t("actions.contactLibrary")}
            </AboutLinkAction>
            <AboutExternalAction
              href={cfg.links.telegram}
              icon={MessageCircle}
              newTab
              newTabLabel={t("meta.newTab")}
            >
              {t("actions.askLibrarian")}
            </AboutExternalAction>
          </>
        ),
        /* The committee is a body OF a named department — that is what tells
           a reader which committee this is; the college has more than one. */
        meta: (
          <span lang={locale}>
            {tc("department")} · {locale === "km" ? org.institutionNameKm : org.institutionName}
          </span>
        ),
      }}
      sections={sectionNav}
    >
      {/* ── About the committee ──────────────────────────────────────────
          The purpose is true whether or not any seat is published, so it
          always renders. The Head's message stays hidden until the library
          supplies its text AND the signer resolves to a published seat. */}
      <AboutSection id="about" title={tc("about.heading")}>
        <p className="about-copy about-measure text-[16px] text-text-body">{tc("purpose.body")}</p>
        {published && (
          <StatRow
            className="mt-7"
            items={[
              { key: "members", value: formatNumber(total, locale), label: tc("stats.members") },
              { key: "groups", value: formatNumber(roster.length, locale), label: tc("stats.groups") },
              {
                key: "leadership",
                value: formatNumber(leadershipRoles, locale),
                label: tc("stats.leadershipRoles"),
              },
            ]}
          />
        )}
        {headMessage && (
          <CommitteeMessage
            locale={locale}
            message={headMessage}
            copy={{
              messageHeading: tc("message.heading"),
              signoff: tc("message.signoff"),
              department: tc("department"),
              college: locale === "km" ? org.institutionNameKm : org.institutionName,
            }}
          />
        )}
      </AboutSection>

      {/* ── Organisation chart, with the page's three states ───────────── */}
      <AboutSection id="chart" title={tc("chart.heading")}>
        {unavailable ? (
          /* A failed read is NOT an empty committee. Saying "no members are
             published" when the database did not answer is a false statement
             about the institution, so the two are told apart. */
          <EmptyContentState title={tc("unavailable.label")} body={tc("unavailable.body")} />
        ) : total === 0 ? (
          <EmptyContentState
            title={tc("empty.heading")}
            body={tc("empty.body")}
            action={
              <AboutExternalAction href={cfg.phoneLibraryTel} icon={Phone}>
                {t("actions.callLibrary")}
              </AboutExternalAction>
            }
          />
        ) : (
          <>
            <CommitteeOrgChart
              groups={roster}
              locale={locale}
              copy={{
                titleKm: tcKm("chart.title"),
                titleEn: tcEn("chart.title"),
                caption: tc("chart.caption"),
                count: (count) => tc("roster.count", { count }),
                viewProfileOf: (name) => tr("viewProfileOf", { name }),
                noPhoto: tr("noPhoto"),
              }}
            />
            <div className="mt-4">
              <PrintPageAction label={tc("chart.print")} isolate="#committee-org-chart" />
            </div>
          </>
        )}
      </AboutSection>

      {/* ── Committee groups ─────────────────────────────────────────── */}
      {published && (
        <AboutSection id="groups" title={tc("groups.heading")}>
          <CommitteeGroupCards
            groups={roster}
            locale={locale}
            copy={{
              unsectioned: tr("unsectioned"),
              count: (count) => tc("groups.count", { count }),
              viewMembers: tc("groups.viewMembers"),
              viewMembersOf: (group) => tc("groups.viewMembersOf", { group }),
            }}
          />
        </AboutSection>
      )}

      {/* ── Questions about governance ───────────────────────────────── */}
      <AboutSection id="contact" title={tc("contact.heading")} description={tc("contact.body")}>
        <OfficialContactDetails
          deskLabel={tc("contact.deskLabel")}
          desk={cfg.phoneLibrary}
          deskHref={cfg.phoneLibraryTel}
          emailLabel={tc("contact.emailLabel")}
          email={cfg.email}
          addressLabel={tc("contact.addressLabel")}
          address={locale === "km" ? cfg.address.km : cfg.address.en}
          hoursLabel={tc("contact.hoursLabel")}
          hours={locale === "km" ? cfg.hours.km : cfg.hours.en}
          privacyNote={tc("contact.officialOnly")}
          actions={
            <>
              <AboutLinkAction href="/contact" icon={Phone}>
                {t("actions.contactLibrary")}
              </AboutLinkAction>
              <AboutArrowLink href="/about/timings">{t("actions.viewTimings")}</AboutArrowLink>
            </>
          }
        />
        <ContentLastUpdated
          reviewedLabel={reviewedDate ? t("meta.reviewed", { date: reviewedDate }) : null}
          className="mt-8"
        />
      </AboutSection>
    </AboutPageShell>
  );
}
