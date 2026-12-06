import { describe, expect, it } from "vitest";
import {
  OFFLINE_STATUS_MAX_IDS,
  offlineVerdicts,
  parseOfflineStatusIds,
  readOfflineVerdicts,
  type OfflineEligibilityRow,
} from "@/lib/books/offline-eligibility";
import { BOOK_AUDIENCE_VALUES, resolveBookAccess, NEUTRAL_VIEWER } from "@/lib/books/audience";
import { BOOK_FILE_ACCESS_VALUES } from "@/lib/books/access";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const FILE = "books/x/book.pdf";

const row = (over: Partial<OfflineEligibilityRow> = {}): OfflineEligibilityRow => ({
  id: A,
  file_access: "public",
  allow_download: true,
  audience_scope: "public",
  fileUrl: FILE,
  ...over,
});

describe("parseOfflineStatusIds", () => {
  it("accepts book ids, de-duplicated, order kept, case-folded", () => {
    expect(parseOfflineStatusIds(`${B},${A.toUpperCase()}, ${B}`)).toEqual([B, A]);
  });

  it("refuses the whole request when any id is not a book id — never a silently shorter check", () => {
    expect(parseOfflineStatusIds(`${A},foundations-of-education`)).toBeNull();
    expect(parseOfflineStatusIds(`${A},' or 1=1 --`)).toBeNull();
  });

  it("refuses nothing, and more than one device can hold", () => {
    expect(parseOfflineStatusIds(null)).toBeNull();
    expect(parseOfflineStatusIds("")).toBeNull();
    expect(parseOfflineStatusIds(" , ")).toBeNull();
    const many = Array.from({ length: OFFLINE_STATUS_MAX_IDS + 1 }, (_, i) =>
      `${String(i).padStart(8, "0")}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`);
    expect(parseOfflineStatusIds(many.slice(0, OFFLINE_STATUS_MAX_IDS).join(","))).toHaveLength(OFFLINE_STATUS_MAX_IDS);
    expect(parseOfflineStatusIds(many.join(","))).toBeNull();
  });
});

describe("offlineVerdicts — may this copy stay?", () => {
  it("keeps a public, downloadable book", () => {
    expect(offlineVerdicts([A], [row()])).toEqual([{ id: A, keep: true, reason: "allowed" }]);
  });

  it.each([
    ["ptec_members", "members-only"],
    ["ptec_students", "members-only"],
    ["ptec_staff", "members-only"],
    // An audience this code does not know is fail-closed, as everywhere else.
    ["ptec_alumni", "members-only"],
  ])("removes a %s book (%s), for everyone", (audience, reason) => {
    expect(offlineVerdicts([A], [row({ audience_scope: audience })])).toEqual([{ id: A, keep: false, reason }]);
  });

  it("removes a read-online-only book, whichever column says so", () => {
    expect(offlineVerdicts([A], [row({ file_access: "read_online" })])[0]).toMatchObject({ keep: false, reason: "read-online-only" });
    expect(offlineVerdicts([A], [row({ allow_download: false })])[0]).toMatchObject({ keep: false, reason: "read-online-only" });
  });

  it("removes a catalogue-only book and a book with no file", () => {
    expect(offlineVerdicts([A], [row({ file_access: "catalogue_only" })])[0]).toMatchObject({ keep: false, reason: "catalogue-only" });
    expect(offlineVerdicts([A], [row({ fileUrl: null })])[0]).toMatchObject({ keep: false, reason: "no-file" });
  });

  it("removes a book the library no longer publishes — absent from a SUCCESSFUL read", () => {
    expect(offlineVerdicts([A, B], [row()])).toEqual([
      { id: A, keep: true, reason: "allowed" },
      { id: B, keep: false, reason: "not-found" },
    ]);
  });

  it("reads a database without the policy columns as it reads every other surface: public", () => {
    expect(offlineVerdicts([A], [{ id: A, fileUrl: FILE }])[0]).toMatchObject({ keep: true });
  });

  it("keeps exactly when canSaveOffline does, for every file policy × audience (never wider)", () => {
    for (const fileAccess of [...BOOK_FILE_ACCESS_VALUES, null]) {
      for (const audience of [...BOOK_AUDIENCE_VALUES, null, "unknown"]) {
        for (const allow of [true, false, null]) {
          const r = row({ file_access: fileAccess, audience_scope: audience, allow_download: allow });
          const [verdict] = offlineVerdicts([A], [r]);
          const access = resolveBookAccess(
            { file_access: fileAccess, audience_scope: audience, allow_download: allow ?? undefined, fileUrl: FILE },
            { viewer: NEUTRAL_VIEWER, enabled: true },
          );
          expect(verdict.keep, `${fileAccess}/${audience}/${allow}`).toBe(access.canSaveOffline);
          if (audience !== null && audience !== "public") expect(verdict.keep).toBe(false);
        }
      }
    }
  });
});

describe("readOfflineVerdicts — the client deletes on this, so it trusts nothing", () => {
  it("reads a well-formed answer", () => {
    expect(readOfflineVerdicts({ books: [{ id: A, keep: false, reason: "members-only" }] })).toEqual([
      { id: A, keep: false, reason: "members-only" },
    ]);
  });

  it.each([
    ["no body", null],
    ["no list", { error: "Unavailable." }],
    ["a list of junk", { books: ["gone"] }],
    ["an unknown reason", { books: [{ id: A, keep: false, reason: "because" }] }],
    ["halves that disagree", { books: [{ id: A, keep: false, reason: "allowed" }] }],
    ["a string boolean", { books: [{ id: A, keep: "false", reason: "members-only" }] }],
  ])("refuses %s", (_label, body) => {
    expect(readOfflineVerdicts(body)).toBeNull();
  });
});
