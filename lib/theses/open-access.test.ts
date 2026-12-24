import { describe, expect, it } from "vitest";
import { librarianOpened, thesisFulltextPath, thesisIsOpenAccess, type ThesisOpenAccessRow } from "./open-access";

const open: ThesisOpenAccessRow = {
  access: "open",
  license: "cc_by",
  access_consent_at: "2026-09-30T00:00:00Z",
  is_published: true,
  has_file: true,
  download_override: "inherit",
};

describe("librarianOpened", () => {
  it("is public when a librarian recorded access, licence and consent", () => {
    expect(librarianOpened(open)).toBe(true);
  });
  it("is restricted by default and whenever any condition is missing", () => {
    expect(librarianOpened({ ...open, access: "restricted" })).toBe(false);
    expect(librarianOpened({ ...open, access: undefined })).toBe(false);
    expect(librarianOpened({ ...open, license: "unknown" })).toBe(false);
    expect(librarianOpened({ ...open, license: null })).toBe(false);
    expect(librarianOpened({ ...open, access_consent_at: null })).toBe(false);
    expect(librarianOpened({ ...open, is_published: false })).toBe(false);
    expect(librarianOpened({ ...open, has_file: false })).toBe(false);
    expect(librarianOpened({ ...open, has_file: null })).toBe(false);
    expect(librarianOpened({ ...open, has_file: undefined })).toBe(false);
  });
  it("an admin block closes the public door too", () => {
    expect(librarianOpened({ ...open, download_override: "block" })).toBe(false);
  });
  it("all-rights-reserved with consent is still a recorded licence", () => {
    expect(librarianOpened({ ...open, license: "all_rights_reserved" })).toBe(true);
  });
});

describe("thesisIsOpenAccess", () => {
  it("is false for every thesis: a reader signs in to read a PDF", () => {
    expect(librarianOpened(open)).toBe(true);
    expect(thesisIsOpenAccess(open)).toBe(false);
  });
});

describe("thesisFulltextPath", () => {
  it("sits in the abstract page's directory, per locale", () => {
    expect(thesisFulltextPath("my-thesis", "en")).toBe("/theses/my-thesis/fulltext.pdf");
    expect(thesisFulltextPath("my-thesis", "km")).toBe("/km/theses/my-thesis/fulltext.pdf");
  });
});
