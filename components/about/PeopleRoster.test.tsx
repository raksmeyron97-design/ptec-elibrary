// The shared About roster, as rendered markup: what a screen reader hears and
// what a reader sees when the library has left a field empty. The pure rules
// (grouping, which group leads, which headline a person gets) are pinned in
// lib/team/roster.test.ts and lib/committee/roster.test.ts; this file pins the
// wiring between those answers and the DOM.

import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

import type { RosterGroup, RosterPerson } from "@/lib/about/roster";
import { PeopleRosterView, type RosterLabels } from "./PeopleRoster";

vi.mock("next-intl/server", () => ({ getTranslations: vi.fn() }));

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} />
  ),
}));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const labels: RosterLabels = {
  unsectioned: "Other members",
  count: (n) => `${n} ${n === 1 ? "member" : "members"}`,
  role: "Committee role",
  position: "Position",
  note: "Responsibility",
  education: "Qualification",
  viewProfile: "View staff profile",
  viewProfileOf: (name) => `View staff profile: ${name}`,
  noPhoto: "No portrait available",
};

function person(overrides: Partial<RosterPerson> = {}): RosterPerson {
  return {
    id: "p1",
    slug: "dara",
    name_km: "ដារា",
    name_en: "Mr. Dara Sok",
    headline_km: "ប្រធាន",
    headline_en: "Head",
    headline_kind: "position",
    detail: "MA in Education",
    note_km: null,
    note_en: null,
    photo_url: null,
    photo_alt: null,
    ...overrides,
  };
}

function group(key: string, layout: RosterGroup["layout"], people: RosterPerson[], heading: string | null = key): RosterGroup {
  return {
    key,
    heading_km: heading ? `${heading} km` : null,
    heading_en: heading,
    description_km: null,
    description_en: null,
    layout,
    people,
  };
}

const groups = [
  group("lead", "leadership", [person({ id: "a", note_en: "Approves the annual plan." })], "Leadership"),
  group(
    "staff",
    "grid",
    [
      person({ id: "b", slug: "b", name_en: "Ms. Bopha Chan", note_en: "Not a leadership note." }),
      person({ id: "c", slug: null, name_en: "Mrs. Chenda Lim", detail: null, headline_en: null, headline_km: null }),
    ],
    "Library Officers",
  ),
  group("unsectioned", "grid", [person({ id: "d", slug: "d", name_en: "Dr. Visal Kim" })], null),
];

describe("PeopleRosterView", () => {
  // Each group is a page section of its own (an <h2>, a hairline above it),
  // so the group headings are level 2 and the people's names level 3.
  it("renders groups in the order given, leadership first, each with a group-<key> anchor", () => {
    const { container } = render(<PeopleRosterView groups={groups} locale="en" labels={labels} />);
    const panels = [...container.querySelectorAll("section[data-roster-layout]")];
    expect(panels.map((p) => p.id)).toEqual(["group-lead", "group-staff", "group-unsectioned"]);
    expect(panels.map((p) => p.getAttribute("data-roster-layout"))).toEqual(["leadership", "grid", "grid"]);

    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Leadership", "Library Officers", "Other members"]);
  });

  it("names each panel by its heading, not by heading plus count", () => {
    render(<PeopleRosterView groups={groups} locale="en" labels={labels} />);
    const officers = screen.getByRole("region", { name: "Library Officers" });
    expect(within(officers).getByText("2 members")).toBeTruthy();
  });

  it("gives each profile link an accessible name that contains its visible label", () => {
    render(<PeopleRosterView groups={groups} locale="en" labels={labels} />);
    const links = screen.getAllByRole("link");
    // Three of the four people have a slug; the fourth gets no link at all.
    expect(links).toHaveLength(3);
    for (const link of links) {
      const name = link.getAttribute("aria-label") ?? "";
      expect(name).toContain(link.textContent?.trim());
      expect(name).toMatch(/^View staff profile: \S/);
    }
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "/about/team/dara",
      "/about/team/b",
      "/about/team/d",
    ]);
  });

  it("draws initials, never a placeholder portrait or N/A, for a missing photo or field", () => {
    const { container } = render(<PeopleRosterView groups={groups} locale="en" labels={labels} />);
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(container.textContent).not.toMatch(/N\/A|undefined|null/);
    // The honorific is not the monogram: "Mr. Dara Sok" → "DS".
    const marks = [...container.querySelectorAll("[data-roster-initials]")].map((m) => m.textContent);
    expect(marks).toEqual(["DS", "BC", "CL", "VK"]);
  });

  it("renders the portrait with the adapter's alt text when there is one", () => {
    render(
      <PeopleRosterView
        groups={[group("g", "grid", [person({ photo_url: "https://x/p.jpg", photo_alt: "Portrait of Dara" })])]}
        locale="en"
        labels={labels}
      />,
    );
    expect(screen.getByRole("img", { name: "Portrait of Dara" })).toBeTruthy();
  });

  it("shows the note on leadership cards only", () => {
    render(<PeopleRosterView groups={groups} locale="en" labels={labels} />);
    expect(screen.getByText("Approves the annual plan.")).toBeTruthy();
    expect(screen.queryByText("Not a leadership note.")).toBeNull();
  });

  it("leads with the reader's script and tags each run with its own language", () => {
    render(<PeopleRosterView groups={[groups[0]]} locale="km" labels={labels} />);
    // The name is the <h3> in the reader's script; the other script sits
    // directly under it, outside the heading.
    const name = screen.getByRole("heading", { level: 3 });
    expect(name).toHaveProperty("lang", "km");
    expect(name.textContent).toBe("ដារា");
    const secondary = name.nextElementSibling;
    expect(secondary).toHaveProperty("lang", "en");
    expect(secondary?.textContent).toBe("Mr. Dara Sok");
  });
});
