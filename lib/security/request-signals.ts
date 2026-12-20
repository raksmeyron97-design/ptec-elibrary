/**
 * The client signals a security event may carry, read from request headers.
 *
 * PURE: takes anything with a `get(name)` (a `Headers`, `ReadonlyHeaders`, or
 * a test double) and returns raw values for `logSecurityEvent`. Raw is fine
 * HERE because nothing here is stored: `normalizeEvent()` in `model.ts`
 * reduces the User-Agent to a family and validates the country code at write
 * time, and the raw strings are dropped there. Spread it into a call:
 *
 *   logSecurityEvent({ type: "rate_limited", where, ip, ...requestSignals(req.headers) });
 */

export interface HeaderReader {
  get(name: string): string | null;
}

export interface RequestSignals {
  userAgent: string | null;
  country: string | null;
}

export function requestSignals(headers: HeaderReader | null | undefined): RequestSignals {
  if (!headers) return { userAgent: null, country: null };
  return {
    userAgent: headers.get("user-agent"),
    country: headers.get("cf-ipcountry"),
  };
}
