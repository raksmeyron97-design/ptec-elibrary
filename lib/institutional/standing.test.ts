import { describe, it, expect } from "vitest";
import { membershipGrantsAccess, resolveStanding, withinReverifyWindow, type MembershipRow } from "./standing";
import type { IdentityReading } from "./identity";
import { DAY_MS, IDENTITY_REVERIFY_DAYS } from "./policy";

/**
 * Layer B for the reader: where one person stands. Expiry and re-verification
 * are DERIVED here on every read (0179: "expired" is not a status), and every
 * state that is not `active` must refuse access.
 */

const now = new Date("2026-12-05T10:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * DAY_MS);
const verified: IdentityReading = { state: "verified", identity: { sub: "sub-1", domain: "ptec.edu.kh", email: "a@ptec.edu.kh" } };
const gmail: IdentityReading = { state: "none", reason: "not_workspace" };

function row(over: Partial<MembershipRow> = {}): MembershipRow {
  return {
    google_sub: "sub-1",
    status: "active",
    requested_type: "student",
    membership_type: "student",
    valid_until: "2027-06-30T00:00:00Z",
    identity_verified_at: daysAgo(10).toISOString(),
    created_at: "2026-11-01T00:00:00Z",
    ...over,
  };
}

const standing = (identity: IdentityReading, googleSignIn: Date | null, r: MembershipRow | null) =>
  resolveStanding({ identity, googleSignIn, row: r, now });

describe("resolveStanding — no membership row", () => {
  it("not a Workspace identity: says why, offers no request", () => {
    expect(standing(gmail, daysAgo(1), null)).toEqual({ kind: "not_workspace", reason: "not_workspace" });
  });

  it("verified identity and a Google sign-in this session within the window: may request", () => {
    expect(standing(verified, daysAgo(1), null)).toEqual({ kind: "can_request" });
  });

  it("verified identity but this session was not a Google sign-in (password): sign in with Google first", () => {
    expect(standing(verified, null, null)).toEqual({ kind: "google_sign_in_required" });
  });

  it("a Google sign-in older than the window does not count", () => {
    expect(standing(verified, daysAgo(IDENTITY_REVERIFY_DAYS + 1), null)).toEqual({ kind: "google_sign_in_required" });
  });
});

describe("resolveStanding — with a row", () => {
  it("pending carries what was asked for and when", () => {
    expect(standing(verified, null, row({ status: "pending", membership_type: null, valid_until: null }))).toEqual({
      kind: "pending", requestedType: "student", requestedAt: "2026-11-01T00:00:00Z",
    });
  });

  it("active, in date, recently verified", () => {
    expect(standing(verified, null, row())).toEqual({ kind: "active", type: "student", validUntil: "2027-06-30T00:00:00Z" });
  });

  it("an open-ended staff membership is active", () => {
    expect(standing(verified, null, row({ membership_type: "staff", valid_until: null }))).toEqual({ kind: "active", type: "staff", validUntil: null });
  });

  it("expiry is derived at the exact second", () => {
    const at = now.toISOString();
    expect(standing(verified, null, row({ valid_until: at })).kind).toBe("expired");
    expect(standing(verified, null, row({ valid_until: new Date(now.getTime() + 1000).toISOString() })).kind).toBe("active");
  });

  it("an unreadable expiry is never treated as open-ended", () => {
    expect(standing(verified, null, row({ valid_until: "not a date" })).kind).toBe("unknown");
  });

  it("re-verification: the recorded proof older than 180 days asks for a Google sign-in", () => {
    const stale = row({ identity_verified_at: daysAgo(IDENTITY_REVERIFY_DAYS + 1).toISOString() });
    expect(standing(verified, null, stale)).toEqual({ kind: "reverify", type: "student", validUntil: "2027-06-30T00:00:00Z" });
  });

  it("re-verification: this session's own Google sign-in is a fresh proof", () => {
    const stale = row({ identity_verified_at: daysAgo(400).toISOString() });
    expect(standing(verified, daysAgo(2), stale).kind).toBe("active");
  });

  it("the window boundary is inclusive", () => {
    expect(withinReverifyWindow(daysAgo(IDENTITY_REVERIFY_DAYS).getTime(), now)).toBe(true);
    expect(withinReverifyWindow(daysAgo(IDENTITY_REVERIFY_DAYS).getTime() - 1, now)).toBe(false);
    expect(withinReverifyWindow(null, now)).toBe(false);
  });

  it("suspended and rejected say only their name, whatever the identity", () => {
    expect(standing(gmail, null, row({ status: "suspended" }))).toEqual({ kind: "suspended" });
    expect(standing(verified, daysAgo(1), row({ status: "rejected", membership_type: null }))).toEqual({ kind: "rejected" });
  });

  it("a row for a DIFFERENT Google identity is not evidence about this account", () => {
    const other: IdentityReading = { state: "verified", identity: { sub: "sub-2", domain: "ptec.edu.kh", email: "a@ptec.edu.kh" } };
    expect(standing(other, daysAgo(1), row())).toEqual({ kind: "identity_mismatch" });
  });

  it("a row whose account no longer carries a verified identity is a mismatch, never active", () => {
    expect(standing(gmail, daysAgo(1), row())).toEqual({ kind: "identity_mismatch" });
  });

  it("an unknown status, or an active row with no type, is a refusal", () => {
    expect(standing(verified, null, row({ status: "expired" })).kind).toBe("unknown");
    expect(standing(verified, null, row({ membership_type: null })).kind).toBe("unknown");
    expect(standing(verified, null, row({ membership_type: "teacher" })).kind).toBe("unknown");
  });
});

describe("membershipGrantsAccess", () => {
  it("only `active` grants — every other standing refuses", () => {
    const cases = [
      standing(gmail, null, null),
      standing(verified, null, null),
      standing(verified, daysAgo(1), null),
      standing(verified, null, row({ status: "pending" })),
      standing(verified, null, row({ valid_until: daysAgo(1).toISOString() })),
      standing(verified, null, row({ identity_verified_at: daysAgo(365).toISOString() })),
      standing(verified, null, row({ status: "suspended" })),
      standing(verified, null, row({ status: "rejected" })),
      standing(gmail, null, row()),
      standing(verified, null, row({ status: "bogus" })),
    ];
    for (const s of cases) expect(membershipGrantsAccess(s), s.kind).toBe(false);
    expect(membershipGrantsAccess(standing(verified, null, row()))).toBe(true);
  });
});
