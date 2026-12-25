import { describe, expect, it } from "vitest";
import { makeIsActive } from "@/lib/admin/nav-active";
import { buildCrumbs } from "./breadcrumbs";
import type { NavNode } from "./types";

const icon = () => null;
const TREE: NavNode[] = [
  { type: "link", name: "Dashboard", href: "/admin", icon },
  {
    type: "group",
    key: "books",
    name: "Books",
    icon,
    children: [
      { name: "Manage E-books", href: "/admin/books", icon },
      { name: "Duplicates", href: "/admin/books/duplicates", icon },
    ],
  },
];
const HREFS = ["/admin", "/admin/books", "/admin/books/duplicates"];
const UUID = "33333333-3333-4333-8333-333333333333";

const trail = (path: string) =>
  buildCrumbs(path, TREE, makeIsActive(path, HREFS, { exact: ["/admin"] }), (key) => key)
    .map((c) => (c.href ? `[${c.label}]` : c.label))
    .join(" > ");

describe("buildCrumbs", () => {
  it("names the group and the section, linking neither on the section itself", () => {
    expect(trail("/admin")).toBe("Dashboard");
    expect(trail("/admin/books")).toBe("Books > Manage E-books");
    expect(trail("/admin/books/duplicates")).toBe("Books > Duplicates");
  });

  it("links the section below it, and names a new or edited record's form", () => {
    expect(trail("/admin/books/upload")).toBe("Books > [Manage E-books] > crumbNew");
    expect(trail(`/admin/books/edit/${UUID}`)).toBe("Books > [Manage E-books] > crumbEdit");
    expect(trail(`/admin/books/${UUID}/analytics`)).toBe("Books > [Manage E-books] > crumbAnalytics");
    expect(trail(`/admin/books/${UUID}`)).toBe("Books > [Manage E-books]");
  });

  it("covers pages with no sidebar entry, and never shows an id", () => {
    expect(trail(`/admin/edit/${UUID}`)).toBe("Books > [Manage E-books] > crumbEdit");
    expect(trail("/admin/profile")).toBe("myProfile");
    expect(trail(`/admin/some-page/${UUID}`)).toBe("Some page");
  });
});
