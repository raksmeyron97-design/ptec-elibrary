import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mapRowToPublication, publicAuthor } from "./index";

const row = {
  id: "a1",
  full_name: "Meas Sokhom",
  full_name_km: "មាស សុខុម",
  slug: "meas-sokhom",
  orcid: "0000-0001-5109-3700",
  email: "person@example.org",
  bio: "BIO",
  bio_km: "BIO-KM",
  photo_url: "/photo.jpg",
  position_title: "Research Supervisor",
  affiliation_name: "Stated institution",
  website_url: "https://example.org",
  google_scholar_url: "https://scholar.google.com/x",
  research_gate_url: "https://www.researchgate.net/x",
};
const author = (over: object = {}) =>
  mapRowToPublication({
    id: "p1",
    slug: "p1",
    title: "T",
    created_at: "2026-01-01",
    publication_authorships: [{ author_order: 1, is_corresponding: true, affiliation_ids: ["x"], publication_authors: { ...row, ...over } }],
  }).authorships![0].author;

describe("publicAuthor", () => {
  it("a hidden profile keeps the credit and nothing else", () => {
    expect(publicAuthor(author({ is_published: false }))).toEqual({
      id: "a1",
      full_name: "Meas Sokhom",
      full_name_km: "មាស សុខុម",
      slug: "meas-sokhom",
      orcid: null,
      email: null,
      bio: null,
      bio_km: null,
      photo_url: null,
      is_published: false,
    });
  });

  it("a published profile loses only the email", () => {
    const a = author({ is_published: true });
    expect(publicAuthor(a)).toEqual({ ...a, email: null });
  });

  it("a row that was never asked (pre-0125) is not hidden", () => {
    expect(publicAuthor(author())).toMatchObject({ bio: "BIO", position_title: "Research Supervisor", email: null });
  });

  it("the public article read goes through it", () => {
    const src = readFileSync(join(process.cwd(), "app/actions/publications.ts"), "utf8");
    const start = src.indexOf("export async function getPublicationBySlug(");
    expect(src.slice(start, src.indexOf("export async function", start + 10))).toContain("publicAuthor(a.author)");
  });
});
