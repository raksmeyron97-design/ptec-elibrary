import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getIndexableSubjects } from "@/lib/subjects/index";
import { subjectLabel } from "@/lib/subjects/display";
import { AboutArrowLink } from "@/components/about/actions";
import { formatCount } from "@/lib/collection-stats";
import { ExploreColumn, GoldCount, ROW, ROW_LINK, RowArrow, RowLabel } from "./explore-kit";

/**
 * Text links from the homepage to the subject hubs and the learning paths
 * (SEO audit 2026-10, WI-4 / P2-5) — the "By subject" and "Learning paths"
 * columns of the Explore section, which the page slots into
 * <ExploreSection>.
 *
 * The old "Browse by subject" grid linked `/books?dept=…` — a filtered
 * listing, which is noindex — so the homepage linked NO subject hub at all,
 * and every hub sat at least two clicks deep. These columns link the
 * indexable hubs directly, largest first, and every published learning path.
 *
 * The list is the sitemap's own predicate (`getIndexableSubjects`), never a
 * hand-made one, so a hub that is too thin to index is never linked as if it
 * were a destination, and a hub that graduates appears without an edit. Labels
 * follow the hub-title rule (`subjectLabel`): the approved English name on an
 * English page, otherwise the Khmer name — nothing is translated here.
 *
 * A failed subject read renders the paths alone (or nothing): the homepage
 * must not fail because one band could not be filled.
 */

const MAX_HUBS = 12;

type PathLink = { slug: string; title: string; title_km?: string | null };

export default async function SubjectHubLinks({ locale, paths }: { locale: string; paths: readonly PathLink[] }) {
  const tPage = await getTranslations("homePage");
  let hubs: Awaited<ReturnType<typeof getIndexableSubjects>> = [];
  try {
    hubs = [...(await getIndexableSubjects())]
      .sort((a, b) => b.counts.total - a.counts.total || a.slug.localeCompare(b.slug))
      .slice(0, MAX_HUBS);
  } catch {
    hubs = [];
  }
  if (hubs.length === 0 && paths.length === 0) return null;
  const pathTitle = (path: PathLink) => (locale === "km" && path.title_km?.trim() ? path.title_km : path.title);

  return (
    <>
      {hubs.length > 0 && (
        <ExploreColumn
          headingId="subject-hubs-title"
          title={tPage("exploreBySubject")}
          action={<AboutArrowLink href="/subjects">{tPage("exploreAllSubjects")}</AboutArrowLink>}
        >
          <ul aria-labelledby="subject-hubs-title">
            {hubs.map((hub) => (
              <li key={hub.slug} className={ROW}>
                <Link href={`/subjects/${hub.slug}`} className={ROW_LINK}>
                  <RowLabel label={subjectLabel(hub, locale)} />
                </Link>
                <GoldCount>{formatCount(hub.counts.total, locale)}</GoldCount>
              </li>
            ))}
          </ul>
        </ExploreColumn>
      )}

      {paths.length > 0 && (
        <ExploreColumn
          headingId="paths-links-title"
          title={tPage("explorePaths")}
          action={<AboutArrowLink href="/paths">{tPage("exploreAllPaths", { count: paths.length })}</AboutArrowLink>}
        >
          <ul aria-labelledby="paths-links-title">
            {paths.map((path) => (
              <li key={path.slug} className={ROW}>
                <Link href={`/paths/${path.slug}`} className={ROW_LINK}>
                  <RowLabel label={pathTitle(path)} />
                </Link>
                <RowArrow />
              </li>
            ))}
          </ul>
        </ExploreColumn>
      )}
    </>
  );
}
