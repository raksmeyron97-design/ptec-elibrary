import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { localeAlternates } from "@/lib/seo/alternates";
import { buildOpenGraph, buildTwitter } from "@/lib/seo/open-graph";
import { getOrgIdentity } from "@/lib/system-settings/config";
import { toAboutLocale, formatDate, formatNumber, localized } from "@/lib/about/format";
import {
  ABOUT_CONTENT_REVIEWED_AT,
  DEPARTMENT_CONTEXT,
  FOUNDING_STORY,
  FOUNDING_YEAR,
  FUTURE_GOAL,
  FUTURE_GOAL_EMPHASIS,
  JOURNEY_ACHIEVEMENTS,
  JOURNEY_MILESTONES,
  ROADMAP_ITEMS,
} from "@/lib/about/content";
import AboutPageShell from "@/components/about/AboutPageShell";
import JourneyTimeline from "@/components/about/JourneyTimeline";
import {
  AboutSection,
  ContentLastUpdated,
  GOLD,
  SubHeading,
  accent,
} from "@/components/about/primitives";
import { siteNameFor } from "@/lib/seo/brand";

// Institutional history changes rarely; the copy is compiled in. ISR keeps the
// page on the CDN while still picking up a settings change (org identity) on
// the next revalidation.
export const revalidate = 3600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "about.journey" });
  const org = await getOrgIdentity();
  const alternates = localeAlternates("/about/our-journey", locale);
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

/** The goal with its emphasised phrase in gold. The phrase comes from the
 *  content file in the goal's own language; if it no longer occurs in the
 *  goal, the sentence is shown plain rather than half-highlighted. */
function GoalStatement({ text, emphasis }: { text: string; emphasis: string | null }) {
  const at = emphasis ? text.indexOf(emphasis) : -1;
  if (!emphasis || at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <span className={GOLD}>{emphasis}</span>
      {text.slice(at + emphasis.length)}
    </>
  );
}

export default async function OurJourneyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = toAboutLocale(rawLocale);
  const otherLocale = locale === "km" ? "en" : "km";

  const [t, tj, tjOther] = await Promise.all([
    getTranslations("about"),
    getTranslations("about.journey"),
    getTranslations({ locale: otherLocale, namespace: "about.journey" }),
  ]);

  const foundingStory = localized(FOUNDING_STORY, locale);
  const context = localized(DEPARTMENT_CONTEXT, locale);
  const goal = localized(FUTURE_GOAL, locale);
  // The emphasis must be read in the language the goal was actually shown in
  // (`localized` falls back across languages), or it can never match.
  const goalEmphasis = goal ? (FUTURE_GOAL_EMPHASIS[goal.lang] ?? null) : null;
  const reviewedDate = formatDate(ABOUT_CONTENT_REVIEWED_AT, locale);
  // An achievement with a confirmed figure leads, so the one number on the
  // grid opens it instead of floating mid-row. Otherwise content order.
  const hasFigure = (a: (typeof JOURNEY_ACHIEVEMENTS)[number]) => a.count?.confidence === "verified";
  const achievements = [...JOURNEY_ACHIEVEMENTS].sort((a, b) => Number(hasFigure(b)) - Number(hasFigure(a)));

  return (
    <AboutPageShell
      page="ourJourney"
      locale={locale}
      hero={{
        category: tj("category"),
        title: tj.rich("titleRich", { accent }),
        secondaryTitle: tjOther("title"),
        secondaryLang: otherLocale,
        intro: tj("intro"),
        meta: `${tj("established", { year: FOUNDING_YEAR })} · ${t("committee.department")}`,
      }}
      sections={[
        { id: "founding", label: tj("founding.short") },
        { id: "achievements", label: tj("achievements.short") },
        { id: "timeline", label: tj("timeline.heading") },
        { id: "roadmap", label: tj("roadmap.short") },
      ]}
    >
      {/* ── How it began ─────────────────────────────────────────────── */}
      <AboutSection id="founding" title={tj("founding.heading")}>
        {foundingStory && (
          <p lang={foundingStory.lang} className="about-copy about-measure text-[16px] text-text-body">
            {foundingStory.text}
          </p>
        )}
        {context && (
          <>
            <SubHeading className="mt-7">{tj("founding.context")}</SubHeading>
            <p lang={context.lang} className="about-copy about-measure mt-1.5 text-[16px] text-text-body">
              {context.text}
            </p>
          </>
        )}
      </AboutSection>

      {/* ── Achievements ─────────────────────────────────────────────────
          An item shows a number ONLY when content.ts marks the figure
          verified. The research bulletin deliberately has none: the source
          states four titles in §1.4 and six volumes in §2.4. */}
      <AboutSection
        id="achievements"
        title={tj("achievements.heading")}
        description={tj("achievements.intro")}
      >
        <ul className="grid gap-x-12 gap-y-8 sm:grid-cols-2">
          {achievements.map((achievement) => {
            const title = localized(achievement.title, locale);
            const description = localized(achievement.description, locale);
            const figure = hasFigure(achievement) ? formatNumber(achievement.count!.value, locale) : null;

            return (
              <li key={achievement.id} className="border-t border-divider pt-4">
                {figure && (
                  <p className="mb-1 font-record text-[34px] font-semibold leading-none tabular-nums text-brand lg:text-[40px]">
                    {figure}
                    {achievement.isMinimum && (
                      <>
                        <span aria-hidden="true">+</span>
                        <span className="sr-only"> ({tj("achievements.minimumPrefix")})</span>
                      </>
                    )}
                  </p>
                )}
                {title && <SubHeading lang={title.lang}>{title.text}</SubHeading>}
                {description && (
                  <p lang={description.lang} className="about-copy mt-1 text-[15px] text-text-muted">
                    {description.text}
                  </p>
                )}
                {/* Quiet, honest marker where the source states a figure
                    but contradicts itself. */}
                {!figure && achievement.id === "research-bulletin" && (
                  <p className="mt-1.5 text-[13px] text-text-muted">{tj("achievements.noFigure")}</p>
                )}
              </li>
            );
          })}
        </ul>
      </AboutSection>

      {/* ── Timeline ─────────────────────────────────────────────────── */}
      <AboutSection id="timeline" title={tj("timeline.heading")} description={tj("timeline.intro")}>
        <JourneyTimeline
          milestones={JOURNEY_MILESTONES}
          locale={locale}
          yearLabel={tj("timeline.yearLabel")}
          moreComingTitle={tj("timeline.moreComing")}
          moreComingBody={tj("timeline.moreComingBody")}
        />
      </AboutSection>

      {/* "Growth and development" (§2.5 of the source form) was submitted
          blank. It is not rendered: an empty section is not information.
          Restore it here once the library supplies figures. */}

      {/* ── Where the library is heading ─────────────────────────────── */}
      <AboutSection id="roadmap" title={tj("roadmap.heading")}>
        {goal && (
          <figure>
            <blockquote
              lang={goal.lang}
              className="about-title about-wrap font-record text-[28px] font-semibold leading-[1.3] text-brand lg:text-[36px]"
            >
              “<GoalStatement text={goal.text} emphasis={goalEmphasis} />
              {goal.lang === "km" ? "។" : "."}”
            </blockquote>
            <figcaption className="about-copy mt-3 text-[14px] text-text-muted">
              {tj("roadmap.caption")}
            </figcaption>
          </figure>
        )}

        <ol className="mt-8 border-t border-divider">
          {ROADMAP_ITEMS.map((item, index) => {
            const title = localized(item.title, locale);
            const description = localized(item.description, locale);
            return (
              <li
                key={item.id}
                className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-4 border-b border-divider/60 py-4 sm:grid-cols-[3rem_minmax(0,1fr)]"
              >
                <span aria-hidden="true" className={`font-record text-[18px] font-semibold tabular-nums ${GOLD}`}>
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0">
                  {title && <SubHeading lang={title.lang}>{title.text}</SubHeading>}
                  {description && (
                    <p lang={description.lang} className="about-copy mt-1 text-[15px] text-text-muted">
                      {description.text}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        <ContentLastUpdated
          reviewedLabel={reviewedDate ? t("meta.reviewed", { date: reviewedDate }) : null}
          note={t("meta.sourceNote")}
          className="mt-8"
        />
      </AboutSection>
    </AboutPageShell>
  );
}
