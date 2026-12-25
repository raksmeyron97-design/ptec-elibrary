import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import PublicMetricsPage from "@/components/metrics/public/PublicMetricsPage";
import { metricsMetadata } from "@/components/metrics/public/metadata";
import { safeExternalUrl } from "@/lib/authors/links";
import { langFor } from "@/lib/i18n/script";
import { getJournalBySlug } from "@/lib/journals/data";
import { journalIssns } from "@/lib/journals/issn";
import { journalTitle, officialTitleKm } from "@/lib/journals/types";
import { JOURNALS_PATH } from "@/lib/journals/urls";
import { frequencyCode } from "@/lib/journals/vocab";
import { metricsNotFound } from "@/lib/metrics/public-address";
import { publicMetricsEnabled } from "@/lib/metrics/public-flag";
import { getPublicJournalMetrics } from "@/lib/metrics/public-journal";
import { decodeSlugParam } from "@/lib/slug";

// Read on every request: see books/[slug]/metrics.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string; locale: string }> };

/** The journal page's own read: a published journal, once per request. */
const findJournal = async (slug: string) => (publicMetricsEnabled() ? getJournalBySlug(slug) : null);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, locale } = await params;
  const journal = await findJournal(decodeSlugParam(slug));
  return metricsMetadata(
    "journal",
    journal && { slug: journal.slug, title: journalTitle(journal, locale), coverUrl: journal.cover_url },
    locale,
  );
}

export default async function JournalMetricsPage({ params }: Props) {
  const { slug: rawSlug, locale } = await params;
  setRequestLocale(locale);
  const slug = decodeSlugParam(rawSlug);
  const journal = await findJournal(slug);
  if (!journal) return metricsNotFound("journal", slug, locale);

  const [{ metrics, count, articles }, t] = await Promise.all([
    getPublicJournalMetrics(journal.id, locale),
    getTranslations("journals"),
  ]);
  const title = journalTitle(journal, locale);
  const officialKm = officialTitleKm(journal);
  const otherTitle = officialKm ? (locale === "km" ? journal.title : officialKm) : null;
  const publisher = (locale === "km" && journal.publisher_name_km) || journal.publisher_name;
  const website = safeExternalUrl(journal.website_url);
  const often = frequencyCode(journal.frequency);
  const facts = [
    often ? t(`frequencyValue.${often}`) : journal.frequency,
    ...journalIssns(journal).map((r) => `${t(r.key)} ${r.value}`),
  ].filter(Boolean).join(" · ");

  return (
    <PublicMetricsPage
      kind="journal"
      locale={locale}
      record={{ slug: journal.slug, title, author: publisher, coverUrl: journal.cover_url }}
      metrics={metrics}
      journal={{ count, articles }}
      trail={[{ label: t("breadcrumbJournals"), href: JOURNALS_PATH }]}
      eyebrow={t("eyebrow")}
      action={website ? { href: website, label: t("visitWebsite"), external: t("opensNewTab") } : null}
    >
      {otherTitle && <p className="bkm-other" lang={langFor(otherTitle, locale) ?? undefined}>{otherTitle}</p>}
      {publisher && <p lang={langFor(publisher, locale) ?? undefined}>{publisher}</p>}
      {facts && <p className="bkm-facts">{facts}</p>}
    </PublicMetricsPage>
  );
}
