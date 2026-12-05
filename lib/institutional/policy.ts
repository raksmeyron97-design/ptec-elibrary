// lib/institutional/policy.ts
// The fixed numbers and names of Institutional Book Access. Pure, no imports,
// so the identity reader, the standing decision and their tests share one copy.

/**
 * The Google Workspace domains whose accounts are PTEC identities. Compared
 * EXACTLY (lower-cased) against Google's `hd` claim — never as a suffix, so
 * `evilptec.edu.kh` and `x.ptec.edu.kh` are not PTEC. Deliberately a constant
 * rather than an environment variable: widening who counts as PTEC is a code
 * change with a review, not a setting.
 */
export const WORKSPACE_DOMAINS: readonly string[] = ["ptec.edu.kh"];

/**
 * The issuers a Google ID token may carry. go-oidc accepts the scheme-less
 * form for Google too; GoTrue's userinfo fallback writes its endpoint URL
 * instead, and never sets `hd`, so that path is not on this list and fails
 * closed.
 */
export const GOOGLE_ISSUERS: readonly string[] = ["https://accounts.google.com", "accounts.google.com"];

/** A Workspace identity must have signed in with Google within this many days (owner decision Q-F, 2026-12-03). */
export const IDENTITY_REVERIFY_DAYS = 180;

/** The default term of an approved STUDENT membership, applied by the approve action (Phase 3; Q-F). */
export const STUDENT_TERM_DAYS = 365;

export const MEMBERSHIP_TYPES = ["student", "staff", "other"] as const;
export type MembershipType = (typeof MEMBERSHIP_TYPES)[number];

export function isMembershipType(value: unknown): value is MembershipType {
  return typeof value === "string" && (MEMBERSHIP_TYPES as readonly string[]).includes(value);
}

export const DAY_MS = 24 * 60 * 60 * 1000;
