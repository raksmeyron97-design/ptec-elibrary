// lib/committee/presentation.ts
//
// The PURE decisions behind /about/committee's three sections, kept out of the
// components so they can be tested offline:
//
//   orgChartTiers()      how the organisation chart breaks groups into rows
//   groupCardIcons()     which glyph each group card wears
//   resolveHeadMessage() whether the Head's message may render, and as whom
//
// All of them take the neutral roster shape (lib/about/roster.ts) that the
// committee adapter already produces, so the chart, the cards and the roster
// on /about/team can never disagree about who is in a group or in what order.
//
// Nothing here reads the TEXT of a role or a group name. Which group leads is
// `layout === "leadership"`, stored per section by the admin; a rule that
// recognised "Head" or "Chair" would recognise nothing on /km.

import type { AboutLocale } from "@/lib/about/format";
import type { RosterGroup, RosterPerson } from "@/lib/about/roster";

/* ────────────────────────────────────────────────────────────────────────────
   Organisation chart
   ──────────────────────────────────────────────────────────────────────────── */

export type OrgTier = {
  /** Unique per tier: the group key, plus the person id for a leadership row. */
  key: string;
  /** The group this row belongs to — a leadership group yields several rows. */
  groupKey: string;
  heading_km: string | null;
  heading_en: string | null;
  layout: RosterGroup["layout"];
  people: RosterPerson[];
};

/**
 * The chart's rows, top to bottom.
 *
 * The official poster gives each office-holder of the leadership group a row
 * of their own (the Head, then the Deputy Head beneath), and every other group
 * one row. So: a `leadership` group becomes one tier PER PERSON, in the
 * group's own order; a `grid` group becomes one tier. Tier order is group
 * order. Empty groups produce nothing.
 */
export function orgChartTiers(groups: RosterGroup[]): OrgTier[] {
  const tiers: OrgTier[] = [];
  for (const group of groups) {
    if (group.people.length === 0) continue;
    const base = {
      groupKey: group.key,
      heading_km: group.heading_km,
      heading_en: group.heading_en,
      layout: group.layout,
    };
    if (group.layout === "leadership") {
      for (const person of group.people) {
        tiers.push({ ...base, key: `${group.key}:${person.id}`, people: [person] });
      }
    } else {
      tiers.push({ ...base, key: group.key, people: group.people });
    }
  }
  return tiers;
}

/* ────────────────────────────────────────────────────────────────────────────
   Group cards
   ──────────────────────────────────────────────────────────────────────────── */

export type GroupIcon = "landmark" | "graduation" | "book" | "users";

/** The glyphs given to the `grid` groups, in order; past these, `users`. */
const GRID_ICONS: readonly GroupIcon[] = ["graduation", "book"];

/**
 * One glyph per group, chosen by LAYOUT and POSITION — never by heading text.
 * Leadership groups wear the landmark; the grid groups take the graduation cap
 * then the book (the poster's order is lecturers, then librarians), and any
 * further group — or the unsectioned remainder — the neutral people glyph.
 */
export function groupCardIcons(groups: RosterGroup[]): GroupIcon[] {
  let gridIndex = 0;
  return groups.map((group) => {
    if (group.layout === "leadership") return "landmark";
    if (group.key === "unsectioned") return "users";
    return GRID_ICONS[gridIndex++] ?? "users";
  });
}

/**
 * Where a group card's "View members" button goes.
 *
 * The roster on /about/team, not a particular panel on it: committee groups
 * (`committee_sections`) and team sections (`team_sections`) are separate
 * tables with nothing joining them, so a committee group has no team section
 * to point at, and matching them by name would break the first time either
 * is renamed.
 */
export const TEAM_ROSTER_HREF = "/about/team#members";

/* ────────────────────────────────────────────────────────────────────────────
   The Head's message
   ──────────────────────────────────────────────────────────────────────────── */

export type HeadMessageContent = {
  en: readonly string[] | null;
  km: readonly string[] | null;
  signerTeamMemberSlug: string | null;
};

export type ResolvedHeadMessage = {
  paragraphs: string[];
  /** The language the paragraphs are actually in — the other locale's text
   *  is used when the reader's is missing, and must be tagged as such. */
  lang: AboutLocale;
  signer: RosterPerson;
};

const paragraphsOf = (value: readonly string[] | null) =>
  (value ?? []).map((p) => p.trim()).filter(Boolean);

/**
 * The message, or null when it must not render.
 *
 * A letter is attributed to a real person, so it renders only when BOTH halves
 * are real: text the library supplied (in the reader's language, else the
 * other one, tagged with its own `lang`) AND a signer who resolves to a
 * PUBLISHED seat on this committee, by profile slug. The signer's name, role
 * and portrait are read from that seat — never typed into the page — so a
 * signer who leaves the committee takes the signature with them rather than
 * leaving a letter signed by someone who no longer holds the office.
 */
export function resolveHeadMessage(
  content: HeadMessageContent,
  groups: RosterGroup[],
  locale: AboutLocale,
): ResolvedHeadMessage | null {
  const slug = content.signerTeamMemberSlug?.trim();
  if (!slug) return null;

  const signer = groups.flatMap((g) => g.people).find((p) => p.slug === slug);
  if (!signer) return null;

  const other: AboutLocale = locale === "km" ? "en" : "km";
  const own = paragraphsOf(content[locale]);
  if (own.length > 0) return { paragraphs: own, lang: locale, signer };
  const fallback = paragraphsOf(content[other]);
  if (fallback.length > 0) return { paragraphs: fallback, lang: other, signer };
  return null;
}
