import { describe, expect, it } from "vitest";

import { groupCommittee, type PublicCommitteeMember } from "@/lib/committee/public";
import { committeeRosterGroups, committeeRosterPerson } from "@/lib/committee/roster";
import { rosterHeadline, rosterProfilePath } from "@/lib/about/roster";

function member(overrides: Partial<PublicCommitteeMember> = {}): PublicCommitteeMember {
  return {
    id: "seat-1",
    team_member_id: "person-1",
    role_km: null,
    role_en: null,
    responsibility_km: null,
    responsibility_en: null,
    display_order: 0,
    updated_at: null,
    slug: null,
    name_km: "សុខ សំណាង",
    name_en: "Sok Samnang",
    position_km: null,
    position_en: null,
    education: null,
    photo_url: null,
    photo_alt: null,
    short_bio_km: null,
    short_bio_en: null,
    section_id: null,
    section_name_km: null,
    section_name_en: null,
    section_description_km: null,
    section_description_en: null,
    section_order: null,
    section_layout_variant: null,
    ...overrides,
  };
}

const inSection = (
  id: string,
  order: number,
  layout: "leadership" | "grid",
  overrides: Partial<PublicCommitteeMember> = {},
) =>
  member({
    section_id: id,
    section_name_en: `Section ${id}`,
    section_name_km: `ផ្នែក ${id}`,
    section_order: order,
    section_layout_variant: layout,
    ...overrides,
  });

describe("committeeRosterGroups", () => {
  it("keeps groupCommittee's order and each section's own layout", () => {
    const groups = committeeRosterGroups(
      groupCommittee([
        member({ id: "loose" }),
        inSection("b", 2, "grid", { id: "s2" }),
        inSection("a", 1, "leadership", { id: "s1" }),
      ]),
    );
    expect(groups.map((g) => [g.key, g.layout])).toEqual([
      ["a", "leadership"],
      ["b", "grid"],
      ["unsectioned", "grid"],
    ]);
    expect(groups[2].heading_en).toBeNull();
  });

  it("drops a group that has nobody in it", () => {
    expect(
      committeeRosterGroups([
        {
          sectionId: "x",
          nameKm: "x",
          nameEn: "x",
          descriptionKm: null,
          descriptionEn: null,
          order: 0,
          layout: "grid",
          members: [],
        },
      ]),
    ).toEqual([]);
  });
});

describe("committeeRosterPerson", () => {
  it("leads with the committee role and says so", () => {
    const person = committeeRosterPerson(
      member({ role_en: "Chair", role_km: "ប្រធាន", position_en: "Head Librarian" }),
    );
    expect(person.headline_kind).toBe("role");
    expect(rosterHeadline(person, "en")?.text).toBe("Chair");
    expect(rosterHeadline(person, "km")?.text).toBe("ប្រធាន");
  });

  it("falls back to the staff position only when no role exists in either language", () => {
    const person = committeeRosterPerson(member({ position_en: "Cataloguing Officer" }));
    expect(person.headline_kind).toBe("position");
    expect(rosterHeadline(person, "en")?.text).toBe("Cataloguing Officer");
  });

  it("uses an English-only role on /km rather than the position", () => {
    const person = committeeRosterPerson(member({ role_en: "Chair", position_km: "បណ្ណារក្ស" }));
    expect(rosterHeadline(person, "km")).toEqual({ text: "Chair", lang: "en" });
  });

  it("carries the responsibility as the leadership note", () => {
    const person = committeeRosterPerson(member({ responsibility_en: "Approves the annual plan." }));
    expect(person.note_en).toBe("Approves the annual plan.");
  });

  it("offers no profile link without a slug", () => {
    expect(rosterProfilePath(committeeRosterPerson(member({ slug: null })))).toBeNull();
    expect(rosterProfilePath(committeeRosterPerson(member({ slug: "sok-samnang" })))).toBe(
      "/about/team/sok-samnang",
    );
  });

  it("describes a portrait by the committee role, and only when there is one", () => {
    expect(committeeRosterPerson(member()).photo_alt).toBeNull();
    expect(
      committeeRosterPerson(member({ photo_url: "https://x/p.jpg", role_en: "Chair" })).photo_alt,
    ).toBe("Portrait of Sok Samnang, Chair");
  });
});
