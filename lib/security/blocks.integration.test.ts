// The whole life of a block, through the REAL service (blocks.ts), the REAL
// limiter (lib/rate-limit.ts) and the REAL search door, over an in-memory
// database. Only the SQL function is reproduced here, and the last describe
// pins the migration it stands for.

import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FakeDb } from "./fake-postgrest";

const h = vi.hoisted(() => ({
  db: null as unknown,
  verified: vi.fn(async () => false),
  log: vi.fn(),
  runNativeSearch: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => h.db }));
vi.mock("@/lib/security-log", () => ({ logSecurityEvent: h.log }));
vi.mock("@/lib/security/crawler", () => ({ isVerifiedGoogleCrawler: h.verified }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/search/native-search", () => ({
  runNativeSearch: h.runNativeSearch,
  parseNativeSearchParams: vi.fn(() => ({ rawQ: "x", q: "x" })),
  logSearchQuery: vi.fn(),
}));

import { rateLimit, _resetBlockState, _resetEmergencyLimiter } from "@/lib/rate-limit";
import { GET as searchRoute } from "@/app/api/search/native/route";
import { activeBlockUntil, addBlock, blockCandidates, listActiveBlocks, removeBlock } from "./blocks";
import { hashIp } from "./client-hash";

const NOW = new Date("2026-12-21T10:00:00Z");
const IP = "203.0.113.9";
const OTHER = "198.51.100.7";
const INCIDENT = { id: "inc-1", reference: "SEC-2026-12-21-001" };
const ADMIN = "6f1c1d1e-0000-4000-8000-000000000001";

type Row = Record<string, unknown>;
const event = (id: number, ip: string, over: Row = {}): Row => ({
  id,
  ip_hash: hashIp(ip, NOW),
  event_count: 1,
  occurred_at: "2026-12-21T09:30:00.000Z",
  incident_id: INCIDENT.id,
  metadata: { uaFamily: "python-requests", country: "SG" },
  ...over,
});

let fake: FakeDb;
let db: SupabaseClient;
const counted = vi.fn(() => true);

function setup(events: Row[], options: { withFunction?: boolean } = {}) {
  const rpc: Record<string, unknown> = { check_rate_limit: counted };
  if (options.withFunction !== false) {
    // What migration 0189's function does.
    rpc.check_rate_limit_and_block = (args: Row) => {
      const until = fake
        .rows("security_blocks")
        .filter((b) => b.ip_hash === args.p_client_hash && !b.revoked_at && Date.parse(b.expires_at) > Date.now())
        .map((b) => b.expires_at as string)
        .sort()
        .at(-1);
      return until ? { allowed: false, blocked_until: until } : { allowed: counted(), blocked_until: null };
    };
  }
  fake = new FakeDb({ security_events: events, security_incidents: [{ ...INCIDENT }] }, { rpc });
  db = fake as unknown as SupabaseClient;
  h.db = fake;
}

const ask = (ip: string, ua = "Mozilla/5.0 test") =>
  rateLimit(`k:${ip}`, 5, 60_000, {
    client: { headers: new Headers({ "cf-connecting-ip": ip, "user-agent": ua }), where: "/api/search/native" },
  });

const block = (over: Partial<Parameters<typeof addBlock>[1]> = {}) =>
  addBlock(db, { incident: INCIDENT, eventId: 1, duration: "1h", adminId: ADMIN, ownHash: null, now: new Date(), ...over });

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-secret");
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  h.verified.mockResolvedValue(false);
  counted.mockReturnValue(true);
  _resetBlockState();
  _resetEmergencyLimiter();
  setup([event(1, IP), event(2, OTHER)]);
  return () => vi.useRealTimers();
});

describe("the life of a block", () => {
  it("add → enforced for that client only, without spending its quota", async () => {
    expect((await ask(IP)).success).toBe(true);
    const added = await block();
    expect(added).toMatchObject({ ok: true, expiresAt: "2026-12-21T11:00:00.000Z" });

    counted.mockClear();
    expect(await ask(IP)).toMatchObject({ success: false, blockedUntil: "2026-12-21T11:00:00.000Z" });
    expect(counted).not.toHaveBeenCalled();
    expect((await ask(OTHER)).success).toBe(true);
  });

  it("stops by itself when it expires", async () => {
    await block();
    vi.setSystemTime(new Date("2026-12-21T10:59:59Z"));
    expect((await ask(IP)).success).toBe(false);
    vi.setSystemTime(new Date("2026-12-21T11:00:01Z"));
    expect((await ask(IP)).success).toBe(true);
    expect(await listActiveBlocks(db)).toEqual([]);
  });

  it("never outlives the hash day, and the client can then be answered again", async () => {
    vi.setSystemTime(new Date("2026-12-21T20:00:00Z"));
    expect(await block({ duration: "6h" })).toMatchObject({ expiresAt: "2026-12-22T00:00:00.000Z" });
    expect((await ask(IP)).success).toBe(false);
    vi.setSystemTime(new Date("2026-12-22T00:00:01Z"));
    expect((await ask(IP)).success).toBe(true);
  });

  it("remove takes effect on the next request and keeps the record", async () => {
    const added = await block();
    if (!added.ok) throw new Error(added.error);
    expect(await listActiveBlocks(db)).toMatchObject([{ handle: added.handle, incidentReference: INCIDENT.reference }]);

    const other = "6f1c1d1e-0000-4000-8000-000000000002";
    expect(await removeBlock(db, { blockId: added.id, adminId: other })).toMatchObject({ ok: true, incidentId: INCIDENT.id });
    expect((await ask(IP)).success).toBe(true);
    expect(fake.rows("security_blocks")).toMatchObject([{ created_by: ADMIN, revoked_by: other }]);

    // A second removal, or one after expiry, is reported and changes nothing.
    expect(await removeBlock(db, { blockId: added.id, adminId: ADMIN })).toMatchObject({ ok: false });
    expect(fake.rows("security_blocks")[0].revoked_by).toBe(other);
  });

  it("the same client can be blocked again after a block ends", async () => {
    await block();
    expect(await block()).toMatchObject({ ok: false, error: "Already blocked." });
    vi.setSystemTime(new Date("2026-12-21T11:30:00Z"));
    expect(await block()).toMatchObject({ ok: true });
  });
});

describe("who can be blocked", () => {
  it("only a client in this incident's evidence", async () => {
    setup([event(1, IP, { incident_id: "another" })]);
    expect(await block()).toMatchObject({ ok: false, error: expect.stringContaining("not part of this incident") });
    expect(await block({ eventId: 999 })).toMatchObject({ ok: false });
    expect(fake.rows("security_blocks")).toEqual([]);
  });

  it("not yesterday's client: its handle identifies nobody today", async () => {
    setup([event(1, IP, { occurred_at: "2026-12-20T23:59:00.000Z" })]);
    expect(await blockCandidates(db, INCIDENT.id, null, NOW)).toEqual([]);
    expect(await block()).toMatchObject({ ok: false, error: expect.stringContaining("before 07:00") });
  });

  it("not the administrator's own connection, and not a verified crawler", async () => {
    setup([event(1, IP), event(2, OTHER, { metadata: { uaFamily: "verified crawler" } })]);
    const own = hashIp(IP, NOW);
    expect(await block({ ownHash: own })).toMatchObject({ ok: false, error: expect.stringContaining("connection you are using") });
    expect(await block({ eventId: 2 })).toMatchObject({ ok: false, error: expect.stringContaining("crawlers") });
    expect((await blockCandidates(db, INCIDENT.id, own, NOW)).every((c) => c.unavailable)).toBe(true);
  });

  it("candidates are ranked by events, name the newest event, and carry no hash", async () => {
    setup([event(1, IP), event(2, OTHER, { event_count: 40 }), event(3, IP, { occurred_at: "2026-12-21T09:45:00.000Z" })]);
    const list = await blockCandidates(db, INCIDENT.id, null, NOW);
    expect(list).toMatchObject([
      { eventId: 2, events: 40, country: "SG", unavailable: null },
      { eventId: 3, events: 2, uaFamily: "python-requests" },
    ]);
    expect(JSON.stringify(list)).not.toContain(hashIp(IP, NOW)!);
    expect(JSON.stringify(list)).not.toMatch(/[0-9a-f]{8}/);
  });

  it("before the migration is applied, says so", async () => {
    fake.options.missingTables = ["security_blocks"];
    expect(await block()).toMatchObject({ ok: false, error: expect.stringContaining("0189") });
    expect(await listActiveBlocks(db)).toBeNull();
  });
});

describe("who is never refused, even with a block on record", () => {
  it("an allow-listed address", async () => {
    await block();
    vi.stubEnv("SECURITY_BLOCK_ALLOWLIST", "203.0.113.0/24");
    expect((await ask(IP)).success).toBe(true);
    expect(h.log).not.toHaveBeenCalled();
  });

  it("a verified search crawler, which is still rate limited", async () => {
    await block();
    h.verified.mockResolvedValue(true);
    expect((await ask(IP, "Googlebot/2.1")).success).toBe(true);
    counted.mockReturnValue(false);
    const limited = await ask(IP, "Googlebot/2.1");
    expect(limited.success).toBe(false);
    expect(limited.blockedUntil).toBeUndefined();
  });

  it("DNS is asked only about a client that would be refused", async () => {
    await ask(OTHER, "Googlebot/2.1");
    expect(h.verified).not.toHaveBeenCalled();
  });

  it("everybody, while SECURITY_BLOCKING_ENABLED is off", async () => {
    await block();
    vi.stubEnv("SECURITY_BLOCKING_ENABLED", "false");
    expect((await ask(IP)).success).toBe(true);
  });

  it("a call that does not name a client (admin surfaces)", async () => {
    await block();
    expect((await rateLimit(`k:${IP}`, 5, 60_000)).success).toBe(true);
  });
});

describe("cost and failure", () => {
  it("one round trip per request, with or without a block", async () => {
    const rpc = vi.spyOn(fake, "rpc");
    await ask(IP);
    expect(rpc).toHaveBeenCalledTimes(1);
    await block();
    rpc.mockClear();
    await ask(IP);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("ahead of the migration: limits still work, and the missing function is not asked for on every request", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    setup([event(1, IP)], { withFunction: false });
    const rpc = vi.spyOn(fake, "rpc");
    counted.mockReturnValueOnce(true).mockReturnValue(false);
    expect((await ask(IP)).success).toBe(true);
    expect((await ask(IP)).success).toBe(false);
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(["check_rate_limit_and_block", "check_rate_limit", "check_rate_limit"]);
    // Found again once the migration lands, without a restart.
    vi.setSystemTime(NOW.getTime() + 11 * 60_000);
    await ask(IP);
    expect(rpc.mock.calls.at(-2)![0]).toBe("check_rate_limit_and_block");
    warn.mockRestore();
  });

  it("a database outage blocks nobody and leaves the emergency limiter on", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(fake, "rpc").mockResolvedValue({ data: null, error: { code: "08006", message: "down" } } as never);
    for (let i = 0; i < 5; i++) expect((await ask(IP)).success).toBe(true);
    expect((await ask(IP)).success).toBe(false);
    error.mockRestore();
  });
});

describe("a blocked request never reaches the search", () => {
  const search = (ip: string) =>
    searchRoute(new Request("https://library.example/api/search/native?q=x", { headers: { "cf-connecting-ip": ip } }));

  it("answers 429 with Retry-After, and the search does not run", async () => {
    await block();
    const res = await search(IP);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("3600");
    expect((await res.json()).error).toContain("18:00");
    expect(h.runNativeSearch).not.toHaveBeenCalled();
  });

  it("another client's search does run", async () => {
    await block();
    h.runNativeSearch.mockResolvedValue({ response: {}, partial: [], logTotal: null });
    expect((await search(OTHER)).status).toBe(200);
    expect(h.runNativeSearch).toHaveBeenCalledOnce();
  });

  it("2,000 refused requests are one event now and one with the count later, never a rate-limit refusal", async () => {
    await block();
    for (let i = 0; i < 2_000; i++) await ask(IP);
    await search(IP);
    expect(h.log).toHaveBeenCalledOnce();
    vi.setSystemTime(NOW.getTime() + 301_000);
    await ask(IP);
    expect(h.log).toHaveBeenCalledTimes(2);
    expect(h.log.mock.calls[1][0]).toMatchObject({ type: "security_block_hit", count: 2_001 });
  });
});

describe("the recovery message's block line", () => {
  it("counts clients and gives the last end; nothing once they are over", async () => {
    await block();
    await block({ eventId: 2, duration: "6h" });
    expect(await activeBlockUntil(db, INCIDENT.id, NOW)).toEqual({ clients: 2, until: new Date("2026-12-21T16:00:00.000Z") });
    expect(await activeBlockUntil(db, INCIDENT.id, new Date("2026-12-21T17:00:00Z"))).toBeNull();
    expect(await activeBlockUntil(db, "another", NOW)).toBeNull();
  });
});

describe("migration 0189", () => {
  const sql = readFileSync("supabase/migrations/0189_security_blocks.sql", "utf8");

  it("is service-role only, table and function", () => {
    expect(sql).toContain("alter table public.security_blocks enable row level security");
    expect(sql).toMatch(/revoke all on table public\.security_blocks from public, anon, authenticated/);
    expect(sql).toMatch(/revoke all on function public\.check_rate_limit_and_block\([^)]*\) from public, anon, authenticated/);
    expect(sql).not.toMatch(/create policy/i);
  });

  it("caps a block at the end of the UTC day and accepts only a hash", () => {
    expect(sql).toContain("date_trunc('day', created_at at time zone 'UTC') + interval '1 day'");
    expect(sql).toContain("'^[0-9a-f]{16}$'");
    expect(hashIp(IP, NOW)).toMatch(/^[0-9a-f]{16}$/);
  });

  it("looks the block up before the limiter counts the request", () => {
    const body = sql.slice(sql.indexOf("as $$"));
    expect(body.indexOf("if v_until is not null")).toBeLessThan(body.indexOf("public.check_rate_limit(p_key"));
  });
});
