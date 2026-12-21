import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { FakeDb } from "./fake-postgrest";

/**
 * The digest end to end: real reads, real formatting, real route. Only
 * Postgres and Telegram are doubled, so nothing here can send a message.
 */

const { fetchMock, dbHolder } = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  dbHolder: { current: null as unknown },
}));
vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => dbHolder.current }));

import { runSecurityDigest } from "./digest-run";
import { GET } from "@/app/api/cron/security-digest/route";

const TUESDAY = Date.parse("2026-12-22T01:00:00Z");
const MONDAY = TUESDAY - 86_400_000;
const HOUR = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();

function incident(over: Record<string, unknown> = {}) {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    reference: "SEC-20261221-001",
    fingerprint: "rate_limit_storm:/search",
    category: "abuse",
    title: "Rate-limit storm on one route",
    severity: 3,
    status: "recovered",
    event_count: 300,
    first_seen: iso(TUESDAY - 20 * HOUR),
    acknowledged_at: null,
    metadata: { type: "rate_limit_storm" },
    ...over,
  };
}

const event = (i: number, over: Record<string, unknown> = {}) => ({
  id: i,
  location: "/search",
  result: "blocked",
  event_count: 1,
  occurred_at: iso(TUESDAY - 20 * HOUR + i),
  ...over,
});

function setup(seed: Record<string, Record<string, unknown>[]> = {}, options = {}) {
  const db = new FakeDb(seed, options);
  dbHolder.current = db;
  return db;
}

const texts = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).text as string);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: TUESDAY });
  fetchMock.mockReset().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ ok: true, result: { message_id: 1 } }),
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-key");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "test-token");
  vi.stubEnv("TELEGRAM_CHAT_ID", "-100");
  vi.stubEnv("SECURITY_ALERT_MAX_ATTEMPTS", "1");
  vi.stubEnv("CRON_SECRET", "cron-test");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  return () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  };
});

describe("sent once a day", () => {
  it("sends one digest and records it", async () => {
    const db = setup({ security_incidents: [incident()] });
    expect(await runSecurityDigest(TUESDAY)).toEqual({ sent: true, weekly: false, incidents: 1 });
    expect(texts()).toHaveLength(1);
    expect(db.rows("alert_deliveries")).toMatchObject([{ kind: "digest", status: "sent", incident_id: null }]);
  });

  it("does nothing when the backstop calls half an hour later", async () => {
    setup();
    await runSecurityDigest(TUESDAY);
    vi.setSystemTime(TUESDAY + HOUR / 2);
    expect(await runSecurityDigest(TUESDAY + HOUR / 2)).toEqual({ sent: false, reason: "already_sent" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends once when two calls arrive together", async () => {
    setup();
    await Promise.all([runSecurityDigest(TUESDAY), runSecurityDigest(TUESDAY)]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends again the next day", async () => {
    setup();
    await runSecurityDigest(TUESDAY);
    vi.setSystemTime(TUESDAY + 24 * HOUR);
    expect(await runSecurityDigest(TUESDAY + 24 * HOUR)).toMatchObject({ sent: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("leaves a failed send for the backstop to retry", async () => {
    const db = setup();
    fetchMock.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({ description: "Bad Request" }) });
    expect(await runSecurityDigest(TUESDAY)).toEqual({ sent: false, reason: "delivery_failed" });
    expect(await runSecurityDigest(TUESDAY)).toMatchObject({ sent: true });
    expect(db.rows("alert_deliveries").map((d) => d.status)).toEqual(["failed", "sent"]);
  });

  it("an incident alert today is not mistaken for the digest", async () => {
    setup({ alert_deliveries: [{ id: 1, kind: "alert", status: "sent", created_at: iso(TUESDAY - HOUR) }] });
    expect(await runSecurityDigest(TUESDAY)).toMatchObject({ sent: true });
  });
});

describe("what it reads", () => {
  it("counts every event past the 1,000-row server cap", async () => {
    setup({ security_events: Array.from({ length: 2500 }, (_, i) => event(i + 1)) });
    await runSecurityDigest(TUESDAY);
    expect(texts()[0]).toContain("/search (2,500 refused)");
  });

  it("on Monday, an audited action keeps an alert off the retune list", async () => {
    const week = (id: number, days: number) =>
      incident({
        id: `00000000-0000-4000-8000-00000000000${id}`,
        reference: `SEC-2026121${id}-001`,
        first_seen: iso(MONDAY - days * 24 * HOUR),
      });
    const incidents = [week(1, 1), week(2, 2), week(3, 3), week(4, 4)];
    vi.setSystemTime(MONDAY);

    setup({ security_incidents: incidents });
    await runSecurityDigest(MONDAY);
    expect(texts()[0]).toContain("Consider retuning");

    setup({
      security_incidents: incidents,
      admin_audit_log: [{ id: "a", target_table: "security_incidents", target_id: incidents[2].id }],
    });
    await runSecurityDigest(MONDAY);
    expect(texts()[1]).toContain("Last 7 days");
    expect(texts()[1]).not.toContain("Consider retuning");
  });

  it.each(["security_incidents", "security_events", "alert_deliveries"])(
    "a failed read of %s sends nothing, never a clean bill of health",
    async (table) => {
      setup({}, { missingTables: [table] });
      await expect(runSecurityDigest(TUESDAY)).rejects.toThrow(`${table} read failed`);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
});

describe("switches", () => {
  it.each(["SECURITY_DIGEST_ENABLED", "SECURITY_ALERTING_ENABLED"])("%s=false sends nothing", async (name) => {
    vi.stubEnv(name, "false");
    setup();
    expect(await runSecurityDigest(TUESDAY)).toEqual({ sent: false, reason: "disabled" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("GET /api/cron/security-digest", () => {
  const call = (auth?: string) =>
    GET(new NextRequest("http://localhost/api/cron/security-digest", { headers: auth ? { authorization: auth } : {} }));

  it("refuses a caller without the key, before reading anything", async () => {
    setup();
    expect((await call()).status).toBe(401);
    expect((await call("Bearer nope")).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers 200 when sent and again when already sent", async () => {
    setup();
    const first = await call("Bearer cron-test");
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ ok: true, sent: true });
    const second = await call("Bearer cron-test");
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({ ok: true, sent: false, reason: "already_sent" });
  });

  it("answers 500 when it could not be delivered or read", async () => {
    setup();
    fetchMock.mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({}) });
    expect((await call("Bearer cron-test")).status).toBe(500);
    setup({}, { missingTables: ["security_incidents"] });
    const res = await call("Bearer cron-test");
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("security_incidents");
  });
});

describe("the box's timer", () => {
  it("fires at 08:00 Phnom Penh, is installed, and calls the digest route", async () => {
    const { readFileSync } = await import("node:fs");
    const read = (p: string) => readFileSync(`${process.cwd()}/${p}`, "utf8");
    expect(read("deploy/ptec-security-digest.timer")).toContain("OnCalendar=*-*-* 08:00:00 Asia/Phnom_Penh");
    expect(read("deploy/ptec-security-digest.service")).toContain("CRON_ROUTE=security-digest");
    expect(read("deploy/security-scan.sh")).toContain("security-scan|security-digest)");
    expect(read("deploy/install.sh")).toContain("enable --now ptec-security-digest.timer");
    // 01:30 UTC is 08:30 local: after the timer, not before it.
    expect(read(".github/workflows/cron.yml")).toContain('- cron: "30 1 * * *"');
  });
});
