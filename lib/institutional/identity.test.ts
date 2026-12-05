import { describe, it, expect } from "vitest";
import { googleSignInAt, readWorkspaceIdentity, type IdentityInput } from "./identity";

/**
 * Layer A of Institutional Book Access: "is this a verified PTEC Workspace
 * identity?". The fixtures are shaped exactly as GoTrue v2.195.0 writes
 * `auth.identities` for a Google sign-in through a verified ID token
 * (provider/oidc.go parseGoogleIDToken + api/external.go), so a change in that
 * shape is a failing test here rather than a silent refusal in production.
 */

function google(data: Record<string, unknown> = {}, id: string | null = "109876543210"): IdentityInput {
  return {
    provider: "google",
    id,
    identity_data: {
      iss: "https://accounts.google.com",
      sub: "109876543210",
      provider_id: "109876543210",
      email: "ron.raksmey@ptec.edu.kh",
      email_verified: true,
      custom_claims: { hd: "ptec.edu.kh" },
      name: "Ron Raksmey",
      full_name: "Ron Raksmey",
      picture: "https://lh3.googleusercontent.com/a/x",
      ...data,
    },
  };
}

const emailIdentity: IdentityInput = {
  provider: "email",
  id: "a7c0-uuid",
  identity_data: { sub: "a7c0-uuid", email: "ron.raksmey@ptec.edu.kh", email_verified: true },
};

describe("readWorkspaceIdentity", () => {
  it("accepts a verified PTEC Workspace identity, keyed by Google's sub", () => {
    expect(readWorkspaceIdentity([google()])).toEqual({
      state: "verified",
      identity: { sub: "109876543210", domain: "ptec.edu.kh", email: "ron.raksmey@ptec.edu.kh" },
    });
  });

  it("anonymous / no identities at all", () => {
    expect(readWorkspaceIdentity(undefined)).toEqual({ state: "none", reason: "no_google_identity" });
    expect(readWorkspaceIdentity([])).toEqual({ state: "none", reason: "no_google_identity" });
  });

  it("an @ptec.edu.kh address with no Google identity (an invited password account) is NOT a Workspace identity", () => {
    expect(readWorkspaceIdentity([emailIdentity])).toEqual({ state: "none", reason: "no_google_identity" });
  });

  it("personal Gmail has no hd", () => {
    const gmail = google({ email: "someone@gmail.com", custom_claims: undefined });
    expect(readWorkspaceIdentity([gmail])).toEqual({ state: "none", reason: "not_workspace" });
  });

  it("the email suffix proves nothing: a ptec address without hd is refused", () => {
    expect(readWorkspaceIdentity([google({ custom_claims: {} })])).toEqual({ state: "none", reason: "not_workspace" });
    expect(readWorkspaceIdentity([google({ custom_claims: { hd: "" } })])).toEqual({ state: "none", reason: "not_workspace" });
  });

  it("another Workspace's hd is refused — matched exactly, never as a suffix", () => {
    for (const hd of ["gmail.com", "evilptec.edu.kh", "sub.ptec.edu.kh", "ptec.edu.kh.evil.com", "edu.kh"]) {
      expect(readWorkspaceIdentity([google({ custom_claims: { hd } })]), hd).toEqual({ state: "none", reason: "domain_not_allowed" });
    }
  });

  it("hd is compared case-insensitively and stored lower-case", () => {
    const r = readWorkspaceIdentity([google({ custom_claims: { hd: "PTEC.EDU.KH" } })]);
    expect(r.state === "verified" && r.identity.domain).toBe("ptec.edu.kh");
  });

  it("an unverified email is refused, and only the boolean true counts", () => {
    for (const v of [false, "true", 1, null, undefined]) {
      expect(readWorkspaceIdentity([google({ email_verified: v })]), String(v)).toEqual({ state: "none", reason: "email_unverified" });
    }
  });

  it("GoTrue's userinfo fallback (no ID token) carries a different iss and no hd — refused", () => {
    const fallback = google({ iss: "https://www.googleapis.com/userinfo/v2/me", custom_claims: undefined });
    expect(readWorkspaceIdentity([fallback])).toEqual({ state: "none", reason: "untrusted_issuer" });
  });

  it("only Google's issuers are trusted, with or without the scheme", () => {
    expect(readWorkspaceIdentity([google({ iss: "accounts.google.com" })]).state).toBe("verified");
    expect(readWorkspaceIdentity([google({ iss: "https://evil.example" })])).toEqual({ state: "none", reason: "untrusted_issuer" });
    expect(readWorkspaceIdentity([google({ iss: undefined })])).toEqual({ state: "none", reason: "untrusted_issuer" });
  });

  it("a provider id that disagrees with the token's sub is malformed", () => {
    expect(readWorkspaceIdentity([google({}, "different")])).toEqual({ state: "none", reason: "malformed" });
    expect(readWorkspaceIdentity([google({ sub: "" })])).toEqual({ state: "none", reason: "malformed" });
    expect(readWorkspaceIdentity([{ provider: "google", id: "x", identity_data: null }])).toEqual({ state: "none", reason: "malformed" });
  });

  it("a Google email change keeps the same sub — the identity is the sub, the email follows it", () => {
    const before = readWorkspaceIdentity([google()]);
    const after = readWorkspaceIdentity([google({ email: "Raksmey.Ron@PTEC.edu.kh" })]);
    expect(before.state === "verified" && after.state === "verified").toBe(true);
    if (before.state === "verified" && after.state === "verified") {
      expect(after.identity.sub).toBe(before.identity.sub);
      expect(after.identity.email).toBe("raksmey.ron@ptec.edu.kh");
    }
  });

  it("other providers never count, even when they carry an hd-shaped field", () => {
    const spoof: IdentityInput = { provider: "email", id: "u", identity_data: { ...google().identity_data } };
    expect(readWorkspaceIdentity([spoof])).toEqual({ state: "none", reason: "no_google_identity" });
  });

  it("a PTEC Google identity beside a password identity is still read", () => {
    expect(readWorkspaceIdentity([emailIdentity, google()]).state).toBe("verified");
  });

  it("two Google identities make the session's identity ambiguous — refused, never guessed", () => {
    const second = google({ sub: "222", provider_id: "222", email: "x@gmail.com", custom_claims: undefined }, "222");
    expect(readWorkspaceIdentity([google(), second])).toEqual({ state: "none", reason: "multiple_google_identities" });
  });

  it("takes identities only — a user object's user_metadata cannot reach it", () => {
    // What auth.updateUser({ data }) lets a reader write: it lives on the
    // user, not on an identity, and this function is never handed the user.
    const user = { identities: [emailIdentity], user_metadata: { custom_claims: { hd: "ptec.edu.kh" }, email_verified: true, iss: "https://accounts.google.com" } };
    expect(readWorkspaceIdentity(user.identities)).toEqual({ state: "none", reason: "no_google_identity" });
  });
});

describe("googleSignInAt", () => {
  const now = new Date("2026-12-05T10:00:00Z");
  const ts = (iso: string) => Math.floor(Date.parse(iso) / 1000);

  it("reads the oauth entry GoTrue stamps on a Google sign-in session", () => {
    const amr = [{ method: "oauth", timestamp: ts("2026-12-01T08:00:00Z") }];
    expect(googleSignInAt(amr, now)?.toISOString()).toBe("2026-12-01T08:00:00.000Z");
  });

  it("is null for a session that was not a Google sign-in", () => {
    expect(googleSignInAt([{ method: "password", timestamp: ts("2026-12-01T08:00:00Z") }], now)).toBeNull();
    expect(googleSignInAt([{ method: "otp", timestamp: ts("2026-12-01T08:00:00Z") }], now)).toBeNull();
    expect(googleSignInAt(undefined, now)).toBeNull();
    expect(googleSignInAt("oauth", now)).toBeNull();
  });

  it("a bare RFC 8176 string array carries no time and proves nothing", () => {
    expect(googleSignInAt(["oauth"], now)).toBeNull();
  });

  it("takes the most recent oauth entry, beside an MFA entry", () => {
    const amr = [
      { method: "totp", timestamp: ts("2026-12-04T00:00:00Z") },
      { method: "oauth", timestamp: ts("2026-11-01T00:00:00Z") },
      { method: "oauth", timestamp: ts("2026-12-02T00:00:00Z") },
    ];
    expect(googleSignInAt(amr, now)?.toISOString()).toBe("2026-12-02T00:00:00.000Z");
  });

  it("refuses a sign-in in the future, beyond a small clock skew", () => {
    expect(googleSignInAt([{ method: "oauth", timestamp: ts("2026-12-05T10:04:00Z") }], now)).not.toBeNull();
    expect(googleSignInAt([{ method: "oauth", timestamp: ts("2026-12-06T10:00:00Z") }], now)).toBeNull();
    expect(googleSignInAt([{ method: "oauth", timestamp: Number.NaN }], now)).toBeNull();
  });
});
