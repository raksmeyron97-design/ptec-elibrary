/**
 * The attacker summary — what an operator needs to tell "one bot" from
 * "distributed" at a glance, computed from events already stored.
 *
 * PURE: no DB, no env reads beyond what the caller passes. Used by the
 * detector (to compute), by `incidents.ts` (to persist on the incident's
 * metadata), by the Telegram formatter and by the incident page (to render).
 *
 * ── Privacy (docs/PRIVACY-DATA-INVENTORY.md) ────────────────────────────────
 * Every field is either a count, a share, a label from a closed list, a
 * validated two-character country code, or a client HANDLE — `#` plus four
 * characters of the daily-rotating `ip_hash`. No address, no raw User-Agent,
 * no query. {@link readProfile} re-validates every field on the way back out
 * of jsonb, so a malformed or tampered row renders as nothing rather than as
 * whatever it contains.
 */

import {
  clientHandle,
  normalizeCountry,
  readUaFamily,
  type EventResult,
  type UaFamily,
} from "./model";

export type AttackPattern = "concentrated" | "several" | "distributed" | "unknown";

export interface AttackerProfile {
  /** Distinct daily client hashes among the evidence. */
  distinctClients: number;
  /** Share (0–1) of attributed events from the busiest client, or null. */
  topClientShare: number | null;
  /** `#a3f9` — the busiest client's handle, or null. */
  topClientHandle: string | null;
  peakPerMinute: number;
  avgPerMinute: number;
  /** Busiest families first, at most four. */
  uaFamilies: { label: UaFamily; share: number }[];
  /** Busiest countries first, at most four; empty when none were captured. */
  countries: { code: string; share: number }[];
  pattern: AttackPattern;
  /** Share (0–1) of the evidence that was refused (`result = blocked`). */
  refusedShare: number;
}

export interface ProfileEvent {
  ipHash: string | null;
  count: number;
  result: EventResult;
  occurredAt: number;
  metadata: Record<string, unknown>;
}

const TOP_N = 4;

function share(part: number, total: number): number {
  return total > 0 ? part / total : 0;
}

function top<K>(counts: Map<K, number>, total: number): { key: K; share: number }[] {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP_N)
    .map(([key, n]) => ({ key, share: share(n, total) }));
}

/**
 * Summarize the clients behind a set of events.
 *
 * `distributedThreshold` comes from `DISTRIBUTED_CLIENT_THRESHOLD`; it is a
 * parameter so this stays pure. `refusedShare` may be supplied by a detector
 * that measured it over a wider set (every event from the storm's clients,
 * not only the ones that tripped the limiter).
 */
export function computeProfile(
  events: ProfileEvent[],
  opts: { distributedThreshold: number; refusedShare?: number },
): AttackerProfile {
  let total = 0;
  let refused = 0;
  let attributed = 0;
  let firstSeen = Infinity;
  let lastSeen = -Infinity;
  const perClient = new Map<string, number>();
  const perMinute = new Map<number, number>();
  const perFamily = new Map<UaFamily, number>();
  const perCountry = new Map<string, number>();
  let withFamily = 0;
  let withCountry = 0;

  for (const e of events) {
    const n = Math.max(1, e.count);
    total += n;
    if (e.result === "blocked") refused += n;
    if (e.occurredAt < firstSeen) firstSeen = e.occurredAt;
    if (e.occurredAt > lastSeen) lastSeen = e.occurredAt;
    const minute = Math.floor(e.occurredAt / 60_000);
    perMinute.set(minute, (perMinute.get(minute) ?? 0) + n);
    if (e.ipHash) {
      attributed += n;
      perClient.set(e.ipHash, (perClient.get(e.ipHash) ?? 0) + n);
    }
    if (e.metadata?.uaFamily !== undefined) {
      const family = readUaFamily(e.metadata.uaFamily);
      perFamily.set(family, (perFamily.get(family) ?? 0) + n);
      withFamily += n;
    }
    const country = normalizeCountry(typeof e.metadata?.country === "string" ? e.metadata.country : null);
    if (country) {
      perCountry.set(country, (perCountry.get(country) ?? 0) + n);
      withCountry += n;
    }
  }

  const busiest = top(perClient, attributed)[0];
  const spanMinutes = Number.isFinite(firstSeen) ? Math.max(1, (lastSeen - firstSeen) / 60_000) : 1;
  const distinctClients = perClient.size;

  let pattern: AttackPattern = "unknown";
  if (distinctClients >= opts.distributedThreshold) pattern = "distributed";
  else if (busiest && busiest.share >= 0.5) pattern = "concentrated";
  else if (distinctClients > 0) pattern = "several";

  return {
    distinctClients,
    topClientShare: busiest ? busiest.share : null,
    topClientHandle: busiest ? clientHandle(busiest.key) : null,
    peakPerMinute: Math.max(0, ...perMinute.values()),
    avgPerMinute: total / spanMinutes,
    uaFamilies: top(perFamily, withFamily).map(({ key, share: s }) => ({ label: key, share: s })),
    countries: top(perCountry, withCountry).map(({ key, share: s }) => ({ code: key, share: s })),
    pattern,
    refusedShare: opts.refusedShare ?? share(refused, total),
  };
}

// ── Reading back from jsonb ─────────────────────────────────────────────────

function num(value: unknown, max = Number.MAX_SAFE_INTEGER): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max ? value : null;
}

const PATTERNS: readonly AttackPattern[] = ["concentrated", "several", "distributed", "unknown"];

/**
 * Validate a profile read from an incident's metadata. Anything that does not
 * have exactly the expected shape is dropped field by field; a value that is
 * not an object at all yields null.
 */
export function readProfile(value: unknown): AttackerProfile | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const distinctClients = num(v.distinctClients);
  if (distinctClients === null) return null;

  const handle =
    typeof v.topClientHandle === "string" && /^#[0-9a-f]{4}$/.test(v.topClientHandle)
      ? v.topClientHandle
      : null;

  const families = Array.isArray(v.uaFamilies)
    ? v.uaFamilies
        .map((f) => {
          const s = num((f as Record<string, unknown>)?.share, 1);
          return s === null ? null : { label: readUaFamily((f as Record<string, unknown>).label), share: s };
        })
        .filter((f): f is { label: UaFamily; share: number } => f !== null)
        .slice(0, TOP_N)
    : [];

  const countries = Array.isArray(v.countries)
    ? v.countries
        .map((c) => {
          const code = normalizeCountry(
            typeof (c as Record<string, unknown>)?.code === "string" ? ((c as Record<string, unknown>).code as string) : null,
          );
          const s = num((c as Record<string, unknown>)?.share, 1);
          return code && s !== null ? { code, share: s } : null;
        })
        .filter((c): c is { code: string; share: number } => c !== null)
        .slice(0, TOP_N)
    : [];

  return {
    distinctClients: Math.floor(distinctClients),
    topClientShare: num(v.topClientShare, 1),
    topClientHandle: handle,
    peakPerMinute: num(v.peakPerMinute) ?? 0,
    avgPerMinute: num(v.avgPerMinute) ?? 0,
    uaFamilies: families,
    countries,
    pattern: PATTERNS.includes(v.pattern as AttackPattern) ? (v.pattern as AttackPattern) : "unknown",
    refusedShare: num(v.refusedShare, 1) ?? 0,
  };
}
