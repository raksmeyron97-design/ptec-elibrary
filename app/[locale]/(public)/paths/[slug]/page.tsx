import type { Metadata } from "next";
import type { ReactNode } from "react";
import { decodeSlugParam } from "@/lib/slug";
import { Link } from "@/i18n/navigation";
import { notFound } from "next/navigation";
import { ArrowLeft, Check } from "lucide-react";
import { getPathBySlug, getUserPathProgress, getPublishedPaths } from "@/app/actions/learning-paths";
import type { LearningPathDetail } from "@/app/actions/learning-paths";
import { createClient } from "@/lib/supabase/server";
import { getTranslations } from "next-intl/server";
import PathExperience from "../_components/PathExperience";
import PathCard from "../_components/PathCard";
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
import { Bilingual, LangText } from "@/components/ui/core/LangText";
import BreadcrumbNav from "@/components/ui/core/BreadcrumbNav";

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

function formatMinutes(total: number | null, t: Awaited<ReturnType<typeof getTranslations>>): string | null {
  if (!total || total <= 0) return null;
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h > 0 && m > 0) return t("durationHm", { h, m });
  if (h > 0) return t("durationH", { h });
  return t("durationM", { m });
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
  const duration = formatMinutes(path.durationMinutes, t);
  const scope = deriveScope(path);
  const scopeLabel = scopeLabelKeys(scope).map((k) => t(k)).join(" · ");
  const categoryLabel = path.subject || scopeLabel || t("categoryLabel");
  const distinctResources = new Set(path.stepResources?.map((r) => r.key)).size || path.stepCount;

  // Recommendations: other published paths, same audience first, max 3.
  const recommendations = allPaths
    .filter((p) => p.id !== path.id)
    .sort((a, b) => Number(b.audience === path.audience) - Number(a.audience === path.audience) || a.position - b.position)
    .slice(0, 3);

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
    <Link href={`/subjects/${parentSubject.slug}`} className="focus-field rounded-md underline-offset-4 hover:underline">
      <LangText text={parentSubject.name} locale={locale} />
    </Link>
  ) : (
    <LangText text={categoryLabel} locale={locale} />
  );

  const metaParts = (
    [
      ["subject", subjectNode],
      ["level", levelLabel],
      ["language", languageLabel],
    ] as [string, ReactNode][]
  ).filter(([, node]) => node);

  const keyFacts = [
    { value: String(path.moduleCount), label: t("factModules", { count: path.moduleCount }) },
    { value: String(path.stepCount), label: t("factSteps", { count: path.stepCount }) },
    { value: String(distinctResources), label: t("factResources", { count: distinctResources }) },
    ...(duration ? [{ value: duration, label: t("factTime") }] : []),
  ];

  const intro = (
    <>
      <header>
        <p className="text-small font-medium text-brand">
          {metaParts.map(([key, node], i) => (
            <span key={key}>
              {i > 0 && " · "}
              {node}
            </span>
          ))}
        </p>

        <h1 className="mt-3 text-h1 font-semibold text-text-heading">
          <LangText text={title} locale={locale} />
        </h1>

        {description && (
          <LangText as="p" text={description} locale={locale} className="mt-4 text-body-lg text-text-body" />
        )}

        {/* Key facts: plain figures between hairlines, no icons. */}
        <dl
          className={`mt-8 grid grid-cols-2 border-y border-divider ${keyFacts.length === 4 ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}
        >
          {keyFacts.map((f) => (
            <div
              key={f.label}
              className="flex flex-col-reverse py-4 even:border-l even:border-divider even:pl-5 [&:nth-child(n+3)]:border-t [&:nth-child(n+3)]:border-divider sm:border-l sm:border-divider sm:px-6 sm:first:border-l-0 sm:first:pl-0 sm:[&:nth-child(n+3)]:border-t-0"
            >
              <dt className="text-small text-text-muted">{f.label}</dt>
              <dd className="text-h2 font-semibold tabular-nums text-text-heading">{f.value}</dd>
            </div>
          ))}
        </dl>
      </header>

      {path.outcomes.length > 0 && (
        <section aria-labelledby="outcomes-heading" className="mt-12">
          <h2 id="outcomes-heading" className="text-h2 font-semibold text-text-heading">
            {t("outcomesHeading")}
          </h2>
          <ul className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {path.outcomes.map((o, i) => {
              const text = (locale === "km" && o.km) || o.en || o.km;
              return (
                <li key={i} className="flex items-start gap-3 text-body-md text-text-body">
                  <Check className="mt-1 size-4 shrink-0 text-brand" aria-hidden="true" />
                  <LangText text={text} locale={locale} />
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {(path.audience || path.prerequisites.length > 0) && (
        <div className="mt-12 grid gap-8 border-t border-divider pt-10 sm:grid-cols-2">
          {path.audience && (
            <section aria-labelledby="audience-heading">
              <h3 id="audience-heading" className="text-h3 font-semibold text-text-heading">
                {t("whoItsFor")}
              </h3>
              <p className="mt-3 text-body-md text-text-body">
                <Bilingual value={path.audience} locale={locale} separator={<br />} />
              </p>
            </section>
          )}
          {path.prerequisites.length > 0 && (
            <section aria-labelledby="prereq-heading">
              <h3 id="prereq-heading" className="text-h3 font-semibold text-text-heading">
                {t("prerequisitesHeading")}
              </h3>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-body-md text-text-body marker:text-text-muted">
                {path.prerequisites.map((p, i) => {
                  const text = (locale === "km" && p.km) || p.en || p.km;
                  return (
                    <li key={i}>
                      <LangText text={text} locale={locale} />
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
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

  return (
    <div className="paths-page min-h-screen bg-bg-body">
      <PageJsonLd nodes={[pathBreadcrumb, courseSchema, pathStepsItemList(seoInput, locale)]} />
      <div className="mx-auto w-full max-w-[1240px] px-5 pb-24 pt-6 lg:pb-20 lg:pt-12">
        <BreadcrumbNav className="mb-6 text-small text-text-muted lg:mb-8">
          <Link
            href="/paths"
            className="focus-field -ml-1 inline-flex min-h-11 items-center gap-2 rounded-md px-1 hover:text-brand sm:hidden"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t("backToPaths")}
          </Link>
          <ol className="hidden flex-wrap items-center gap-2 sm:flex">
            <li><Link href="/" className="focus-field rounded-md hover:text-brand">{t("breadcrumbHome")}</Link></li>
            <li aria-hidden="true">/</li>
            <li><Link href="/paths" className="focus-field rounded-md hover:text-brand">{t("breadcrumbPaths")}</Link></li>
            {parentSubject && (
              <>
                <li aria-hidden="true">/</li>
                <li><Link href={`/subjects/${parentSubject.slug}`} className="focus-field rounded-md hover:text-brand">{parentSubject.name}</Link></li>
              </>
            )}
            <li aria-hidden="true">/</li>
            <li className="min-w-0 max-w-full truncate text-text-heading" aria-current="page"><LangText text={title} locale={locale} /></li>
          </ol>
        </BreadcrumbNav>

        <PathExperience
          path={path}
          initialCompletedStepIds={progress.completedStepIds}
          initialEnrolled={progress.enrolled}
          isLoggedIn={isLoggedIn}
          intro={intro}
          details={details}
        />

        {/* ── More paths ── */}
        {recommendations.length > 0 && (
          <section aria-labelledby="rec-heading" className="mt-16 border-t border-divider pt-12">
            <div className="mb-6 flex items-baseline justify-between gap-4">
              <h2 id="rec-heading" className="text-h2 font-semibold text-text-heading">
                {t("morePathsLikeThis")}
              </h2>
              <Link href="/paths" className="focus-field shrink-0 rounded-md text-small font-medium text-brand hover:underline">
                {t("seeAllPaths")} <span aria-hidden="true">→</span>
              </Link>
            </div>
            <ul role="list" className="grid list-none gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {recommendations.map((p, i) => (
                <li key={p.id} className={i === 0 ? "flex" : "hidden sm:flex"}>
                  <PathCard path={p} progress={null} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
