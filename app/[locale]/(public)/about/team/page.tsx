import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { MessageCircle, Phone } from "lucide-react";
import { SITE_URL } from "@/lib/seo/site";
import { localeAlternates } from "@/lib/seo/alternates";
import { buildOpenGraph, buildTwitter } from "@/lib/seo/open-graph";
import { getOrgIdentity, getSiteConfig } from "@/lib/system-settings/config";
import { getPublicTeamData } from "@/lib/team/data";
import type { PublicTeamMember } from "@/lib/team/public";
import { teamRosterGroups } from "@/lib/team/roster";
import { groupWeeklySpec } from "@/lib/about/schedule";
import { toAboutLocale, formatDate, formatNumber } from "@/lib/about/format";
import { ABOUT_CONTENT_REVIEWED_AT } from "@/lib/about/content";
import AboutPageShell from "@/components/about/AboutPageShell";
import PeopleRoster, { rosterSections } from "@/components/about/PeopleRoster";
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

// Published team data is public and changes rarely; the admin actions call
// revalidatePath("/about/team") on every change, so a long window is safe.
export const revalidate = 600;

/** Below this roster size the metadata strip is suppressed — see the comment
 *  at its call site. Four is the point at which "Team members" and "Service
 *  areas" start describing a team rather than a person. */
const METRICS_MIN_MEMBERS = 4;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "about.team" });
  const org = await getOrgIdentity();
  const alternates = localeAlternates("/about/team", locale);
  // The document <title> gets the brand from the site's titleTemplate
  // ("%s · PTEC Library"), so `title` must NOT repeat it. An Open Graph title
  // travels alone into a social card, so that one is branded explicitly.
  const title = t("metaTitle");
  const description = t("metaDescription");
  const socialTitle = `${title} · ${siteNameFor(org, locale)}`;

  // One builder, so this block cannot drift from its four identical siblings
  // again: all five hand-wrote siteName + locale and none of them carried
  // og:locale:alternate or an og:image:alt, verified absent on production
  // 2026-09-20.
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

export default async function TeamPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = toAboutLocale(rawLocale);

  const otherLocale = locale === "km" ? "en" : "km";
  const [t, tt, ttOther, tRoster, { members, sections }, cfg] = await Promise.all([
    getTranslations("about"),
    getTranslations("about.team"),
    getTranslations({ locale: otherLocale, namespace: "about.team" }),
    getTranslations("about.roster"),
    getPublicTeamData(),
    getSiteConfig(),
  ]);

  // ── Metrics ───────────────────────────────────────────────────────────
  // Every one is DERIVED from real data. There is no hardcoded "1 team
  // member / 1 service area" here: when the directory is empty the metrics
  // block is not rendered at all, because a row of zeroes says nothing.
  //
  const daysOpen = groupWeeklySpec(cfg.hours.openingHoursSpec).open.reduce(
    (sum, group) => sum + group.days.length,
    0,
  );
  const reviewedDate = formatDate(ABOUT_CONTENT_REVIEWED_AT, locale);

  // ── The roster ────────────────────────────────────────────────────────
  // The same grouped, navy-banded roster /about/committee draws. Groups are
  // the library's own team sections in their display order; the FIRST one
  // with anyone in it is the leadership tier (lib/team/roster.ts states the
  // rule — the team schema has no layout column, and which section leads is
  // whichever one the admin puts first).
  const groups = teamRosterGroups(members, sections);

  // Three derived figures. Hidden below METRICS_MIN_MEMBERS: "1 team member ·
  // 1 service area" draws the eye straight to how small the team is, which is
  // the opposite of what a summary is for.
  const showFigures = members.length >= METRICS_MIN_MEMBERS;

  // Structured data — public, non-contact fields only. Admin-authored names
  // flow in here, so it must go through <PageJsonLd> (which escapes "<" and
  // neutralises a "</script>" breakout), never a raw JSON.stringify.
  const pageUrl = `${SITE_URL}${locale === "km" ? "/km" : ""}/about/team`;
  const profileUrl = (slug: string) =>
    `${SITE_URL}${locale === "km" ? "/km" : ""}/about/team/${slug}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name: tt("metaTitle"),
    description: tt("metaDescription"),
    url: pageUrl,
    inLanguage: ["en", "km"],
    // The library, by reference: the page's graph declares it (and its
    // parent college) once. The staff list is what this page adds.
    about: {
      "@id": LIBRARY_ID,
      employee: members.map((m) => ({
        "@type": "Person",
        name: m.name_en || m.name_km,
        ...(m.position_en ? { jobTitle: m.position_en } : {}),
        // The employee nodes used to carry no URL at all, so nothing in the
        // markup connected this page to the profile pages it links to. Giving
        // each an @id/url lets a crawler resolve the two as one entity.
        ...(m.slug ? { "@id": profileUrl(m.slug), url: profileUrl(m.slug) } : {}),
        worksFor: { "@id": LIBRARY_ID },
      })),
    },
  };

  // A second, separate node: ItemList is the shape Google reads for "this page
  // is a list of those pages", and it is what surfaces the individual profiles
  // as crawlable list items. Only members with a real profile page are listed —
  // an ItemList entry pointing at nothing is worse than a shorter list.
  const listedMembers = members.filter(
    (m): m is PublicTeamMember & { slug: string } => Boolean(m.slug),
  );
  const itemListJsonLd =
    listedMembers.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: tt("directory.heading"),
          description: tt("metaDescription"),
          url: pageUrl,
          numberOfItems: listedMembers.length,
          itemListOrder: "https://schema.org/ItemListOrderAscending",
          itemListElement: listedMembers.map((m, i) => ({
            "@type": "ListItem",
            position: i + 1,
            url: profileUrl(m.slug),
            item: {
              "@type": "Person",
              "@id": profileUrl(m.slug),
              name: m.name_en || m.name_km,
              ...(m.position_en ? { jobTitle: m.position_en } : {}),
              ...(m.photo_url ? { image: m.photo_url } : {}),
              url: profileUrl(m.slug),
            },
          })),
        }
      : null;

  const sectionNav = [
    { id: "overview", label: tt("overview.short") },
    ...rosterSections(groups, locale, tRoster("unsectioned")),
    { id: "contact", label: tt("contact.short") },
  ];

  return (
    <AboutPageShell
      page="team"
      locale={locale}
      jsonLd={[jsonLd, itemListJsonLd]}
      hero={{
        category: tt("category"),
        title: tt.rich("titleRich", { accent }),
        secondaryTitle: ttOther("title"),
        secondaryLang: otherLocale,
        intro: tt("introLead"),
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
      }}
      sections={sectionNav}
    >
      {/* ── Our team ─────────────────────────────────────────────────────
          The library's own sentence about the team, and three figures each
          DERIVED from real data. No placeholder people are ever invented:
          when nothing is published the page says so and routes the reader
          to the official desk. */}
      <AboutSection id="overview" title={tt("overview.heading")} description={tt("mission.body")}>
        {members.length === 0 ? (
          <EmptyContentState
            title={tt("empty.heading")}
            body={tt("empty.body")}
            action={
              <AboutExternalAction href={cfg.phoneLibraryTel} icon={Phone}>
                {t("actions.callLibrary")}
              </AboutExternalAction>
            }
          />
        ) : (
          showFigures && (
            <StatRow
              items={[
                { key: "members", value: formatNumber(members.length, locale), label: tt("metrics.members") },
                { key: "areas", value: formatNumber(groups.length, locale), label: tt("metrics.serviceAreas") },
                { key: "days", value: formatNumber(daysOpen, locale), label: tt("metrics.daysOpen") },
              ]}
            />
          )
        )}
      </AboutSection>

      {/* ── One section per team group, leadership first ─────────────────
          Groups are the library's own team sections in their display
          order; the FIRST one with anyone in it is the leadership tier
          (lib/team/roster.ts states the rule). */}
      <PeopleRoster groups={groups} locale={locale} />

      {/* ── Need help ────────────────────────────────────────────────────
          The privacy note is the most important line here: it tells
          readers why they are not seeing anyone's mobile number. */}
      <AboutSection id="contact" title={tt("contact.heading")} description={tt("contact.body")}>
        <OfficialContactDetails
          deskLabel={tt("contact.deskLabel")}
          desk={cfg.phoneLibrary}
          deskHref={cfg.phoneLibraryTel}
          emailLabel={tt("contact.emailLabel")}
          email={cfg.email}
          hoursLabel={tt("contact.hoursLabel")}
          hours={locale === "km" ? cfg.hours.km : cfg.hours.en}
          privacyNote={tt("contact.officialOnly")}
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
