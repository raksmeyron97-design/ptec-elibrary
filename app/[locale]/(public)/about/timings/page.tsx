import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { MapPin, Phone } from "lucide-react";
import { localeAlternates } from "@/lib/seo/alternates";
import { buildOpenGraph, buildTwitter } from "@/lib/seo/open-graph";
import { getOrgIdentity, getSiteConfig } from "@/lib/system-settings/config";
import { upcomingClosures } from "@/lib/system-settings/hours";
import { toAboutLocale, formatClock, formatDate, localized } from "@/lib/about/format";
import { resolveLibraryStatus } from "@/lib/about/status";
import { cambodiaWeekday, minutesToHHMM, todayIntervals } from "@/lib/about/schedule";
import { ABOUT_CONTENT_REVIEWED_AT, SPECIAL_SCHEDULE_ROWS } from "@/lib/about/content";
import AboutPageShell from "@/components/about/AboutPageShell";
import LibraryOpenStatus from "@/components/about/LibraryOpenStatus";
import WeeklyHoursTable from "@/components/about/WeeklyHoursTable";
import {
  ActionRow,
  AboutArrowLink,
  AboutExternalAction,
  AboutLinkAction,
} from "@/components/about/actions";
import {
  AboutSection,
  ContentLastUpdated,
  EmptyContentState,
  FactList,
  Note,
  accent,
} from "@/components/about/primitives";
import { siteNameFor } from "@/lib/seo/brand";

// Short window: the server-rendered status is only a first paint (the client
// refreshes it every minute), but a stale-by-an-hour cache would still show a
// visibly wrong badge to a visitor with JavaScript disabled.
export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "about.timings" });
  const org = await getOrgIdentity();
  const alternates = localeAlternates("/about/timings", locale);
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

export default async function LibraryTimingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = toAboutLocale(rawLocale);

  const otherLocale = locale === "km" ? "en" : "km";
  const t = await getTranslations("about");
  const tt = await getTranslations("about.timings");
  const ttOther = await getTranslations({ locale: otherLocale, namespace: "about.timings" });
  const cfg = await getSiteConfig();

  const now = new Date();
  const spec = cfg.hours.openingHoursSpec;
  const closures = cfg.hours.closures;
  const status = resolveLibraryStatus(now, spec, closures);
  const todayWeekday = cambodiaWeekday(now);
  const today = todayIntervals(spec, now);
  const upcoming = upcomingClosures(now, [...closures]);
  const reviewedDate = formatDate(ABOUT_CONTENT_REVIEWED_AT, locale);

  const todayLabel =
    today.length > 0
      ? today
          .map((r) => {
            const from = formatClock(minutesToHHMM(r.open), locale);
            const to = formatClock(minutesToHHMM(r.close), locale);
            return from && to ? `${from} – ${to}` : null;
          })
          .filter(Boolean)
          .join(" · ")
      : tt("weekly.closed");

  // Address is a plain string in settings; only offer directions when the
  // library has actually published a maps URL.
  const mapUrl = cfg.links.mapPlace?.trim() || null;
  const address = locale === "km" ? cfg.address.km : cfg.address.en;

  const sections = [
    { id: "hours", label: tt("weekly.heading") },
    { id: "closures", label: tt("exceptions.heading") },
    { id: "visit", label: tt("visit.heading") },
    { id: "online", label: tt("digital.closedHeading") },
  ];
  const link = "rounded font-medium text-brand hover:underline";

  return (
    <AboutPageShell
      page="timings"
      locale={locale}
      sections={sections}
      hero={{
        category: tt("category"),
        title: tt.rich("titleRich", { accent }),
        secondaryTitle: ttOther("title"),
        secondaryLang: otherLocale,
        intro: tt("intro"),
        action: (
          <>
            <AboutExternalAction href={mapUrl} icon={MapPin} variant="primary" newTab newTabLabel={t("meta.newTab")}>
              {t("actions.getDirections")}
            </AboutExternalAction>
            <AboutExternalAction href={cfg.phoneLibraryTel} icon={Phone}>
              {t("actions.callLibrary")}
            </AboutExternalAction>
          </>
        ),
      }}
      banner={
        <LibraryOpenStatus
          initialStatus={status}
          spec={[...spec]}
          closures={[...closures]}
          locale={locale}
        />
      }
    >
      {/* ── Opening hours ────────────────────────────────────────────── */}
      <AboutSection id="hours" title={tt("weekly.heading")} description={tt("weekly.caption")}>
        <WeeklyHoursTable
          spec={spec}
          // The 24/7 e-Library row is the subject of the last section; listing
          // it here as well would say the same thing twice on one page.
          specialRows={SPECIAL_SCHEDULE_ROWS.filter((row) => !row.alwaysOpen)}
          locale={locale}
          todayWeekday={todayWeekday}
          labels={{
            caption: tt("weekly.caption"),
            day: tt("weekly.day"),
            hours: tt("weekly.hours"),
            closed: tt("weekly.closed"),
            today: tt("weekly.today"),
            alwaysOpen: tt("weekly.alwaysOpen"),
            unavailable: tt("weekly.unavailable"),
            special: tt("weekly.special"),
          }}
        />
        {/* On a phone the status line has no room for the timezone note. */}
        <Note className="lg:hidden">{tt("status.timezoneNote")}</Note>
      </AboutSection>

      {/* ── Holidays and closures ────────────────────────────────────────
          Dated exceptions are kept apart from the weekly table: they come
          from a different field, they expire, and merging them into the
          table would make a one-off closure look permanent. */}
      <AboutSection id="closures" title={tt("exceptions.heading")} description={tt("exceptions.intro")}>
        {upcoming.length === 0 ? (
          <EmptyContentState title={tt("exceptions.none")} body={tt("exceptions.noneBody")} />
        ) : (
          <ul className="border-t border-divider">
            {upcoming.map((closure) => {
              const reason = localized(closure.reason, locale);
              const from = formatDate(closure.from, locale);
              const to = formatDate(closure.to, locale);
              return (
                <li
                  key={`${closure.from}-${closure.to}`}
                  className="border-b border-divider/60 py-3.5 text-[15px]"
                >
                  <p className="font-semibold text-text-heading">
                    {from && to && from !== to
                      ? tt("exceptions.dateRange", { from, to })
                      : (from ?? closure.from)}
                  </p>
                  {reason && (
                    <p lang={reason.lang} className="about-wrap mt-0.5 text-text-body">
                      {reason.text}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </AboutSection>

      {/* ── Plan your visit ──────────────────────────────────────────── */}
      <AboutSection id="visit" title={tt("visit.heading")} description={tt("physical.body")}>
        <FactList
          facts={[
            { key: "address", label: tt("visit.addressLabel"), value: address },
            {
              key: "phone",
              label: tt("visit.phoneLabel"),
              value: cfg.phoneLibrary ? (
                <a href={cfg.phoneLibraryTel} className={link}>
                  {cfg.phoneLibrary}
                </a>
              ) : null,
            },
            { key: "today", label: tt("physical.todayLabel"), value: todayLabel },
          ].filter((fact) => fact.value)}
        />
        {/* The next scheduled closure, where someone planning a visit sees it. */}
        {upcoming.length > 0 && (
          <Note>
            {tt("exceptions.heading")}:{" "}
            <a href="#closures" className={link}>
              {formatDate(upcoming[0].from, locale) ?? upcoming[0].from}
            </a>
          </Note>
        )}
        <ActionRow className="mt-6">
          <AboutExternalAction href={mapUrl} icon={MapPin} newTab newTabLabel={t("meta.newTab")}>
            {t("actions.getDirections")}
          </AboutExternalAction>
          <AboutLinkAction href="/contact">{t("actions.contactLibrary")}</AboutLinkAction>
          <AboutArrowLink href="/about/rules">{t("actions.viewRules")}</AboutArrowLink>
        </ActionRow>
      </AboutSection>

      {/* ── When the library is closed ───────────────────────────────────
          "The building is closed" and "you can't read anything" are
          different statements; this section is why. */}
      <AboutSection id="online" title={tt("digital.closedHeading")}>
        <p className="about-copy about-measure text-[15px] text-text-body lg:text-[16px]">
          {tt("digital.closedBody")}
        </p>
        <div className="mt-2" data-about-print="hide">
          <AboutArrowLink href="/books">{t("actions.browseELibrary")}</AboutArrowLink>
        </div>
        <ContentLastUpdated
          reviewedLabel={reviewedDate ? t("meta.reviewed", { date: reviewedDate }) : null}
          note={t("meta.sourceNote")}
          className="mt-8"
        />
      </AboutSection>
    </AboutPageShell>
  );
}
