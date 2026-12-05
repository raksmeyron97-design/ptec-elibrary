// lib/institutional/standing.ts
// Where one reader stands with PTEC institutional membership, as a pure
// function of three facts read fresh for the request: their Workspace
// identity (identity.ts), when this session's Google sign-in happened, and
// their membership row (0179). Nothing here is stored — `expired` and "sign in
// with Google again" are derived on every read, so neither can disagree with
// the clock (the 0179 rule).
//
// `membershipGrantsAccess()` is the ONE answer later phases ask ("may this
// reader be treated as an active member right now?"); every other kind is a
// reason to say no, carried so the reader can be told which.

import { DAY_MS, IDENTITY_REVERIFY_DAYS, isMembershipType, type MembershipType } from "./policy";
import type { IdentityReading, IdentityRefusal } from "./identity";

/** The columns of `institutional_memberships` a decision needs — never the internal note or the decider. */
export type MembershipRow = {
  google_sub: string;
  status: string;
  requested_type: string | null;
  membership_type: string | null;
  valid_until: string | null;
  identity_verified_at: string;
  created_at: string;
};

export type Standing =
  /** No PTEC Workspace identity on this account, and no membership. */
  | { kind: "not_workspace"; reason: IdentityRefusal }
  /** A PTEC identity, but this session was not a Google sign-in within the window — sign in with Google to continue. */
  | { kind: "google_sign_in_required" }
  /** A freshly verified PTEC identity with no membership yet. */
  | { kind: "can_request" }
  | { kind: "pending"; requestedType: MembershipType | null; requestedAt: string }
  | { kind: "active"; type: MembershipType; validUntil: string | null }
  | { kind: "expired"; type: MembershipType; validUntil: string }
  /** Approved and in date, but Google has not signed this identity in within the window. */
  | { kind: "reverify"; type: MembershipType; validUntil: string | null }
  | { kind: "suspended" }
  | { kind: "rejected" }
  /** A membership exists, but not for the Workspace identity this account now carries. */
  | { kind: "identity_mismatch" }
  /** A row this code cannot read (a status 0179 does not allow, an active row with no type, an unreadable date). */
  | { kind: "unknown" };

export type StandingKind = Standing["kind"];

function time(value: string | null | undefined): number | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : null;
}

/** True when `at` is within the re-verification window ending `now` (inclusive at the boundary). */
export function withinReverifyWindow(at: number | null, now: Date): boolean {
  if (at === null) return false;
  const age = now.getTime() - at;
  return age <= IDENTITY_REVERIFY_DAYS * DAY_MS;
}

/**
 * The reader's standing.
 *
 * @param identity     readWorkspaceIdentity(user.identities)
 * @param googleSignIn googleSignInAt(claims.amr) — when THIS session's Google sign-in happened, or null
 * @param row          their membership row, or null when they have none
 */
export function resolveStanding(input: {
  identity: IdentityReading;
  googleSignIn: Date | null;
  row: MembershipRow | null;
  now: Date;
}): Standing {
  const { identity, googleSignIn, row, now } = input;
  const sessionProof = identity.state === "verified" && googleSignIn ? googleSignIn.getTime() : null;

  if (!row) {
    if (identity.state !== "verified") return { kind: "not_workspace", reason: identity.reason };
    return withinReverifyWindow(sessionProof, now) ? { kind: "can_request" } : { kind: "google_sign_in_required" };
  }

  // A decision against the reader stands whatever their identity now says,
  // and says nothing more than its name (the internal note never leaves).
  if (row.status === "suspended") return { kind: "suspended" };
  if (row.status === "rejected") return { kind: "rejected" };

  // The membership belongs to ONE Google identity. If this account no longer
  // carries a verified PTEC identity, or carries a different one, the row is
  // not evidence about the person signed in now.
  if (identity.state !== "verified" || identity.identity.sub !== row.google_sub) {
    return { kind: "identity_mismatch" };
  }

  if (row.status === "pending") {
    return {
      kind: "pending",
      requestedType: isMembershipType(row.requested_type) ? row.requested_type : null,
      requestedAt: row.created_at,
    };
  }

  if (row.status === "active" && isMembershipType(row.membership_type)) {
    const type = row.membership_type;
    const until = time(row.valid_until);
    if (row.valid_until && until === null) return { kind: "unknown" }; // unreadable expiry: never treat as open-ended
    if (until !== null && until <= now.getTime()) return { kind: "expired", type, validUntil: row.valid_until! };
    // The newer of the two proofs: the one recorded at a sign-in, or this session's.
    const recorded = time(row.identity_verified_at);
    const lastProof = Math.max(recorded ?? -Infinity, sessionProof ?? -Infinity);
    if (!withinReverifyWindow(Number.isFinite(lastProof) ? lastProof : null, now)) {
      return { kind: "reverify", type, validUntil: row.valid_until };
    }
    return { kind: "active", type, validUntil: row.valid_until };
  }

  // A status 0179's check does not allow, or an active row with no type: an
  // unknown state is a refusal, never a grant.
  return { kind: "unknown" };
}

/** The one question later phases ask: is this reader an active member right now? */
export function membershipGrantsAccess(standing: Standing): standing is Extract<Standing, { kind: "active" }> {
  return standing.kind === "active";
}
