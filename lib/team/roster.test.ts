import { describe, expect, it } from "vitest";

import type { PublicTeamMember, PublicTeamSection } from "@/lib/team/public";
import { teamRosterGroups, teamRosterPerson } from "@/lib/team/roster";
import { rosterProfilePath } from "@/lib/about/roster";

function member(overrides: Partial<PublicTeamMember> = {}): PublicTeamMember {
  return {
    id: "m1",
    slug: "sokha",
    updated_at: null,
    name_km: "សុខា",
    name_en: "Sokha",
    position_km: "បណ្ណារក្ស",
    position_en: "Librarian",
    education: "BA in Education",
    years_experience: null,
    photo_url: null,
    photo_alt: null,
    short_bio_km: null,
    short_bio_en: null,
    bio_km: null,
    bio_en: null,
    responsibilities_km: [],
    responsibilities_en: [],
    languages: [],
    working_hours: null,
    is_featured: false,
    display_order: 0,
    section_id: null,
    section_name_km: null,
    section_name_en: null,
    phone: "+855 12 000 001",
    email: "staff@example.org",
    ...overrides,
  };
}

function section(id: string, order: number, name = id): PublicTeamSection {
  return {
    id,
    name_km: `${name} km`,
    name_en: name,
    description_km: null,
    description_en: null,
    display_order: order,
  };
}

describe("teamRosterGroups", () => {
  const sections = [section("staff", 2, "Library Staff"), section("lead", 1, "Leadership"), section("empty", 0)];

  it("orders groups by section display_order and drops sections with nobody in them", () => {
    const groups = teamRosterGroups(
      [
        member({ id: "a", section_id: "staff" }),
        member({ id: "b", section_id: "lead" }),
      ],
      sections,
    );
    expect(groups.map((g) => g.key)).toEqual(["lead", "staff"]);
    // "empty" sorts first but has no members — it is not a group, and it
    // does not take the leadership tier from the section that does.
    expect(groups.find((g) => g.key === "empty")).toBeUndefined();
  });

  it("makes the first populated section the leadership tier and every other one a grid", () => {
    const groups = teamRosterGroups(
      [
        member({ id: "a", section_id: "staff" }),
        member({ id: "b", section_id: "lead" }),
        member({ id: "c", section_id: null }),
      ],
      sections,
    );
    expect(groups.map((g) => [g.key, g.layout])).toEqual([
      ["lead", "leadership"],
      ["staff", "grid"],
      ["unsectioned", "grid"],
    ]);
  });

  it("never promotes the unsectioned group to leadership", () => {
    const groups = teamRosterGroups([member({ id: "a", section_id: null })], sections);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ key: "unsectioned", layout: "grid", heading_en: null });
  });

  it("keeps the data layer's member order within a section", () => {
    const groups = teamRosterGroups(
      [
        member({ id: "first", section_id: "lead" }),
        member({ id: "second", section_id: "lead" }),
      ],
      sections,
    );
    expect(groups[0].people.map((p) => p.id)).toEqual(["first", "second"]);
  });
});

describe("teamRosterPerson", () => {
  it("uses the staff position as the headline and education as the detail", () => {
    const person = teamRosterPerson(member());
    expect(person).toMatchObject({
      headline_en: "Librarian",
      headline_km: "បណ្ណារក្ស",
      headline_kind: "position",
      detail: "BA in Education",
      note_en: null,
      note_km: null,
    });
  });

  it("carries no contact detail into the roster shape", () => {
    const person = teamRosterPerson(member()) as Record<string, unknown>;
    expect(person).not.toHaveProperty("phone");
    expect(person).not.toHaveProperty("email");
    expect(JSON.stringify(person)).not.toContain("+855");
  });

  it("offers no profile link without a slug", () => {
    expect(rosterProfilePath(teamRosterPerson(member({ slug: null })))).toBeNull();
    expect(rosterProfilePath(teamRosterPerson(member({ slug: "sokha" })))).toBe("/about/team/sokha");
  });

  it("resolves alt text only when there is a photo", () => {
    expect(teamRosterPerson(member()).photo_alt).toBeNull();
    expect(teamRosterPerson(member({ photo_url: "https://x/p.jpg" })).photo_alt).toBe(
      "Photo of Sokha, Librarian",
    );
    expect(
      teamRosterPerson(member({ photo_url: "https://x/p.jpg", photo_alt: "Sokha at the desk" })).photo_alt,
    ).toBe("Sokha at the desk");
  });
});
