// lib/rate-limit.ts
// Distributed sliding-window rate limiter backed by Supabase Postgres.
// State is shared across serverless instances and survives cold starts.
//
// Defense-in-depth: the DB is the primary limiter, but it must not be a single
// point of failure for abuse control. Every call carries a failure mode that
// says what happens when the DB check itself errors:
//
//   "emergency" (default) — fall back to an in-memory sliding window with the
//        same limit. Per-instance (serverless instances count separately), so
//        it undercounts across a fleet — but a DB outage no longer removes all
//        limits at once. Legitimate traffic under the limit is unaffected.
//   "closed" — deny. For operations where serving without a limit check is
//        worse than failing (nothing in this app currently requires it, but
//        destructive admin surfaces may opt in).
//   "open" — allow. Only for public, low-risk reads where availability
//        explicitly outranks abuse control. Must be chosen deliberately.
//
// A degraded-limiter security event is emitted (throttled to one per minute
// per process) so the outage is visible in the alert stream, not just stderr.
//
// ── Blocked clients (plan 2.4, migration 0189) ───────────────────────────────
// A caller that passes `client` also asks whether an administrator has blocked
// it. The question travels INSIDE the rate-limit call
// (check_rate_limit_and_block), so it costs no extra round trip on any request,
// needs no cache, and takes effect on the next request everywhere at once. A
// block is a restriction, not a safety net: if the database cannot answer,
// nobody is treated as blocked and the emergency limiter above still applies.

import "server-only";
import { createClient } from "@supabase/supabase-js";
import { logSecurityEvent } from "@/lib/security-log";
import { serverSupabaseUrl } from "@/lib/supabase/origin";
import { clientIp } from "@/lib/client-ip";
import { blockHitLogSeconds, clientBlockingEnabled } from "@/lib/security/config";
import { hashIp } from "@/lib/security/client-hash";
import { isBlockAllowlisted } from "@/lib/security/block-allowlist";
import { recordBlockHit, type HitState } from "@/lib/security/block-policy";
import { isVerifiedGoogleCrawler } from "@/lib/security/crawler";
import { requestSignals, type HeaderReader } from "@/lib/security/request-signals";

export type RateLimitFailMode = "open" | "emergency" | "closed";

// Use the service-role client directly (no Next.js cookies needed here —
// rate-limit checks happen in API routes, not Server Components).
function getServiceClient() {
  return createClient(
    serverSupabaseUrl(),
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

// ── In-memory emergency fallback ─────────────────────────────────────────────
// Sliding window per key. Bounded so a spray of unique keys during an outage
// can't exhaust memory; clearing on overflow briefly resets counts, which is
// acceptable for a degraded-mode limiter.
const EMERGENCY_MAX_KEYS = 50_000;
const emergencyBuckets = new Map<string, number[]>();

/** Exported for tests only. */
export function _resetEmergencyLimiter(): void {
  emergencyBuckets.clear();
}

function emergencyAllow(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  let hits = emergencyBuckets.get(key);
  if (!hits) {
    if (emergencyBuckets.size >= EMERGENCY_MAX_KEYS) emergencyBuckets.clear();
    hits = [];
    emergencyBuckets.set(key, hits);
  }
  while (hits.length > 0 && hits[0] <= cutoff) hits.shift();
  if (hits.length >= limit) return false;
  hits.push(now);
  return true;
}

// One degraded-limiter event per process per minute — the outage itself will
// produce one line per request on stderr; the security stream gets a heartbeat.
let lastDegradedEventAt = 0;

function reportDegraded(detail: string): void {
  console.error("[rate-limit] DB error:", detail);
  const now = Date.now();
  if (now - lastDegradedEventAt >= 60_000) {
    lastDegradedEventAt = now;
    logSecurityEvent({
      type: "rate_limiter_degraded",
      where: "lib/rate-limit",
      detail,
    });
  }
}

// ── Blocked clients ──────────────────────────────────────────────────────────

/** Who is asking, for call sites where an administrator's block applies. */
export interface RateLimitClient {
  headers: HeaderReader;
  /** Route shape recorded on a block hit, e.g. `/api/books/[slug]/file`. */
  where: string;
}

export interface RateLimitResult {
  success: boolean;
  remaining: number;
  reset: number;
  /**
   * Set only when an administrator has blocked this client: when it ends, ISO.
   * Turn it into the response with `blockedResponse()`.
   */
  blockedUntil?: string;
}

// The app may be deployed ahead of migration 0189. Until the function exists
// every call would pay for a failed one first, so its absence is remembered
// for a while rather than rediscovered per request.
const MISSING_RECHECK_MS = 10 * 60_000;
let blockCheckMissingUntil = 0;

// On globalThis: webpack may give a route its own copy of this module, and a
// per-copy map would let one client log an event per copy.
const HITS_KEY = Symbol.for("ptec.security-block-hits");
function blockHits(): Map<string, HitState> {
  const g = globalThis as typeof globalThis & { [HITS_KEY]?: Map<string, HitState> };
  return (g[HITS_KEY] ??= new Map());
}

/** Exported for tests only. */
export function _resetBlockState(): void {
  blockCheckMissingUntil = 0;
  blockHits().clear();
}

/** The hash to look up, or null when a block can never apply to this caller. */
function blockableHash(ip: string): string | null {
  if (!clientBlockingEnabled() || Date.now() < blockCheckMissingUntil) return null;
  // Before hashing: a range cannot be matched against a hash.
  if (isBlockAllowlisted(ip)) return null;
  return hashIp(ip);
}

async function checkLimit(
  key: string,
  limit: number,
  windowMs: number,
  hash: string | null,
): Promise<{ allowed: boolean; blockedUntil: string | null; error: string | null }> {
  const supabase = getServiceClient();
  const args = { p_key: key, p_limit: limit, p_window_ms: windowMs };

  if (hash) {
    const { data, error } = await supabase.rpc("check_rate_limit_and_block", { ...args, p_client_hash: hash });
    if (!error) {
      const row = data as { allowed: boolean; blocked_until: string | null };
      return { allowed: row.allowed, blockedUntil: row.blocked_until, error: null };
    }
    if (error.code !== "PGRST202" && error.code !== "42883") {
      return { allowed: false, blockedUntil: null, error: error.message };
    }
    blockCheckMissingUntil = Date.now() + MISSING_RECHECK_MS;
    console.warn("[rate-limit] check_rate_limit_and_block is missing (migration 0189): blocks are not enforced");
  }

  const { data, error } = await supabase.rpc("check_rate_limit", args);
  return { allowed: data as boolean, blockedUntil: null, error: error ? error.message : null };
}

function logBlockHit(client: RateLimitClient, ip: string, hash: string): void {
  const hit = recordBlockHit(blockHits(), hash, Date.now(), blockHitLogSeconds() * 1000);
  if (!hit) return;
  logSecurityEvent({
    type: "security_block_hit",
    where: client.where,
    ip,
    ...requestSignals(client.headers),
    count: hit.count,
    detail: "refused by an administrator's temporary block",
  });
}

export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
  opts?: { failMode?: RateLimitFailMode; client?: RateLimitClient }
): Promise<RateLimitResult> {
  const failMode = opts?.failMode ?? "emergency";
  const client = opts?.client;
  const ip = client ? clientIp(client.headers) : "unknown";
  const hash = client ? blockableHash(ip) : null;

  let check = await checkLimit(key, limit, windowMs, hash);
  if (check.blockedUntil && client && hash) {
    // A verified search crawler is never blocked, whatever an administrator
    // clicked. Proving one takes DNS, so it is asked only about a client that
    // would otherwise be refused, and its answer is cached.
    if (await isVerifiedGoogleCrawler(ip, client.headers.get("user-agent"))) {
      check = await checkLimit(key, limit, windowMs, null);
    } else {
      logBlockHit(client, ip, hash);
      return {
        success: false,
        remaining: 0,
        reset: Date.parse(check.blockedUntil),
        blockedUntil: check.blockedUntil,
      };
    }
  }

  if (check.error !== null) {
    reportDegraded(check.error);
    if (failMode === "closed") {
      return { success: false, remaining: 0, reset: Date.now() + windowMs };
    }
    if (failMode === "open") {
      return { success: true, remaining: limit, reset: Date.now() + windowMs };
    }
    // "emergency": enforce the same policy from process memory.
    const allowed = emergencyAllow(key, limit, windowMs);
    return {
      success: allowed,
      remaining: allowed ? 1 : 0,
      reset: Date.now() + windowMs,
    };
  }

  return {
    success: check.allowed,
    remaining: check.allowed ? 1 : 0,
    reset: Date.now() + windowMs,
  };
}
