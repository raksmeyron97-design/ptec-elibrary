import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { metricsPath } from "@/lib/metrics/public-address";
import type { MetricsKind } from "@/lib/metrics/types";
import { dropHreflangWhenNoindex, localeAlternates } from "@/lib/seo/alternates";
import { buildOpenGraph, buildTwitter } from "@/lib/seo/open-graph";
import { getOrgIdentity } from "@/lib/system-settings/config";

/** Figures about a record, not a record: links are followed, the page is not
 *  indexed, and a noindex page carries no hreflang (lib/seo/alternates.ts). */
export async function metricsMetadata(
  kind: MetricsKind,
  record: { slug: string; title: string; coverUrl: string | null } | null,
  locale: string,
): Promise<Metadata> {
  if (!record) return { robots: { index: false } };
  const [t, org] = await Promise.all([getTranslations({ locale, namespace: "publicMetrics" }), getOrgIdentity()]);
  const title = t("metaTitle", { title: record.title });
  const description = t("metaDescription", { kind, title: record.title });
  const alternates = localeAlternates(metricsPath(kind, record.slug), locale);
  const openGraph = buildOpenGraph({ locale, org, title, description, type: "website", url: alternates.canonical, image: record.coverUrl, imageAlt: record.title });
  return dropHreflangWhenNoindex({
    title,
    description,
    alternates,
    robots: { index: false, follow: true },
    openGraph,
    twitter: buildTwitter({ card: "summary", title, description, images: openGraph.images }),
  });
}
