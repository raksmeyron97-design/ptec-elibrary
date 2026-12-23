import { describe, expect, it } from "vitest";
import { articleSearchFilter, shortByline } from "./admin-list";

describe("articleSearchFilter", () => {
  it("searches both titles", () => {
    expect(articleSearchFilter("អំណាន")).toBe('title.ilike."%អំណាន%",title_km.ilike."%អំណាន%"');
  });

  it("keeps a comma, a quote and pattern characters literal", () => {
    expect(articleSearchFilter('a,b)"')).toContain('title.ilike."%a,b)\\"%"');
    expect(articleSearchFilter("100%")).toContain('title.ilike."%100\\\\%%"');
    expect(articleSearchFilter("a_b")).toContain(String.raw`title.ilike."%a\\_b%"`);
    expect(articleSearchFilter("a\\b")).toContain(String.raw`title.ilike."%a\\\\b%"`);
  });
});

describe("shortByline", () => {
  it("keeps up to four names and never says “and 1 more”", () => {
    expect(shortByline(null)).toEqual({ names: "", more: 0 });
    expect(shortByline("A, B, C, D")).toEqual({ names: "A, B, C, D", more: 0 });
    expect(shortByline("A, B, C, D, E")).toEqual({ names: "A, B, C", more: 2 });
  });
});
