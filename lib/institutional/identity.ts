// lib/institutional/identity.ts
// "Is this a verified Google Workspace identity belonging to PTEC?" — Layer A
// of Institutional Book Access, as a pure function of what GoTrue recorded.
//
// WHERE THE FACTS COME FROM (GoTrue v2.195.0, read from source):
//
//  * GoTrue verifies Google's ID token itself — signature, issuer, expiry and
//    an audience equal to PTEC's own Google client id (provider/google.go,
//    ParseIDToken; token_oidc.go for the id-token grant) — and stores the
//    claims in `auth.identities.identity_data`: `iss`, `sub`, `email`,
//    `email_verified` (always written) and, only when Google sent one,
//    `custom_claims.hd`. Personal Gmail carries no `hd`.
//  * `identity_data` is REPLACED on every Google sign-in, so it describes the
//    most recent one. Users cannot write that table.
//  * The same map is also copied into `user_metadata`, which the user CAN
//    rewrite with `auth.updateUser({ data })`. Nothing here reads it: the
//    input is the identities array alone, so a spoofed `user_metadata.hd`
//    cannot reach this function (pinned by identity-boundary.test.ts).
//
// WHEN THE IDENTITY WAS LAST PROVEN. Not `identities.last_sign_in_at`: GoTrue
// v2.195.0 writes that column back unchanged on a returning sign-in, so it is
// the identity's FIRST sign-in, forever. The clock is the session's own
// `amr` claim instead — GoTrue stamps `{ method: "oauth", timestamp }` on the
// session a Google sign-in creates, and a token refresh does not move it.
// Google is the only OAuth provider and manual identity linking is off
// (infra/supabase/docker-compose.yml, supabase/config.toml), so an `oauth`
// session IS a Google sign-in of this user's one Google identity.
//
// Every refusal fails CLOSED and names its reason.

import { GOOGLE_ISSUERS, WORKSPACE_DOMAINS } from "./policy";

/** One entry of `user.identities` as GoTrue's /user returns it (auth-js `UserIdentity`). */
export type IdentityInput = {
  provider?: string | null;
  /** GoTrue's provider_id — for Google, the `sub`. */
  id?: string | null;
  identity_data?: Record<string, unknown> | null;
};

export type WorkspaceIdentity = {
  /** Google's stable account id. The membership key — never the email. */
  sub: string;
  /** The verified `hd`, lower-cased. */
  domain: string;
  /** The Google account's address, lower-cased. Can change while `sub` stays. */
  email: string;
};

export type IdentityRefusal =
  | "no_google_identity"
  | "not_workspace"
  | "domain_not_allowed"
  | "email_unverified"
  | "untrusted_issuer"
  | "malformed"
  | "multiple_google_identities";

export type IdentityReading =
  | { state: "verified"; identity: WorkspaceIdentity }
  | { state: "none"; reason: IdentityRefusal };

const SUB_MAX = 255;

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Why ONE Google identity is or is not a PTEC Workspace identity. */
function readOne(identity: IdentityInput, domains: readonly string[]): IdentityReading {
  const data = identity.identity_data;
  if (!data || typeof data !== "object") return { state: "none", reason: "malformed" };

  const sub = str(data.sub);
  if (!sub || sub.length > SUB_MAX) return { state: "none", reason: "malformed" };
  // GoTrue keys the identity row by the sub; a disagreement means the row is
  // not what we think it is.
  if (identity.id != null && identity.id !== sub) return { state: "none", reason: "malformed" };

  const iss = str(data.iss);
  if (!iss || !GOOGLE_ISSUERS.includes(iss)) return { state: "none", reason: "untrusted_issuer" };

  // A strict boolean: the string "true" is not Google's answer.
  if (data.email_verified !== true) return { state: "none", reason: "email_unverified" };

  const claims = data.custom_claims;
  const hd = claims && typeof claims === "object" ? str((claims as Record<string, unknown>).hd) : null;
  if (!hd) return { state: "none", reason: "not_workspace" };
  const domain = hd.toLowerCase();
  if (!domains.includes(domain)) return { state: "none", reason: "domain_not_allowed" };

  const email = str(data.email)?.toLowerCase() ?? null;
  if (!email || email.length > 320 || email.indexOf("@") < 1) return { state: "none", reason: "malformed" };

  return { state: "verified", identity: { sub, domain, email } };
}

/**
 * Read the reader's PTEC Workspace identity from `user.identities` — the
 * array GoTrue's /user endpoint returned, fresh, for this request.
 *
 * Exactly one Google identity is expected (manual linking is off). Two would
 * make "the identity this session signed in with" ambiguous, so that is a
 * refusal too rather than a guess.
 */
export function readWorkspaceIdentity(
  identities: readonly IdentityInput[] | null | undefined,
  domains: readonly string[] = WORKSPACE_DOMAINS,
): IdentityReading {
  const google = (identities ?? []).filter((i) => i?.provider === "google");
  if (google.length === 0) return { state: "none", reason: "no_google_identity" };
  if (google.length > 1) return { state: "none", reason: "multiple_google_identities" };
  return readOne(google[0], domains);
}

/**
 * When the CURRENT session was created by a Google sign-in, or null when it
 * was not (password, magic link, email confirmation) or the claim is absent.
 *
 * `amr` comes from verified claims (`auth.getClaims()`), never from a decoded
 * cookie. GoTrue writes the detailed `{ method, timestamp }` form; a bare
 * string array (RFC 8176, only from a custom access-token hook) carries no
 * time and so proves nothing here.
 */
export function googleSignInAt(amr: unknown, now: Date): Date | null {
  if (!Array.isArray(amr)) return null;
  let latest: number | null = null;
  for (const entry of amr) {
    if (!entry || typeof entry !== "object") continue;
    const { method, timestamp } = entry as { method?: unknown; timestamp?: unknown };
    if (method !== "oauth" || typeof timestamp !== "number" || !Number.isFinite(timestamp)) continue;
    if (latest === null || timestamp > latest) latest = timestamp;
  }
  if (latest === null) return null;
  const at = new Date(latest * 1000);
  // A sign-in in the future is a clock or a forgery; it proves nothing.
  if (at.getTime() > now.getTime() + 5 * 60 * 1000) return null;
  return at;
}
