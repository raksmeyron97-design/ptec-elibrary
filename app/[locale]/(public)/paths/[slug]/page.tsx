import type { Metadata } from "next";
import { decodeSlugParam } from "@/lib/slug";
import { Link } from "@/i18n/navigation";
import { notFound } from "next/navigation";
import { BarChart3, Check, ChevronLeft, Clock, Globe, Layers, ListChecks } from "lucide-react";
import { getPathBySlug, getUserPathProgress, getPublishedPaths } from "@/app/actions/learning-paths";
import type { LearningPathDetail } from "@/app/actions/learning-paths";
import { createClient } from "@/lib/supabase/server";
import { getTranslations } from "next-intl/server";
import PathExperience from "../_components/PathExperience";
import PathCell from "../_components/PathCell";
import { PathsBreadcrumb } from "../_components/PathsHero";
import { formatDuration } from "../_components/format-duration";
import { RESOURCE_TYPE_KEY, RESOURCE_TYPE_ORDER } from "../_components/resource-types";
import PageJsonLd from "@/components/seo/PageJsonLd";
import { breadcrumbSchema } from "@/lib/seo/schema";
import {
  buildPathMetadata,
  pathCourseJsonLd,
  pathStepsItemList,
  pathLocalizedTitle,
  pathLocalizedDescription,
  type LearningPathSeoInput,
} from "@/lib/seo/learning-path-seo";
import { getOrgIdentity } from "@/lib/system-settings/config";
import { deriveScope, scopeLabelKeys } from "@/lib/learning-paths/taxonomy";
import { getParentSubjectForPath } from "@/lib/learning-paths/subject-links";
import { getPathCovers } from "@/lib/learning-paths/path-covers";
import { splitPathTitle } from "@/lib/learning-paths/titles";
import { localizeDigits } from "@/lib/reader/page-input";
import { hasKhmer } from "@/lib/i18n/script";
import { Bilingual, LangText } from "@/components/ui/core/LangText";
import HelpBand from "@/components/ui/books/listing/HelpBand";
import { plusJakarta } from "@/app/fonts";
import "@/components/ui/books/listing/listing-motion.css";
import "../_components/paths.css";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string; locale: string }> };

/** Adapt a resolved path into the typed SEO input (localized + module-aware). */
function toPathSeoInput(path: LearningPathDetail): LearningPathSeoInput {
  return {
    slug: path.slug,
    title: path.title,
    titleKm: path.title_km,
    description: path.description,
    descriptionKm: path.description_km,
    audience: path.audience,
    coverUrl: path.cover_url,
    modules: path.modules.map((m) => ({
      title: m.title,
      titleKm: m.title_km,
      steps: m.steps.map((s) => ({ title: s.resource_title, url: s.url, estMinutes: s.est_minutes })),
    })),
  };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug: rawSlug, locale } = await params;
  const slug = decodeSlugParam(rawSlug);
  const path = await getPathBySlug(slug);
  // The edge gate (RESOURCE_GATES.paths) turns an unknown slug into a real 404
  // before this runs, but it FAILS OPEN by design — a Supabase hiccup at the
  // edge lets the request through. Returning {} here inherited the layout's
  // indexable robots value, so the fail-open window served an indexable
  // soft-404. `noindex, follow` is what /subjects/[slug] already returns for
  // the same situation.
  if (!path) return { robots: { index: false, follow: true } };
  return buildPathMetadata(toPathSeoInput(path), locale, await getOrgIdentity());
}

export default async function LearningPathDetailPage({ params }: PageProps) {
  const { slug: rawSlug, locale } = await params;
  const slug = decodeSlugParam(rawSlug);
  const [path, t] = await Promise.all([getPathBySlug(slug), getTranslations("paths")]);
  if (!path) notFound();

  const authClient = await createClient();
  const { data: { user } } = await authClient.auth.getUser();
  const isLoggedIn = !!user;

  const [progress, allPaths, parentSubject] = await Promise.all([
    getUserPathProgress(path.id),
    getPublishedPaths(),
    getParentSubjectForPath(path.subject),
  ]);

  const seoInput = toPathSeoInput(path);
  const title = pathLocalizedTitle(seoInput, locale);
  const description = pathLocalizedDescription(seoInput, locale);
  const duration = formatDuration(path.durationMinutes, t);
  const scope = deriveScope(path);
  const scopeLabel = scopeLabelKeys(scope).map((k) => t(k)).join(" · ");
  const categoryLabel = path.subject || scopeLabel || t("categoryLabel");

  // Recommendations: other published paths, same audience first, max 3.
  const recommendations = allPaths
    .filter((p) => p.id !== path.id)
    .sort((a, b) => Number(b.audience === path.audience) - Number(a.audience === path.audience) || a.position - b.position)
    .slice(0, 3);
  const covers = await getPathCovers(recommendations);

  const pathBreadcrumb = breadcrumbSchema([
    { name: t("breadcrumbHome"), path: "/" },
    { name: t("breadcrumbPaths"), path: "/paths" },
    ...(parentSubject ? [{ name: parentSubject.name, path: `/subjects/${parentSubject.slug}` }] : []),
    { name: title },
  ], { locale });
  const courseSchema = pathCourseJsonLd(seoInput, locale, await getOrgIdentity());

  const levelLabel = path.difficulty ? t(`difficulty.${path.difficulty}`) : null;
  const languageLabel = path.language ? t(`language.${path.language}`) : null;
  const usedTypes = new Set(path.modules.flatMap((m) => m.steps.map((s) => s.resource_type)));
  const formatLabel =
    RESOURCE_TYPE_ORDER.filter((type) => usedTypes.has(type))
      .map((type) => t(RESOURCE_TYPE_KEY[type]))
      .join(", ") || null;

  // The subject is a link when it resolves to a published hub.
  const subjectNode = parentSubject ? (
    <Link href={`/subjects/${parentSubject.slug}`} className="focus-field rounded-md underline-offset-4 underline hover:text-brand">
      <LangText text={parentSubject.name} locale={locale} />
    </Link>
  ) : (
    <LangText text={categoryLabel} locale={locale} />
  );

  const facts = [
    { Icon: Layers, text: t("modules", { count: path.moduleCount }) },
    { Icon: ListChecks, text: t("steps", { count: path.stepCount }) },
    { Icon: Clock, text: duration && t("durationTotal", { duration }) },
    { Icon: BarChart3, text: levelLabel },
    { Icon: Globe, text: languageLabel },
  ].filter((f) => f.text);

  // The H1 is the whole title, set as its name and the rest. The colon between
  // them is a line break on screen and still there for a screen reader.
  const { lead, sep, rest } = splitPathTitle(title);
  // The title in the other language, when there really is one.
  const otherTitle = locale === "km" ? path.title : path.title_km;
  const showOther = !!otherTitle && otherTitle !== title && hasKhmer(otherTitle) !== hasKhmer(title);

  const hero = (
    <header>
      {showOther && (
        <LangText as="p" text={otherTitle} locale={locale} className="eb-in text-[15px] leading-[1.8] text-white/80 lg:text-[18px]" />
      )}
      <h1
        id="path-title"
        className="eb-in mt-1.5 font-record text-[38px] font-bold leading-[1.08] text-white [--eb-d:80ms] lg:text-[56px] [&:lang(km)]:text-[30px] [&:lang(km)]:leading-[1.5] lg:[&:lang(km)]:text-[42px]"
      >
        <LangText text={lead} locale={locale} />
        {rest && (
          <>
            <span className="sr-only">{sep}</span>
            <LangText
              text={rest}
              locale={locale}
              className="mt-2.5 block text-[20px] font-semibold leading-[1.35] text-gold-200 lg:text-[25px] [&:lang(km)]:text-[18px] [&:lang(km)]:leading-[1.65] lg:[&:lang(km)]:text-[22px]"
            />
          </>
        )}
      </h1>
      {description && (
        <LangText
          as="p"
          text={description}
          locale={locale}
          className="eb-in mt-4 max-w-[640px] text-[16px] leading-[1.7] text-white/85 [--eb-d:160ms] lg:text-[17px] [&:lang(km)]:leading-[1.9]"
        />
      )}
      <ul role="list" className="eb-in mt-6 flex flex-wrap gap-x-6 gap-y-2.5 text-[15px] font-medium text-white [--eb-d:240ms]">
        {facts.map(({ Icon, text }) => (
          <li key={text} className="flex items-center gap-2">
            <Icon aria-hidden="true" className="size-4 text-gold-200" />
            {localizeDigits(text!, locale)}
          </li>
        ))}
      </ul>
    </header>
  );

  const h3 = "text-[17px] font-bold leading-normal text-brand";
  const overview = (path.outcomes.length > 0 || path.audience || path.prerequisites.length > 0) && (
    <div>
      {path.outcomes.length > 0 && (
        <section aria-labelledby="outcomes-heading" className="mb-7">
          <h2
            id="outcomes-heading"
            className="mb-4 scroll-mt-24 font-record text-[28px] font-bold leading-[1.2] text-brand lg:text-[32px] [&:lang(km)]:leading-[1.55]"
          >
            {t("outcomesHeading")}
          </h2>
          <ul className="border-b border-divider">
            {path.outcomes.map((o, i) => (
              <li key={i} className="reveal flex gap-3.5 border-t border-divider py-3.5 text-[16px] leading-[1.7] text-text-heading">
                <Check aria-hidden="true" strokeWidth={2.6} className="mt-1 size-[19px] shrink-0 text-success" />
                <LangText text={(locale === "km" && o.km) || o.en || o.km} locale={locale} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
        {path.audience && (
          <section aria-labelledby="audience-heading">
            <h3 id="audience-heading" className={h3}>
              {t("whoItsFor")}
            </h3>
            <p className="mt-2 text-[15.5px] leading-[1.7] text-text-body">
              <Bilingual value={path.audience} locale={locale} separator={<br />} />
            </p>
          </section>
        )}
        {path.prerequisites.length > 0 && (
          <section aria-labelledby="prereq-heading">
            <h3 id="prereq-heading" className={h3}>
              {t("prerequisitesHeading")}
            </h3>
            <ul className="mt-2 space-y-2 text-[15.5px] leading-[1.7] text-text-body">
              {path.prerequisites.map((p, i) => (
                <li key={i}>
                  <LangText text={(locale === "km" && p.km) || p.en || p.km} locale={locale} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );

  const detailRows = [
    { label: t("filterLevel"), value: levelLabel },
    { label: t("filterLanguage"), value: languageLabel },
    { label: t("filterSubject"), value: subjectNode },
    { label: t("formatLabel"), value: formatLabel },
  ].filter((r) => r.value);

  const details = (
    <dl className="space-y-3 text-small">
      {detailRows.map((r) => (
        <div key={r.label} className="flex items-baseline justify-between gap-4">
          <dt className="shrink-0 text-text-muted">{r.label}</dt>
          <dd className="min-w-0 text-right text-text-heading">{r.value}</dd>
        </div>
      ))}
    </dl>
  );

  const trail = (
    <>
      <Link
        href="/paths"
        className="focus-field -ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 text-label font-medium text-white/85 hover:text-white sm:hidden [--focus-color:var(--color-white)]"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
        {t("backToPaths")}
      </Link>
      <PathsBreadcrumb
        className="hidden sm:block"
        trail={[
          { name: t("breadcrumbHome"), href: "/" },
          { name: t("breadcrumbPaths"), href: "/paths" },
          ...(parentSubject ? [{ name: <LangText text={parentSubject.name} locale={locale} />, href: `/subjects/${parentSubject.slug}` }] : []),
          { name: <LangText text={lead} locale={locale} /> },
        ]}
      />
    </>
  );

  return (
    <div className={`paths-page ${plusJakarta.variable} min-h-screen bg-bg-body font-ui`}>
      <PageJsonLd nodes={[pathBreadcrumb, courseSchema, pathStepsItemList(seoInput, locale)]} />

      <PathExperience
        path={path}
        initialCompletedStepIds={progress.completedStepIds}
        initialEnrolled={progress.enrolled}
        isLoggedIn={isLoggedIn}
        trail={trail}
        hero={hero}
        overview={overview}
        details={details}
      />

      {/* ── More paths ── */}
      {recommendations.length > 0 && (
        <section aria-labelledby="rec-heading" className="page-container pb-14 lg:pb-[76px]">
          <div className="mb-[18px] flex items-baseline justify-between gap-4">
            <h2 id="rec-heading" className="font-record text-[26px] font-bold leading-[1.2] text-brand lg:text-[32px] [&:lang(km)]:leading-[1.55]">
              {t("morePathsLikeThis")}
            </h2>
            <Link href="/paths" className="focus-field shrink-0 rounded-md text-label text-brand hover:underline">
              {t("seeAllPaths")}
            </Link>
          </div>
          <ul
            role="list"
            className="divide-y divide-divider border-divider max-lg:-mx-[var(--page-gutter)] max-lg:border-y lg:grid lg:grid-cols-3 lg:divide-x lg:divide-y-0 lg:overflow-clip lg:rounded-[14px] lg:border lg:bg-bg-surface"
          >
            {recommendations.map((p) => {
              const s = deriveScope(p);
              return (
                <li key={p.id} className="reveal min-w-0">
                  <PathCell
                    path={p}
                    covers={covers[p.id] ?? []}
                    eyebrow={scopeLabelKeys(s).map((k) => t(k)).join(" · ") || null}
                    fan={s.grade === "g1_3"}
                    locale={locale}
                    t={t}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <HelpBand km={locale === "km"} labels={{ title: t("helpTitle"), text: t("helpBody"), ask: t("helpAskLibrarian") }} />
    </div>
  );
}
