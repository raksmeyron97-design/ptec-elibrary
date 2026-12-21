import { NextResponse } from "next/server";

/**
 * What a blocked client is told (plan 2.4). One sentence for every route, so a
 * reader who was blocked by mistake always learns when it ends and whom to
 * ask. It does not say which rule or which incident: that is for the operator.
 */
export function blockedMessage(blockedUntil: string): string {
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Phnom_Penh",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(blockedUntil));
  return (
    `Requests from your connection are paused until ${time} (Phnom Penh time) because of unusual traffic. ` +
    "If you think this is a mistake, please contact the library."
  );
}

/** Whole seconds until the block ends, at least 1. */
export function retryAfterSeconds(blockedUntil: string, now: number = Date.now()): number {
  return Math.max(1, Math.ceil((Date.parse(blockedUntil) - now) / 1000));
}

/**
 * The 429 for a blocked client, or null when the client is not blocked.
 *
 * Call it straight after `rateLimit()` and BEFORE the `rate_limited` event: a
 * blocked request is recorded as `security_block_hit` by the limiter, and
 * counting it as a rate-limit refusal too would keep the incident it came from
 * open for as long as the client keeps trying.
 */
export function blockedResponse(
  result: { blockedUntil: string },
  extraHeaders?: Record<string, string>,
): NextResponse<{ error: string }>;
export function blockedResponse(
  result: { blockedUntil?: string | null },
  extraHeaders?: Record<string, string>,
): NextResponse<{ error: string }> | null;
export function blockedResponse(
  result: { blockedUntil?: string | null },
  extraHeaders: Record<string, string> = {},
): NextResponse<{ error: string }> | null {
  if (!result.blockedUntil) return null;
  return NextResponse.json(
    { error: blockedMessage(result.blockedUntil) },
    {
      status: 429,
      headers: {
        ...extraHeaders,
        "Retry-After": String(retryAfterSeconds(result.blockedUntil)),
        "Cache-Control": "private, no-store",
      },
    },
  );
}
