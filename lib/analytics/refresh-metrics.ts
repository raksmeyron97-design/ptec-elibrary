import "server-only";

import type { createServiceClient } from "@/lib/supabase/server";
import { phnomPenhDate } from "@/lib/analytics/metric-days";

/** Days recomputed each night: today so far, and enough before it that a few
 *  missed runs repair themselves. */
export const METRICS_REFRESH_DAYS = 7;

/**
 * Recompute the last week of content_daily_metrics, and the "same readers"
 * pairs (migration 0193). Returns row counts, or "error" per step. A database
 * that has not had 0193 yet is skipped quietly, like the other nightly steps.
 */
export async function refreshContentMetrics(
  db: ReturnType<typeof createServiceClient>,
  now: Date = new Date(),
): Promise<Record<string, number | string>> {
  const out: Record<string, number | string> = {};
  const steps = [
    [
      "refresh_content_daily_metrics",
      { p_from: phnomPenhDate(now, -(METRICS_REFRESH_DAYS - 1)), p_to: phnomPenhDate(now) },
    ],
    ["refresh_content_co_readers", {}],
  ] as const;
  for (const [fn, args] of steps) {
    const { data, error } = await db.rpc(fn, args);
    if (!error) {
      out[fn] = data ?? 0;
    } else if (!/could not find|does not exist/i.test(error.message)) {
      console.error(`[refreshContentMetrics] ${fn} failed:`, error.message);
      out[fn] = "error";
    }
  }
  return out;
}
