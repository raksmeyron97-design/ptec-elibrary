import { anonymousSessionHash } from "@/lib/search/analytics";

/**
 * Daily-rotating keyed hash of the client IP — the same scheme 0087/0090/0094
 * already use, so the privacy contract is one contract. A visitor's events
 * group within a day and cannot be correlated across days; no raw address is
 * ever written. Returns null when no secret is configured, in which case the
 * event is stored without any client correlation rather than with something
 * reversible.
 *
 * In a module of its own because two callers must agree on it exactly: the
 * sink that records a client, and the rate limiter that refuses a blocked one.
 * A block keyed on a different hash would match nobody.
 */
export function hashIp(ip: string | undefined, now: Date = new Date()): string | null {
  if (!ip || ip === "unknown") return null;
  return anonymousSessionHash(ip, "", process.env.SUPABASE_SERVICE_ROLE_KEY, now);
}

/** When today's hashes stop matching: the next 00:00 UTC (07:00 Phnom Penh). */
export function endOfHashDay(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

/** The start of the current hash day. Older hashes identify nobody today. */
export function startOfHashDay(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}
