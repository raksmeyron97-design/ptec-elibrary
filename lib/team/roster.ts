// lib/team/roster.ts
//
// Team members + team sections → the neutral roster shape (lib/about/roster.ts)
// that /about/team draws with the same component as /about/committee.
//
// ── Which group leads ──
// `team_sections` has no layout column (the committee's has one, 0150). Rather
// than add a migration for a single flag, the rule is positional: the FIRST
// section that has anyone in it, in the library's own `display_order`, is the
// leadership tier; every other section is the standard grid, and people in no
// section come last. So which group leads is still the library's decision —
// it is whichever section the admin puts first — and nothing here reads the
// text of a section name or a position, which would recognise nothing on /km.
//
// Order within a section is the order the data layer already returns
// (`display_order`, then `created_at` — lib/team/data.ts).

import type { RosterGroup, RosterPerson } from "@/lib/about/roster";
import { UNSECTIONED_KEY } from "@/lib/about/roster";
import {
  groupBySection,
  photoAltText,
  type PublicTeamMember,
  type PublicTeamSection,
} from "@/lib/team/public";

export function teamRosterPerson(member: PublicTeamMember): RosterPerson {
  return {
    id: member.id,
    slug: member.slug,
    name_km: member.name_km,
    name_en: member.name_en,
    headline_km: member.position_km,
    headline_en: member.position_en,
    headline_kind: "position",
    detail: member.education,
    // The team card has no leadership note: a staff member's responsibilities
    // are a list, and they belong on the profile page.
    note_km: null,
    note_en: null,
    photo_url: member.photo_url,
    photo_alt: member.photo_url ? photoAltText(member) : null,
  };
}

export function teamRosterGroups(
  members: PublicTeamMember[],
  sections: PublicTeamSection[],
): RosterGroup[] {
  // `sections` arrive in display_order from the data layer; sorting again here
  // keeps this function honest when called with any other list.
  const ordered = [...sections].sort(
    (a, b) => a.display_order - b.display_order || a.id.localeCompare(b.id),
  );

  return groupBySection(members, ordered).map((group, index) => ({
    key: group.section?.id ?? UNSECTIONED_KEY,
    heading_km: group.section?.name_km ?? null,
    heading_en: group.section?.name_en ?? null,
    description_km: group.section?.description_km ?? null,
    description_en: group.section?.description_en ?? null,
    // groupBySection drops empty sections and puts the unsectioned last, so
    // index 0 is the first section that has anyone in it.
    layout: index === 0 && group.section ? "leadership" : "grid",
    people: group.members.map(teamRosterPerson),
  }));
}
