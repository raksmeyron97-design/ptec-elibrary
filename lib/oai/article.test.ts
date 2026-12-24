import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { resolveDownloadAccess } from "@/lib/publications/access";
import { SITE_URL } from "@/lib/seo/site";
import { isHarvestable, mapArticleRow, type OaiArticleRow } from "./article";
import { buildRecordXml } from "./xml";

const row: OaiArticleRow = {
  slug: "first-posting",
  title: "What Happens After Graduation",
  title_km: "អ្វីដែលកើតឡើងក្រោយបញ្ចប់ការសិក្សា",
  abstract: "Novice teachers leave early [1].",
  abstract_km: "គ្រូថ្មីចាកចេញឆាប់",
  references: [],
  language: "en",
  publication_date: "2025-06-18",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-02-01T00:00:00Z",
  license: "CC BY 4.0",
  copyright: "© 2025 The Authors",
  publisher: "PTEC Press",
  keywords: ["induction"],
  subjects: ["Education", "induction"],
  article_type: "article",
  journal_name: "Cambodian Journal of Teacher Education",
  volume: "7",
  issue_no: "2",
  page_start: "114",
  page_end: "139",
  article_no: null,
  doi: "10.5281/zenodo.9000001",
  issn: "0021-9584",
  source_url: null,
  has_pdf: true,
  allow_download: true,
  fulltext_redistributable: false,
  journals: {
    is_published: true,
    publisher_name: "The Journal's Publisher",
    issn: null,
    e_issn: "1938-1328",
    print_issn: "0021-9584",
    updated_at: "2026-01-15T00:00:00Z",
  },
  publication_authorships: [
    { author_order: 2, publication_authors: { full_name: "Chan Sophea" } },
    { author_order: 1, publication_authors: [{ full_name: "Sok Dara" }] },
  ],
};
const journal = row.journals as Exclude<OaiArticleRow["journals"], unknown[] | null | undefined>;
const acs = { publisher: "American Chemical Society", license: "© 2014 American Chemical Society" };

describe("which articles are offered to harvesters", () => {
  it("not a publisher's copyrighted article, whatever words its licence uses", () => {
    expect(isHarvestable({ ...row, ...acs })).toBe(false);
    expect(isHarvestable({ ...row, ...acs, license: `${acs.license}. All rights reserved.` })).toBe(false);
    expect(isHarvestable({ ...row, ...acs, license: null })).toBe(false);
  });

  it("always the Download button's own answer", () => {
    for (const license of [null, "CC BY 4.0", "CC BY 44", acs.license])
      for (const publisher of ["PTEC Press", acs.publisher])
        for (const has_pdf of [true, false])
          for (const allow_download of [true, false])
            for (const fulltext_redistributable of [true, false]) {
              const r = { ...row, license, publisher, has_pdf, allow_download, fulltext_redistributable };
              expect(isHarvestable(r)).toBe(resolveDownloadAccess(r).canDownload);
            }
  });
});

describe("what the feed says about an article", () => {
  it("names the article's own publisher, else the journal's, and never PTEC for a journal that names none", () => {
    expect(mapArticleRow(row).publisher).toBe("PTEC Press");
    expect(mapArticleRow({ ...row, publisher: " " }).publisher).toBe("The Journal's Publisher");
    const unnamed = mapArticleRow({ ...row, publisher: null, journals: null });
    expect(unnamed.publisher).toBeNull();
    expect(buildRecordXml(unnamed, "PTEC")).not.toContain("dc:publisher");
    const own = mapArticleRow({ ...row, publisher: null, journals: null, journal_name: null });
    expect(buildRecordXml(own, "PTEC")).toContain("<dc:publisher>PTEC</dc:publisher>");
  });

  it("gives the issue, pages and each ISSN once, and keeps the journal out of the subjects", () => {
    const r = mapArticleRow(row);
    expect(r.sources).toEqual([
      "Cambodian Journal of Teacher Education; Vol. 7 No. 2 (2025); 114-139",
      "1938-1328",
      "0021-9584",
    ]);
    expect(r.subjects).toEqual(["induction", "Education"]);
    expect(r.identifiers).toEqual(["https://doi.org/10.5281/zenodo.9000001"]);
    expect(r.creators).toEqual(["Sok Dara", "Chan Sophea"]);
  });

  it("leaves out what is unknown or invalid", () => {
    const r = mapArticleRow({
      ...row, volume: null, issue_no: null, page_start: null, page_end: null, article_no: "e12",
      publication_date: null, doi: "10.1234/eds", issn: "1234-0000", journals: null,
    });
    expect(r.sources).toEqual(["Cambodian Journal of Teacher Education; e12"]);
    expect(r.identifiers).toEqual([]);
    // Never the day the library added the record.
    expect(r.date).toBeNull();
  });

  it("uses no fact from a journal that is not published", () => {
    const r = mapArticleRow({ ...row, publisher: null, issn: null, journals: [{ ...journal, is_published: false }] });
    expect(r.publisher).toBeNull();
    expect(r.sources).toHaveLength(1);
  });

  it("states the licence, and open access only for a recognised open one", () => {
    expect(mapArticleRow(row).rights).toEqual([
      "info:eu-repo/semantics/openAccess",
      "CC BY 4.0",
      "https://creativecommons.org/licenses/by/4.0/",
      "© 2025 The Authors",
    ]);
    const permitted = mapArticleRow({ ...row, ...acs, copyright: acs.license, fulltext_redistributable: true });
    expect(permitted.rights).toEqual([acs.license]);
  });

  it("carries the Khmer title and abstract beside the English, marked as Khmer", () => {
    const xml = buildRecordXml(mapArticleRow(row), "PTEC");
    expect(xml).toContain("<dc:title>What Happens After Graduation</dc:title>");
    expect(xml).toContain(`<dc:title xml:lang="km">${row.title_km}</dc:title>`);
    expect(xml).toContain(`<dc:description xml:lang="km">${row.abstract_km}</dc:description>`);
    // English typed into the Khmer box, or the same text twice, is not a Khmer version.
    const none = mapArticleRow({ ...row, title_km: "English text", abstract_km: "" });
    expect([none.titleKm, none.descriptionKm]).toEqual([null, null]);
  });

  it("changes its datestamp when the journal changes", () => {
    expect(mapArticleRow(row).datestamp).toBe("2026-02-01T00:00:00Z");
    const later = { ...journal, updated_at: "2026-03-01T00:00:00Z" };
    expect(mapArticleRow({ ...row, journals: later }).datestamp).toBe("2026-03-01T00:00:00Z");
  });

  it("links to the article page, never to a file", () => {
    expect(mapArticleRow(row).identifierUrl).toBe(`${SITE_URL}/journals/articles/first-posting`);
    expect(buildRecordXml(mapArticleRow(row), "PTEC")).not.toMatch(/\.pdf|\/file/);
  });
});

it("never reads an author's email", () => {
  const src = fs.readFileSync(path.join(__dirname, "records.ts"), "utf8");
  expect(src).toContain("publication_authors(full_name)");
  expect(src).not.toMatch(/email/i);
});
