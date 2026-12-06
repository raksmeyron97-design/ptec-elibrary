import { describe, expect, it } from "vitest";

import type { RosterGroup, RosterPerson } from "@/lib/about/roster";
import { COMMITTEE_HEAD_MESSAGE } from "@/lib/about/content";
import {
  groupCardIcons,
  orgChartTiers,
  resolveHeadMessage,
  TEAM_ROSTER_HREF,
} from "@/lib/committee/presentation";

function person(id: string, overrides: Partial<RosterPerson> = {}): RosterPerson {
  return {
    id,
    slug: id,
    name_km: `${id} km`,
    name_en: id,
    headline_km: null,
    headline_en: null,
    headline_kind: "role",
    detail: null,
    note_km: null,
    note_en: null,
    photo_url: null,
    photo_alt: null,
    ...overrides,
  };
}

function group(key: string, layout: RosterGroup["layout"], people: RosterPerson[]): RosterGroup {
  return {
    key,
    heading_km: `${key} km`,
    heading_en: key,
    description_km: null,
    description_en: null,
    layout,
    people,
  };
}

// The poster's shape: Head, Deputy, five lecturers, five librarians.
const poster = [
  group("leadership", "leadership", [person("head"), person("deputy")]),
  group("lecturers", "grid", ["l1", "l2", "l3", "l4", "l5"].map((id) => person(id))),
  group("librarians", "grid", ["b1", "b2", "b3", "b4", "b5"].map((id) => person(id))),
];

describe("orgChartTiers", () => {
  it("gives each leadership office-holder a row of their own, and every other group one row", () => {
    const tiers = orgChartTiers(poster);
    expect(tiers.map((t) => t.people.map((p) => p.id))).toEqual([
      ["head"],
      ["deputy"],
      ["l1", "l2", "l3", "l4", "l5"],
      ["b1", "b2", "b3", "b4", "b5"],
    ]);
    expect(tiers.map((t) => t.groupKey)).toEqual(["leadership", "leadership", "lecturers", "librarians"]);
  });

  it("keys every tier uniquely, including two rows of one leadership group", () => {
    const keys = orgChartTiers(poster).map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("follows the stored layout, not the role text — a grid group of 'Heads' is still one row", () => {
    const tiers = orgChartTiers([
      group("g", "grid", [person("a", { headline_en: "Head" }), person("b", { headline_en: "Deputy Head" })]),
    ]);
    expect(tiers).toHaveLength(1);
    expect(tiers[0].layout).toBe("grid");
  });

  it("drops an empty group and keeps group order", () => {
    const tiers = orgChartTiers([group("empty", "grid", []), ...poster.slice(1)]);
    expect(tiers.map((t) => t.groupKey)).toEqual(["lecturers", "librarians"]);
  });
});

describe("groupCardIcons", () => {
  it("chooses by layout and position, never by name", () => {
    expect(groupCardIcons(poster)).toEqual(["landmark", "graduation", "book"]);
  });

  it("falls back to the people glyph past the named ones, and for the unsectioned group", () => {
    const groups = [
      group("a", "grid", [person("1")]),
      group("b", "grid", [person("2")]),
      group("c", "grid", [person("3")]),
      group("unsectioned", "grid", [person("4")]),
    ];
    expect(groupCardIcons(groups)).toEqual(["graduation", "book", "users", "users"]);
  });

  it("sends the button to the team roster, not to a team panel it cannot know", () => {
    expect(TEAM_ROSTER_HREF).toBe("/about/team#members");
  });
});

describe("resolveHeadMessage", () => {
  const content = { en: ["Welcome.", "  ", "Second."], km: ["សូមស្វាគមន៍។"], signerTeamMemberSlug: "head" };

  it("renders nothing until the library supplies the message (the shipped default)", () => {
    expect(COMMITTEE_HEAD_MESSAGE).toEqual({ en: null, km: null, signerTeamMemberSlug: null });
    expect(resolveHeadMessage(COMMITTEE_HEAD_MESSAGE, poster, "en")).toBeNull();
    expect(resolveHeadMessage(COMMITTEE_HEAD_MESSAGE, poster, "km")).toBeNull();
  });

  it("uses the reader's language and drops blank paragraphs", () => {
    const resolved = resolveHeadMessage(content, poster, "en");
    expect(resolved?.paragraphs).toEqual(["Welcome.", "Second."]);
    expect(resolved?.lang).toBe("en");
    expect(resolved?.signer.id).toBe("head");
  });

  it("falls back to the other language, tagged as such", () => {
    const resolved = resolveHeadMessage({ ...content, km: null }, poster, "km");
    expect(resolved?.lang).toBe("en");
    expect(resolved?.paragraphs[0]).toBe("Welcome.");
  });

  it("never renders a letter without a signer on a published seat", () => {
    expect(resolveHeadMessage({ ...content, signerTeamMemberSlug: null }, poster, "en")).toBeNull();
    expect(resolveHeadMessage({ ...content, signerTeamMemberSlug: "someone-else" }, poster, "en")).toBeNull();
  });

  it("never renders a signature without text", () => {
    expect(resolveHeadMessage({ ...content, en: [" "], km: [] }, poster, "en")).toBeNull();
  });
});
