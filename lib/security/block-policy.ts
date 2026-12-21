/**
 * The rules of a temporary client block (plan 2.4). PURE: no database, no
 * request, no secrets. `lib/security/blocks.ts` writes blocks and
 * `lib/rate-limit.ts` enforces them; both decide with this file.
 */

/** How long an operator may block a client. Anything else is refused. */
export const BLOCK_DURATIONS = [
  { id: "1h", label: "1 hour", minutes: 60 },
  { id: "6h", label: "6 hours", minutes: 360 },
  { id: "day", label: "Rest of the day (until 07:00)", minutes: null },
] as const;

export type BlockDuration = (typeof BLOCK_DURATIONS)[number]["id"];

export function readBlockDuration(value: unknown): BlockDuration | null {
  return BLOCK_DURATIONS.find((d) => d.id === value)?.id ?? null;
}

/**
 * When a block ends: the chosen duration, or the end of the hash day if that
 * comes first. The client's hash changes then, so a later expiry would be a
 * promise nothing keeps.
 */
export function blockExpiry(duration: BlockDuration, now: Date, endOfDay: Date): Date {
  const minutes = BLOCK_DURATIONS.find((d) => d.id === duration)?.minutes ?? null;
  if (minutes === null) return endOfDay;
  return new Date(Math.min(now.getTime() + minutes * 60_000, endOfDay.getTime()));
}

// ─────────────────────────────────────────────────────────────────────────────
// Block-hit events, bounded
// ─────────────────────────────────────────────────────────────────────────────

/** Clients tracked at once. Blocks are placed by hand, so this is never near full. */
const MAX_TRACKED = 1_000;

export interface HitState {
  loggedAt: number;
  unreported: number;
}

/**
 * Should this refused request produce an event, and for how many requests?
 *
 * The first hit is recorded straight away. After that a client produces at
 * most one event per window, carrying the number of hits since the last one:
 * a blocked script sends as many requests as it likes, and none of them may
 * buy it a database row each. Returns null when the hit is only counted.
 *
 * Hits after the last event of a client that goes quiet are never reported.
 * The alternative is a timer per client, for a number nobody acts on.
 */
export function recordBlockHit(
  hits: Map<string, HitState>,
  client: string,
  now: number,
  windowMs: number,
): { count: number } | null {
  const state = hits.get(client);
  if (state && now - state.loggedAt < windowMs) {
    state.unreported += 1;
    return null;
  }
  if (!state && hits.size >= MAX_TRACKED) hits.clear();
  hits.set(client, { loggedAt: now, unreported: 0 });
  return { count: (state?.unreported ?? 0) + 1 };
}
