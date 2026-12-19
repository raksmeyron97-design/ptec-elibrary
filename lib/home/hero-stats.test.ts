import { describe, expect, it } from "vitest";
import {
  HERO_STAT_COLUMNS,
  MEMBER_MIN_DISPLAY,
  PHYSICAL_CATALOG_MIN_DISPLAY,
  heroStats,
} from "./hero-stats";

const collection = (physicalCatalogs: number, totalDigitalResources = 1967) => ({
  totalDigitalResources,
  physicalCatalogs,
});
const keys = (s: ReturnType<typeof heroStats>) => s.map((x) => x.key);

describe("heroStats — the hero's figures and their floors", () => {
  it("shows every figure when each clears its floor", () => {
    const s = heroStats({ collection: collection(2638), members: 2687, foundingYear: 2017 });
    expect(keys(s)).toEqual(["digital", "physical", "since", "members"]);
  });

  it("shows the physical figure AT the floor — the boundary belongs visible", () => {
    const s = heroStats({ collection: collection(PHYSICAL_CATALOG_MIN_DISPLAY), members: null, foundingYear: 2017 });
    expect(s.find((x) => x.key === "physical")?.value).toBe(PHYSICAL_CATALOG_MIN_DISPLAY);
  });

  it("drops the physical figure below the floor, and only that figure", () => {
    const s = heroStats({ collection: collection(PHYSICAL_CATALOG_MIN_DISPLAY - 1), members: 500, foundingYear: 2017 });
    expect(keys(s)).toEqual(["digital", "since", "members"]);
  });

  it("floors members to the hundred and marks them with +, never rounding up", () => {
    const s = heroStats({ collection: null, members: 2687, foundingYear: 2017 });
    expect(s.find((x) => x.key === "members")).toMatchObject({ value: 2600, suffix: "+" });
    expect(heroStats({ collection: null, members: MEMBER_MIN_DISPLAY - 1, foundingYear: 2017 }).map((x) => x.key)).toEqual(["since"]);
  });

  it("a failed read drops its figures; the founding year always survives", () => {
    expect(keys(heroStats({ collection: null, members: null, foundingYear: 2017 }))).toEqual(["since"]);
  });

  it("a year is never grouped and never counts up from 0", () => {
    const since = heroStats({ collection: null, members: null, foundingYear: 2017 })[0];
    expect(since).toMatchObject({ plain: true, value: 2017 });
    expect(since.from).toBeGreaterThan(1900);
  });

  it("has a column layout for every possible number of figures", () => {
    for (let n = 1; n <= 4; n++) expect(HERO_STAT_COLUMNS[n]).toBe(`lg:grid-cols-${n}`);
  });
});
