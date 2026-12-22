import { describe, expect, it } from "vitest";
import { articleAccess, articleAccessNote, type ArticleAccessInput } from "./article-access";
import { resolveDownloadAccess } from "./access";
import { articleIsOpenAccess } from "@/lib/journals/open-access";

const base: ArticleAccessInput = {
  slug: "a",
  title: "A",
  publisher: "Elsevier",
  license: null,
  has_pdf: true,
};
const COPYRIGHT = "© 2014 American Chemical Society. All rights reserved.";
const DOI = "10.1021/ed500287q";

describe("articleAccess", () => {
  it("open licence and a file the library hands out: open access", () => {
    expect(articleAccess({ ...base, license: "CC BY 4.0" })).toEqual({
      kind: "open",
      mainAction: "read",
      canDownload: true,
      publisherHref: null,
    });
  });

  it("publisher's copyright: read here, no download, DOI kept", () => {
    expect(articleAccess({ ...base, license: COPYRIGHT, doi: DOI })).toEqual({
      kind: "readHere",
      mainAction: "read",
      canDownload: false,
      publisherHref: `https://doi.org/${DOI}`,
    });
  });

  it("open licence with downloads switched off: read here", () => {
    expect(articleAccess({ ...base, license: "CC BY-NC 4.0", allow_download: false })).toMatchObject({
      kind: "readHere",
      canDownload: false,
    });
  });

  it("downloadable for another reason is never called open access", () => {
    // A librarian's permission on a copyrighted article.
    expect(articleAccess({ ...base, license: COPYRIGHT, fulltext_redistributable: true })).toMatchObject({
      kind: "readHere",
      canDownload: true,
    });
    // PTEC's own work with no licence stated.
    expect(articleAccess({ ...base, publisher: "PTEC Press", license: null })).toMatchObject({
      kind: "readHere",
      canDownload: true,
    });
  });

  it("no file: the DOI, then the publisher's page, whatever the licence", () => {
    const noFile = { ...base, has_pdf: false, license: "CC BY 4.0" };
    expect(articleAccess({ ...noFile, doi: DOI, source_url: "https://example.org/a" })).toEqual({
      kind: "publisher",
      mainAction: "publisher",
      canDownload: false,
      publisherHref: `https://doi.org/${DOI}`,
    });
    expect(articleAccess({ ...noFile, source_url: "https://example.org/a" })).toMatchObject({
      kind: "publisher",
      publisherHref: "https://example.org/a",
    });
  });

  it("no file and no usable link: record only", () => {
    for (const link of [{}, { doi: "not a doi" }, { source_url: "javascript:alert(1)" }]) {
      expect(articleAccess({ ...base, has_pdf: null, ...link })).toEqual({
        kind: "recordOnly",
        mainAction: "ask",
        canDownload: false,
        publisherHref: null,
      });
    }
  });

  it("never disagrees with the download gate", () => {
    for (const license of [null, "CC BY 4.0", "CC0", COPYRIGHT, "CC BY 44"])
      for (const publisher of [null, "PTEC", "Elsevier"])
        for (const has_pdf of [true, false])
          for (const allow_download of [true, false, undefined])
            for (const fulltext_redistributable of [true, false, null]) {
              const pub = { ...base, license, publisher, has_pdf, allow_download, fulltext_redistributable };
              const label = articleAccess(pub);
              const gate = resolveDownloadAccess(pub);
              expect(label.canDownload).toBe(gate.canDownload);
              expect(label.mainAction === "read").toBe(gate.canReadOnline);
              if (label.kind === "open") expect(articleIsOpenAccess(pub)).toBe(true);
            }
  });
});

describe("articleAccessNote", () => {
  it("names the licence for open access", () => {
    expect(articleAccessNote({ ...base, license: "CC BY 4.0" })).toEqual({ key: "accessNoteOpen", license: "CC BY 4.0" });
  });
  it("reading only: the publisher's copyright, or the librarian's own words", () => {
    expect(articleAccessNote({ ...base, license: COPYRIGHT })).toEqual({ key: "downloadRightsNote" });
    expect(articleAccessNote({ ...base, license: "CC BY 4.0", allow_download: false })).toEqual({ key: "downloadReadOnlyBody" });
    expect(
      articleAccessNote({ ...base, license: "CC BY 4.0", allow_download: false, download_disabled_reason: "Embargoed." }),
    ).toEqual({ text: "Embargoed." });
  });
  it("no file: the publisher's site, or that the library holds only the record", () => {
    expect(articleAccessNote({ ...base, has_pdf: false, doi: DOI })).toEqual({ key: "citationOnlyNote" });
    expect(articleAccessNote({ ...base, has_pdf: false })).toEqual({ key: "noFileBody" });
  });
});
