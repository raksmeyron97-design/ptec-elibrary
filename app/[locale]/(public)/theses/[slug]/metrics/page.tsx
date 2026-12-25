import type { Metadata } from "next";
import { permanentRedirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Award } from "lucide-react";
import { getThesisPrograms } from "@/app/actions/theses";
import PublicMetricsPage from "@/components/metrics/public/PublicMetricsPage";
import { metricsMetadata } from "@/components/metrics/public/metadata";
import { cohortLabel, localizeDigits } from "@/components/ui/theses/record/display";
import { metricsNotFound, metricsPath } from "@/lib/metrics/public-address";
import { publicMetricsEnabled } from "@/lib/metrics/public-flag";
import { getPublicThesisMetrics } from "@/lib/metrics/public-read";
import { authorRoleContributors, contributorNames } from "@/lib/resources/contributor-view";
import { isCohortLabel } from "@/lib/seo/citation";
import { decodeSlugParam } from "@/lib/slug";
import { TOP_N_PROTECTED } from "@/lib/theses/access";
import { anonymousThesisDecision, readThesisById, readThesisBySlug, readThesisContributors } from "@/lib/theses/record.server";
import { getThesisTypeKey } from "@/lib/theses/report-fields";

// Read on every request: see books/[slug]/metrics.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string; locale: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The thesis page's own read: a published row, once per request. */
const findThesis = async (slug: string) => (publicMetricsEnabled() ? readThesisBySlug(slug) : null);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, locale } = await params;
  const row = await findThesis(decodeSlugParam(slug));
  return metricsMetadata("thesis", row && { slug: row.slug, title: row.title, coverUrl: row.cover_url }, locale);
}

export default async function ThesisMetricsPage({ params }: Props) {
  const { slug: rawSlug, locale } = await params;
  setRequestLocale(locale);
  const slug = decodeSlugParam(rawSlug);
  const row = await findThesis(slug);
  if (!row) {
    // Old addresses carry the id, as on the thesis page.
    const byId = publicMetricsEnabled() && UUID_RE.test(slug) ? await readThesisById(slug) : null;
    if (byId?.slug) permanentRedirect(`${locale === "km" ? "/km" : ""}${metricsPath("thesis", byId.slug)}`);
    return metricsNotFound("thesis", slug, locale);
  }

  const byline = typeof row.author_names === "string" ? row.author_names.trim() : "";
  const [metrics, credits, decision, { data: programs }, t, tBook, tNav] = await Promise.all([
    getPublicThesisMetrics(row.id, row.created_at, locale),
    readThesisContributors(row.id, byline || null),
    anonymousThesisDecision(row),
    getThesisPrograms(),
    getTranslations("thesisDetail"),
    getTranslations("bookDetail"),
    getTranslations("nav"),
  ]);
  // Authors only, without a cohort that rode in on the byline.
  const names = contributorNames(authorRoleContributors(credits.contributors).filter((v) => !isCohortLabel(v.name)));
  const author = names.join(", ") || byline || null;
  const program = programs?.find((p) => p.code === row.program);
  const facts = [
    cohortLabel(row.cohort, locale, (number) => t("cohortNumber", { number })),
    program && ((locale === "km" && program.name_km) || program.name_en),
    row.academic_year,
  ].filter(Boolean).join(" · ");
  const titleKm = typeof row.title_km === "string" ? row.title_km.trim() : "";

  // No "Read online": every thesis asks for an account first, so the way to
  // read it stays on its own page.
  return (
    <PublicMetricsPage
      kind="thesis"
      locale={locale}
      record={{ slug: row.slug, title: row.title, author, coverUrl: row.cover_url }}
      metrics={metrics}
      trail={[{ label: tNav("theses"), href: "/theses" }]}
      eyebrow={t(`type.${getThesisTypeKey(row)}`)}
    >
      {titleKm && titleKm !== row.title && <p className="bkm-other" lang="km">{titleKm}</p>}
      {author && <p>{tBook("byAuthor", { author })}</p>}
      {facts && <p className="bkm-facts">{facts}</p>}
      {decision.rank != null && decision.rank <= TOP_N_PROTECTED && (
        <p className="bkm-rank">
          <Award aria-hidden="true" />
          <span>
            {t("rankLine", { count: localizeDigits(String(TOP_N_PROTECTED), locale), rank: localizeDigits(String(decision.rank), locale) })}
          </span>
        </p>
      )}
    </PublicMetricsPage>
  );
}
