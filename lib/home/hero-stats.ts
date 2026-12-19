// lib/home/hero-stats.ts
//
// Which figures the homepage hero's stats panel shows — pure, so the rules
// are tested without rendering.
//
// Every figure is real and comes from one place: getCollectionStats() for the
// collection, FOUNDING_YEAR (lib/about/content.ts) for the year, and the
// profiles count for members. Nothing is estimated or rounded UP.
//
// A count is dropped below its floor rather than shown: a proud "6" under
// "Books on our campus shelves" undersells the room, and one fewer figure is
// better than a misleading one. The floor is checked against the SAME field
// that is rendered, so there is no second number that can drift from it.
//
//   physical  PHYSICAL_CATALOG_MIN_DISPLAY (25) — the physical catalogue was
//             barely catalogued when this was written (six records on
//             2026-09-17). A display band-aid over a data gap tracked in
//             docs/DEFERRED.md; the figure returns by itself as the catalogue
//             fills. Deliberately NOT a rule in getCollectionStats(), because
//             /catalogs must always state its real size.
//   members   MEMBER_MIN_DISPLAY (100), shown floored to the hundred with a
//             "+" — "2,600+" is a true statement about 2,687 accounts; the
//             exact figure moves daily and is not what the panel is for.

export const PHYSICAL_CATALOG_MIN_DISPLAY = 25;
export const MEMBER_MIN_DISPLAY = 100;

/** How far back the founding year counts up from (a year never counts from 0). */
const YEAR_COUNT_SPAN = 25;

export type HeroStatKey = "digital" | "physical" | "since" | "members";

export type HeroStat = {
  key: HeroStatKey;
  /** The figure as rendered (members already floored). */
  value: number;
  /** Where the count-up starts. */
  from: number;
  /** A year: never grouped ("2017", not "2,017"). */
  plain: boolean;
  /** Appended after the figure: "+" for a floored count. */
  suffix: string;
};

export function heroStats({
  collection,
  members,
  foundingYear,
}: {
  /** null when the stats view could not be read. */
  collection: { totalDigitalResources: number; physicalCatalogs: number } | null;
  /** null when the count could not be read. */
  members: number | null;
  foundingYear: number;
}): HeroStat[] {
  const stats: HeroStat[] = [];
  const count = (key: HeroStatKey, value: number, suffix = ""): HeroStat => ({
    key,
    value,
    from: 0,
    plain: false,
    suffix,
  });

  if (collection && collection.totalDigitalResources > 0) {
    stats.push(count("digital", collection.totalDigitalResources));
  }
  if (collection && collection.physicalCatalogs >= PHYSICAL_CATALOG_MIN_DISPLAY) {
    stats.push(count("physical", collection.physicalCatalogs));
  }
  stats.push({
    key: "since",
    value: foundingYear,
    from: foundingYear - YEAR_COUNT_SPAN,
    plain: true,
    suffix: "",
  });
  if (members !== null && members >= MEMBER_MIN_DISPLAY) {
    stats.push(count("members", Math.floor(members / 100) * 100, "+"));
  }
  return stats;
}

/** Column tracks per SURVIVING figure from lg, so a dropped figure never
 *  leaves an empty column. Phones always use two. */
export const HERO_STAT_COLUMNS: Record<number, string> = {
  1: "lg:grid-cols-1",
  2: "lg:grid-cols-2",
  3: "lg:grid-cols-3",
  4: "lg:grid-cols-4",
};
