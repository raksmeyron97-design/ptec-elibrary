// The audience × file intersection (design §6), every cell, plus the values
// nobody should ever store. The one property everything rests on is checked
// last and exhaustively: the audience NEVER widens what the file policy
// allowed — no flag of resolveBookAccess() is true where
// resolveBookDownloadAccess() said false.

import { describe, expect, it } from "vitest";
import { resolveBookDownloadAccess } from "./access";
import {
  audienceDenialFor,
  audienceNotice,
  isRestrictedAudience,
  readBookAudience,
  resolveBookAccess,
  type AudienceViewer,
} from "./audience";
import type { Standing } from "@/lib/institutional/standing";

const FILE = "https://cdn.example/a.pdf";
const signedIn = (standing: Standing): AudienceViewer => ({ kind: "signed_in", standing });
const active = (type: "student" | "staff" | "other") => signedIn({ kind: "active", type, validUntil: null });
const ON = { enabled: true } as const;

describe("readBookAudience", () => {
  it("an absent value is public — no book can be restricted by a column that is not there", () => {
    expect(readBookAudience(undefined)).toBe("public");
    expect(readBookAudience(null)).toBe("public");
  });

  it("an unknown value is unrecognised, never public (the opposite of file_access, on purpose)", () => {
    for (const raw of ["", "PUBLIC", "ptec", "members", "everyone", 1, true]) {
      expect(readBookAudience(raw), String(raw)).toBe("unrecognised");
      expect(isRestrictedAudience(raw)).toBe(true);
    }
  });
});

describe("the §6 matrix", () => {
  it("public file, public audience: everything, exactly as before", () => {
    const a = resolveBookAccess({ file_access: "public", audience_scope: "public", fileUrl: FILE });
    expect(a).toMatchObject({ canReadOnline: true, canDownload: true, canSaveOffline: true, canAdvertiseFile: true, canQuoteText: true, membersOnly: false, audienceDenial: null, reason: null });
  });

  it("public file, members audience, active member: read online — and nothing else", () => {
    const a = resolveBookAccess({ file_access: "public", audience_scope: "ptec_members", fileUrl: FILE }, { viewer: active("student"), ...ON });
    expect(a).toMatchObject({
      canReadOnline: true, canServeBytes: true,
      canDownload: false, canSaveOffline: false, canAdvertiseFile: false, canQuoteText: false,
      reason: "members-only", audienceDenial: null,
    });
    expect(audienceNotice(a)).toBe("admitted");
  });

  it("public file, members audience, anyone else: metadata only", () => {
    const a = resolveBookAccess({ file_access: "public", audience_scope: "ptec_members", fileUrl: FILE }, { viewer: { kind: "anonymous" }, ...ON });
    expect(a).toMatchObject({ canReadOnline: false, canServeBytes: false, canDownload: false, audienceDenial: "authentication_required" });
  });

  it("read_online file, members audience, active member: read online", () => {
    const a = resolveBookAccess({ file_access: "read_online", audience_scope: "ptec_staff", fileUrl: FILE }, { viewer: active("staff"), ...ON });
    expect(a).toMatchObject({ canReadOnline: true, canDownload: false, reason: "members-only" });
  });

  it("catalogue_only is never unlocked by a membership — and the reason stays catalogue-only", () => {
    const a = resolveBookAccess({ file_access: "catalogue_only", audience_scope: "ptec_members", fileUrl: FILE }, { viewer: active("staff"), ...ON });
    expect(a).toMatchObject({ canReadOnline: false, canServeBytes: false, reason: "catalogue-only", audienceDenial: null, membersOnly: true });
    expect(audienceNotice(a)).toBeNull();
  });

  it("no file is no file, whatever the audience", () => {
    const a = resolveBookAccess({ audience_scope: "ptec_members", fileUrl: null }, { viewer: active("staff"), ...ON });
    expect(a).toMatchObject({ canReadOnline: false, reason: "no-file", audienceDenial: null });
  });
});

describe("who is admitted to which audience", () => {
  it.each([
    ["ptec_members", "student", true],
    ["ptec_members", "staff", true],
    ["ptec_members", "other", true],
    ["ptec_students", "student", true],
    ["ptec_students", "staff", false],
    ["ptec_students", "other", false],
    ["ptec_staff", "staff", true],
    ["ptec_staff", "student", false],
    ["ptec_staff", "other", false],
  ] as const)("%s admits an active %s member: %s", (audience, type, admitted) => {
    const a = resolveBookAccess({ audience_scope: audience, fileUrl: FILE }, { viewer: active(type), ...ON });
    expect(a.canReadOnline).toBe(admitted);
  });

  it("names the type a wrong-type member lacks", () => {
    expect(audienceDenialFor("ptec_students", active("staff"), true)).toBe("student_membership_required");
    expect(audienceDenialFor("ptec_staff", active("student"), true)).toBe("staff_membership_required");
  });

  it.each([
    [{ kind: "not_workspace", reason: "no_google_identity" }, "workspace_identity_required", "membership"],
    [{ kind: "google_sign_in_required" }, "google_sign_in_required", "membership"],
    [{ kind: "can_request" }, "membership_not_found", "membership"],
    [{ kind: "pending", requestedType: "student", requestedAt: "x" }, "membership_pending", "pending"],
    [{ kind: "expired", type: "student", validUntil: "x" }, "membership_expired", "inactive"],
    [{ kind: "reverify", type: "student", validUntil: null }, "identity_reverify_required", "reverify"],
    [{ kind: "suspended" }, "membership_suspended", "inactive"],
    [{ kind: "rejected" }, "membership_rejected", "inactive"],
    [{ kind: "identity_mismatch" }, "identity_mismatch", "inactive"],
    [{ kind: "unknown" }, "membership_unknown", "inactive"],
  ] as const)("standing %o is refused as %s", (standing, denial, notice) => {
    const a = resolveBookAccess({ audience_scope: "ptec_members", fileUrl: FILE }, { viewer: signedIn(standing as Standing), ...ON });
    expect(a.canReadOnline).toBe(false);
    expect(a.canServeBytes).toBe(false);
    expect(a.audienceDenial).toBe(denial);
    expect(audienceNotice(a)).toBe(notice);
  });

  it("an unreadable membership is its own refusal, never 'not a member'", () => {
    const a = resolveBookAccess({ audience_scope: "ptec_members", fileUrl: FILE }, { viewer: { kind: "unavailable" }, ...ON });
    expect(a.audienceDenial).toBe("membership_unavailable");
    expect(audienceNotice(a)).toBe("unavailable");
  });
});

describe("fail-closed defaults", () => {
  it("with the switch OFF a members-only book is closed to an active member too", () => {
    const a = resolveBookAccess({ audience_scope: "ptec_members", fileUrl: FILE }, { viewer: active("staff"), enabled: false });
    expect(a).toMatchObject({ canReadOnline: false, canServeBytes: false, audienceDenial: "institutional_access_off" });
  });

  it("omitting the viewer admits nobody (neutral) — forgetting it can only hide a file", () => {
    const a = resolveBookAccess({ audience_scope: "ptec_members", fileUrl: FILE }, ON);
    expect(a).toMatchObject({ canReadOnline: false, audienceDenial: "viewer_unknown" });
  });

  it("omitting the options entirely is also neutral and switched off", () => {
    expect(resolveBookAccess({ audience_scope: "ptec_students", fileUrl: FILE }).canReadOnline).toBe(false);
  });

  it("an unrecognised audience admits even an active member of every type", () => {
    for (const type of ["student", "staff", "other"] as const) {
      const a = resolveBookAccess({ audience_scope: "staff_and_friends", fileUrl: FILE }, { viewer: active(type), ...ON });
      expect(a).toMatchObject({ canReadOnline: false, audienceDenial: "audience_unrecognised", membersOnly: true });
    }
  });
});

describe("the audience never widens the file decision", () => {
  const FILE_ACCESS = [undefined, null, "public", "read_online", "catalogue_only", "bogus"];
  const ALLOW = [undefined, null, true, false];
  const FILES = [FILE, null];
  const AUDIENCES = [undefined, null, "public", "ptec_members", "ptec_students", "ptec_staff", "bogus"];
  const VIEWERS: AudienceViewer[] = [
    { kind: "neutral" },
    { kind: "anonymous" },
    { kind: "unavailable" },
    active("student"),
    active("staff"),
    active("other"),
    signedIn({ kind: "suspended" }),
  ];
  const FLAGS = ["canDownload", "canReadOnline", "canServeBytes", "canQuoteText", "canSaveOffline", "canAdvertiseFile"] as const;

  it("over every combination", () => {
    let checked = 0;
    for (const file_access of FILE_ACCESS)
      for (const allow_download of ALLOW)
        for (const fileUrl of FILES)
          for (const audience_scope of AUDIENCES)
            for (const viewer of VIEWERS)
              for (const enabled of [true, false]) {
                const input = { file_access, allow_download, fileUrl, audience_scope };
                const file = resolveBookDownloadAccess(input);
                const both = resolveBookAccess(input, { viewer, enabled });
                for (const flag of FLAGS) {
                  if (both[flag]) expect(file[flag], `${flag} widened for ${JSON.stringify({ input, viewer, enabled })}`).toBe(true);
                }
                // And a restricted book never offers what Q3 withholds, to anyone.
                if (both.membersOnly) {
                  expect(both.canDownload || both.canSaveOffline || both.canAdvertiseFile || both.canQuoteText).toBe(false);
                }
                checked++;
              }
    expect(checked).toBe(FILE_ACCESS.length * ALLOW.length * FILES.length * AUDIENCES.length * VIEWERS.length * 2);
  });

  it("a public audience returns the file decision unchanged", () => {
    for (const file_access of FILE_ACCESS)
      for (const allow_download of ALLOW) {
        const input = { file_access, allow_download, fileUrl: FILE };
        const { audience, membersOnly, audienceDenial, ...rest } = resolveBookAccess({ ...input, audience_scope: "public" });
        expect(rest).toEqual(resolveBookDownloadAccess(input));
        expect([audience, membersOnly, audienceDenial]).toEqual(["public", false, null]);
      }
  });
});
