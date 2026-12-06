// lib/committee/roster.ts
//
// Committee groups → the neutral roster shape (lib/about/roster.ts).
//
// What a committee seat MEANS on a card is decided here, not in the shared
// component: the headline is the committee role, falling back to the person's
// library position only when no role was entered — and the card is told which
// it got, because "Chair" and "Cataloguing Officer" are different claims. The
// seat's responsibility rides along as the leadership note.
//
// Ordering is already settled by groupCommittee(); this adapter preserves it.

import type { RosterGroup, RosterPerson } from "@/lib/about/roster";
import { UNSECTIONED_KEY } from "@/lib/about/roster";
import {
  committeePhotoAlt,
  type CommitteeGroup,
  type PublicCommitteeMember,
} from "@/lib/committee/public";

const filled = (value: string | null | undefined) => Boolean(value && value.trim());

export function committeeRosterPerson(member: PublicCommitteeMember): RosterPerson {
  const hasRole = filled(member.role_km) || filled(member.role_en);
  return {
    id: member.id,
    slug: member.slug,
    name_km: member.name_km,
    name_en: member.name_en,
    headline_km: hasRole ? member.role_km : member.position_km,
    headline_en: hasRole ? member.role_en : member.position_en,
    headline_kind: hasRole ? "role" : "position",
    detail: member.education,
    note_km: member.responsibility_km,
    note_en: member.responsibility_en,
    photo_url: member.photo_url,
    photo_alt: member.photo_url ? committeePhotoAlt(member) : null,
  };
}

export function committeeRosterGroups(groups: CommitteeGroup[]): RosterGroup[] {
  return groups
    .filter((group) => group.members.length > 0)
    .map((group) => ({
      key: group.sectionId ?? UNSECTIONED_KEY,
      heading_km: group.nameKm,
      heading_en: group.nameEn,
      description_km: group.descriptionKm,
      description_en: group.descriptionEn,
      layout: group.layout,
      people: group.members.map(committeeRosterPerson),
    }));
}
