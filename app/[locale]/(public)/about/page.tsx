import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { localeAlternates } from "@/lib/seo/alternates";
import { buildOpenGraph, buildTwitter } from "@/lib/seo/open-graph";
import { getOrgIdentity, getSiteConfig } from "@/lib/system-settings/config";
import { libraryNameFor } from "@/lib/seo/brand";
import PageJsonLd from "@/components/seo/PageJsonLd";
import { getCollectionStats } from "@/lib/collection-stats";
import { toAboutLocale } from "@/lib/about/format";
import {
  LandingExplore,
  LandingFigures,
  LandingHero,
  LandingNews,
  LandingPress,
  LandingPurpose,
  LandingServices,
  LandingValues,
  LandingVisit,
} from "@/components/about/landing";

// The hero carries a live open/closed line. The client refreshes it every
// minute; this keeps the server-rendered first paint (and the line a reader
// without JavaScript sees) within five minutes of true, as on /about/timings.
export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const [{ locale }, org] = await Promise.all([params, getOrgIdentity()]);
  const t = await getTranslations({ locale, namespace: "about" });
  const alternates = localeAlternates("/about", locale);
  // Per-locale title and description (docs/seo/AUDIT-VERIFICATION.md N2): the
  // English URL carried a hard-coded Khmer title with the brand twice
  // ("អំពីបណ្ណាល័យ — PTEC e-Library · PTEC Library"), and /km an English
  // description. Both now come from approved copy: the "About the library"
  // eyebrow, and the heading and tagline this page already shows.
  const title = t("eyebrow");
  const description =
    locale === "km"
      ? "បណ្ណាល័យវិទ្យាស្ថានគរុកោសល្យរាជធានីភ្នំពេញ — ប្រភពចំណេះដឹង និងការស្រាវជ្រាវ សម្រាប់ឧត្តមភាពគរុកោសល្យសតវត្សទី២១។"
      : "The Library of Phnom Penh Teacher Education College — knowledge, research, and innovation for 21st-century teacher education.";
  const socialTitle = `${title} — ${libraryNameFor(org, locale)}`;
  const socialDescription = description;
  const openGraph = buildOpenGraph({
    locale,
    org,
    title: socialTitle,
    description: socialDescription,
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
      description: socialDescription,
      images: openGraph.images,
    }),
  };
}

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = toAboutLocale(rawLocale);
  const [cfg, stats] = await Promise.all([getSiteConfig(), getCollectionStats()]);

  return (
    <div className="about-page bg-bg-body">
      {/* The page's one JSON-LD document: the site graph (SEO Phase 4). */}
      <PageJsonLd />
      <LandingHero locale={locale} cfg={cfg} />
      <LandingFigures locale={locale} stats={stats} />
      <LandingPurpose locale={locale} />
      <LandingValues locale={locale} />
      <LandingServices locale={locale} />
      <LandingPress locale={locale} />
      <LandingNews locale={locale} facebookUrl={cfg.links.facebook?.trim() || null} />
      <LandingExplore />
      <LandingVisit locale={locale} cfg={cfg} />
    </div>
  );
}
