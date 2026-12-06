// lib/about/roster.ts
//
// The NEUTRAL shape the About section's people roster draws
// (components/about/PeopleRoster.tsx), shared by /about/team and
// /about/committee.
//
// Neither page hands the roster its own row type. Each has an adapter that
// says what its rows MEAN in this shape — lib/team/roster.ts (a staff
// position is the headline) and lib/committee/roster.ts (a committee role is
// the headline, the staff position only its fallback) — so the component
// cannot drift into knowing which page it is on, and a rule like "show the
// committee role" lives with the committee rather than inside a shared card.
//
// Pure and client-safe: the unit tests exercise these functions directly.

import { localized, type AboutLocale } from "@/lib/about/format";

/** The two compositions the roster knows how to draw. */
export type RosterLayout = "leadership" | "grid";

export type RosterPerson = {
  id: string;
  /** Profile slug; null means no profile link is offered. */
  slug: string | null;
  name_km: string;
  name_en: string;
  /** The one line that says why this person is here — a committee role OR a
   *  staff position, decided by the adapter. */
  headline_km: string | null;
  headline_en: string | null;
  /** Which claim the headline is, so a screen reader is told "Committee role"
   *  or "Position" — the two are different facts about a person. */
  headline_kind: "role" | "position";
  /** The quiet detail line — education / qualification. */
  detail: string | null;
  /** A longer note shown on leadership cards only (a committee seat's
   *  responsibility). Null where the page has none. */
  note_km: string | null;
  note_en: string | null;
  photo_url: string | null;
  /** Resolved alt text for `photo_url` — the adapter applies its page's own
   *  fallback rule, so the roster never generates one. */
  photo_alt: string | null;
};

export type RosterGroup = {
  /** Stable identity: the section id, or "unsectioned". Also the anchor —
   *  the panel carries `id="group-<key>"` (see rosterGroupAnchor). */
  key: string;
  /** Null for people in no section — the roster prints its own "Other
   *  members" label rather than an empty heading. */
  heading_km: string | null;
  heading_en: string | null;
  description_km: string | null;
  description_en: string | null;
  layout: RosterLayout;
  people: RosterPerson[];
};

/** The key every adapter uses for people in no section. */
export const UNSECTIONED_KEY = "unsectioned";

/** The DOM id of a group's panel, so another page can link straight to it
 *  (`/about/team#group-<key>`). One definition, so a link and its target
 *  cannot disagree. */
export function rosterGroupAnchor(key: string): string {
  return `group-${key}`;
}

type LangText = { text: string; lang: AboutLocale };

export function rosterGroupHeading(group: RosterGroup, locale: AboutLocale): LangText | null {
  return localized({ km: group.heading_km ?? "", en: group.heading_en ?? "" }, locale);
}

export function rosterGroupDescription(group: RosterGroup, locale: AboutLocale): LangText | null {
  return localized({ km: group.description_km ?? "", en: group.description_en ?? "" }, locale);
}

export function rosterHeadline(person: RosterPerson, locale: AboutLocale): LangText | null {
  return localized({ km: person.headline_km ?? "", en: person.headline_en ?? "" }, locale);
}

export function rosterNote(person: RosterPerson, locale: AboutLocale): LangText | null {
  return localized({ km: person.note_km ?? "", en: person.note_en ?? "" }, locale);
}

/**
 * The name in both scripts: the reader's language leads, the other follows
 * on its own line. `lang` reflects the value actually used — a person with no
 * Khmer name renders their Latin name on /km, and tagging that run `km` would
 * hand it to the Khmer font.
 */
export function rosterName(
  person: RosterPerson,
  locale: AboutLocale,
): { primary: LangText; secondary: LangText | null } | null {
  const primary = localized({ km: person.name_km, en: person.name_en }, locale);
  if (!primary) return null;
  const otherLang: AboutLocale = primary.lang === "km" ? "en" : "km";
  const raw = (otherLang === "km" ? person.name_km : person.name_en)?.trim() ?? "";
  const secondary = raw && raw !== primary.text.trim() ? { text: raw, lang: otherLang } : null;
  return { primary, secondary };
}

/** The staff profile URL, locale-agnostic (pass it to the i18n `Link`). */
export function rosterProfilePath(person: Pick<RosterPerson, "slug">): string | null {
  return person.slug ? `/about/team/${person.slug}` : null;
}

/** How many people the roster shows. Derived, never stored. */
export function rosterCount(groups: RosterGroup[]): number {
  return groups.reduce((total, group) => total + group.people.length, 0);
}
