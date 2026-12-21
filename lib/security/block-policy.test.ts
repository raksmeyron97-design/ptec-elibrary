import { afterEach, describe, expect, it, vi } from "vitest";
import { blockExpiry, readBlockDuration, recordBlockHit, type HitState } from "./block-policy";
import { isBlockAllowlisted } from "./block-allowlist";
import { endOfHashDay, hashIp, startOfHashDay } from "./client-hash";
import { blockedMessage, blockedResponse, retryAfterSeconds } from "./blocked-response";

afterEach(() => vi.unstubAllEnvs());

describe("when a block ends", () => {
  const at = (iso: string) => new Date(iso);

  it.each([
    ["1h", "2026-12-21T10:00:00Z", "2026-12-21T11:00:00.000Z"],
    ["6h", "2026-12-21T10:00:00Z", "2026-12-21T16:00:00.000Z"],
    ["day", "2026-12-21T10:00:00Z", "2026-12-22T00:00:00.000Z"],
    // Capped: the client's hash is different after midnight UTC.
    ["6h", "2026-12-21T20:00:00Z", "2026-12-22T00:00:00.000Z"],
    ["1h", "2026-12-31T23:59:00Z", "2027-01-01T00:00:00.000Z"],
  ] as const)("%s from %s", (duration, now, expected) => {
    expect(blockExpiry(duration, at(now), endOfHashDay(at(now))).toISOString()).toBe(expected);
  });

  it("the hash really does change at that moment, and not before", () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "k");
    const now = at("2026-12-21T10:00:00Z");
    const end = endOfHashDay(now);
    const today = hashIp("203.0.113.9", now);
    expect(hashIp("203.0.113.9", new Date(end.getTime() - 1))).toBe(today);
    expect(hashIp("203.0.113.9", end)).not.toBe(today);
    expect(hashIp("203.0.113.9", startOfHashDay(now))).toBe(today);
  });

  it("refuses a duration that is not on the list", () => {
    expect(readBlockDuration("1h")).toBe("1h");
    for (const v of ["30d", "", null, 6, "constructor"]) expect(readBlockDuration(v)).toBeNull();
  });
});

describe("block-hit events are bounded", () => {
  it("logs the first hit, then one per window with the hits since", () => {
    const hits = new Map<string, HitState>();
    expect(recordBlockHit(hits, "a", 0, 300_000)).toEqual({ count: 1 });
    for (let i = 1; i <= 5_000; i++) expect(recordBlockHit(hits, "a", i, 300_000)).toBeNull();
    expect(recordBlockHit(hits, "a", 300_000, 300_000)).toEqual({ count: 5_001 });
    expect(recordBlockHit(hits, "a", 300_001, 300_000)).toBeNull();
    expect(recordBlockHit(hits, "b", 300_001, 300_000)).toEqual({ count: 1 });
  });

  it("does not grow without limit", () => {
    const hits = new Map<string, HitState>();
    for (let i = 0; i < 5_000; i++) recordBlockHit(hits, String(i), 0, 1_000);
    expect(hits.size).toBeLessThanOrEqual(1_000);
  });
});

describe("SECURITY_BLOCK_ALLOWLIST", () => {
  it("matches an address, a range, IPv6 and the IPv4-mapped spelling", () => {
    vi.stubEnv("SECURITY_BLOCK_ALLOWLIST", "203.0.113.9, 198.51.100.0/24, 2001:db8::/32");
    for (const ip of ["203.0.113.9", "198.51.100.77", "::ffff:198.51.100.77", "2001:db8::1"]) {
      expect(isBlockAllowlisted(ip), ip).toBe(true);
    }
    for (const ip of ["203.0.113.10", "198.51.101.1", "2001:db9::1", "unknown", ""]) {
      expect(isBlockAllowlisted(ip), ip).toBe(false);
    }
  });

  it("ignores a mistyped entry, keeps the rest, and never prints it", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("SECURITY_BLOCK_ALLOWLIST", "203.0.113.9/99,campus-net,203.0.113.7");
    expect(isBlockAllowlisted("203.0.113.7")).toBe(true);
    expect(isBlockAllowlisted("203.0.113.9")).toBe(false);
    expect(error).toHaveBeenCalledOnce();
    expect(String(error.mock.calls[0])).toContain("2 of 3");
    expect(String(error.mock.calls[0])).not.toMatch(/203\.0|campus/);
    error.mockRestore();
  });

  it("is empty by default", () => {
    vi.stubEnv("SECURITY_BLOCK_ALLOWLIST", "");
    expect(isBlockAllowlisted("203.0.113.9")).toBe(false);
  });
});

describe("what a blocked client is told", () => {
  it("429, when to come back, and whom to ask", async () => {
    const until = new Date(Date.now() + 90_500).toISOString();
    const res = blockedResponse({ blockedUntil: until })!;
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThanOrEqual(90);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect((await res.json()).error).toMatch(/paused until \d\d:\d\d \(Phnom Penh time\).*contact the library/);
  });

  it("says nothing when nobody is blocked, and never a zero or negative wait", () => {
    expect(blockedResponse({})).toBeNull();
    expect(blockedResponse({ blockedUntil: null })).toBeNull();
    expect(retryAfterSeconds("2026-12-21T10:00:00Z", Date.parse("2026-12-21T10:00:05Z"))).toBe(1);
    expect(blockedMessage("2026-12-22T00:00:00Z")).toContain("07:00");
  });
});
