import { describe, it, expect, vi, beforeEach } from "vitest";
import { FakeDb, LIVE_FINGERPRINT_UNIQUE } from "./fake-postgrest";

/**
 * Phase 1 of docs/plans/SECURITY-ALERT-BOT-PLAN.md, end to end against the
 * real scan pass (only Telegram and Postgres are doubled).
 *
 * The replay is the 2026-12-20 search storm, split around the escalation bar
 * (owner decision): a fully refused storm below 5× the threshold is ONE silent
 * Sev 3 message; the same storm growing past 5× produces exactly ONE
 * escalation reply, at once: a silent message does not start the cooldown
 * (owner decision 2026-12-21);
 * quiet produces exactly ONE recovery reply. In between, the original message
 * is edited in place, only when what it shows has changed.
 */

const { fetchMock, dbHolder } = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  dbHolder: { current: null as unknown as { from: unknown; rpc: unknown } },
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => dbHolder.current,
}));

import { runSecurityScan } from "./incidents";

const NOW = Date.parse("2026-12-20T10:48:00.000Z"); // 17:48 Phnom Penh
const MIN = 60_000;
const STORM_CLIENT = "a3f9c0ffee112233";

let seq = 1;
let messageSeq = 500;

function stormEvent(at: number, overrides: Record<string, unknown> = {}) {
  return {
    id: seq++,
    event_type: "rate_limited",
    severity: 4,
    risk_score: 4,
    risk_reason: "rate_limited base 4",
    service: "search",
    location: "/search",
    actor_type: "anonymous",
    actor_id: null,
    target: null,
    result: "blocked",
    detail: null,
    request_id: null,
    ip_hash: STORM_CLIENT,
    event_count: 1,
    fingerprint: "rate_limited:/search",
    metadata: { uaFamily: "python-requests", country: "US", route: "/search" },
    incident_id: null,
    occurred_at: new Date(at).toISOString(),
    ...overrides,
  };
}

/** `perMinute` refusals every minute in [from, to). */
function stormBetween(from: number, to: number, perMinute = 15) {
  const out = [];
  for (let t = from; t < to; t += MIN) {
    for (let i = 0; i < perMinute; i++) out.push(stormEvent(t + Math.floor((i * MIN) / perMinute)));
  }
  return out;
}

function spikeEvent(at: number) {
  return {
    ...stormEvent(at),
    event_type: "security_spike",
    severity: 2,
    target: "rate_limited",
    ip_hash: null,
    fingerprint: "security_spike:rate_limited:/search",
    metadata: { spikeType: "rate_limited", windowSeconds: 60, route: "/search" },
  };
}

function setupDb(seed: Record<string, Record<string, unknown>[]> = {}) {
  let refSeq = 0;
  const db = new FakeDb(seed, {
    uniques: [LIVE_FINGERPRINT_UNIQUE],
    rpc: { next_incident_reference: () => `SEC-20261220-${String(++refSeq).padStart(3, "0")}` },
  });
  dbHolder.current = db as unknown as { from: unknown; rpc: unknown };
  return db;
}

function isTelegramUrl(url: unknown): boolean {
  try {
    return new URL(String(url)).hostname === "api.telegram.org";
  } catch {
    return false;
  }
}

type Call = { method: string; body: Record<string, unknown> };

function telegramCalls(): Call[] {
  return fetchMock.mock.calls
    .filter(([url]) => isTelegramUrl(url))
    .map(([url, init]) => ({
      method: new URL(String(url)).pathname.split("/").pop() as string,
      body: JSON.parse((init as RequestInit).body as string),
    }));
}

const sends = () => telegramCalls().filter((c) => c.method === "sendMessage");
const edits = () => telegramCalls().filter((c) => c.method === "editMessageText");

beforeEach(() => {
  vi.clearAllMocks();
  seq = 1;
  messageSeq = 500;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost:54331";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
  process.env.TELEGRAM_BOT_TOKEN = "111:test";
  process.env.TELEGRAM_CHAT_ID = "-100";
  process.env.NEXT_PUBLIC_SITE_URL = "https://library.ptec.edu.kh";
  delete process.env.SECURITY_ALERT_MAX_ATTEMPTS;
  fetchMock.mockImplementation(async (url: unknown) => {
    const method = isTelegramUrl(url) ? new URL(String(url)).pathname.split("/").pop() : "";
    return {
      ok: true,
      status: 200,
      text: async () => "",
      json: async () =>
        method === "sendMessage" ? { ok: true, result: { message_id: ++messageSeq } } : { ok: true, result: true },
    };
  });
  vi.stubGlobal("fetch", fetchMock);
});

// ─────────────────────────────────────────────────────────────────────────────

describe("the 2026-12-20 search storm, fully refused (replay, Phase 1)", () => {
  function firstWave() {
    // 300 refusals in the 20 minutes before NOW, one client, plus the
    // in-process bursts the same refusals triggered.
    return [...stormBetween(NOW - 20 * MIN, NOW), ...Array.from({ length: 5 }, (_, i) => spikeEvent(NOW - (15 - i) * MIN))];
  }

  it("sends exactly ONE message, as a silent Sev 3, with the attacker summary and link buttons", async () => {
    const db = setupDb({ security_events: firstWave() });
    const summary = await runSecurityScan(NOW);

    expect(sends()).toHaveLength(1);
    expect(summary.notificationsSent).toBe(1);
    const [alert] = sends();
    const text = alert.body.text as string;
    expect(text).toContain("🔔 SEV 3 — SECURITY INCIDENT");
    expect(alert.body.disable_notification).toBe(true);
    expect(text).toContain("100 % refused by the rate limiter");
    expect(text).toContain("<b>Clients</b> 1 distinct · top client 100 % (#a3f9)");
    expect(text).toContain("<b>Agents</b> python-requests 100 %");
    expect(text).toContain("<b>Origin</b> US 100 %");
    expect(text).toContain("<b>Pattern</b> one bot (concentrated)");
    expect(text).toContain("Sent without a notification sound");

    const incidents = db.rows("security_incidents");
    const storm = incidents.find((i) => i.fingerprint === "rate_limit_storm:/search")!;
    const spike = incidents.find((i) => String(i.fingerprint).startsWith("security_spike:"))!;

    const keyboard = alert.body.reply_markup as { inline_keyboard: { text: string; url: string }[][] };
    const buttons = keyboard.inline_keyboard.flat();
    expect(buttons.map((b) => b.text)).toEqual(["Open incident", "Acknowledge", "Silence 1 h", "Block client"]);
    expect(buttons[1].url).toBe(
      `https://library.ptec.edu.kh/admin/security/incidents/${storm.reference}?action=acknowledge`,
    );
    expect(buttons[3].url).toContain("?action=block");
    expect(storm.severity).toBe(3);
    expect(storm.alert_count).toBe(1);
    // The burst is the same signal: recorded, linked, never sent (1.1).
    expect(spike.fingerprint).toBe("security_spike:rate_limited:/search");
    expect(spike.alert_count).toBe(0);
    expect(spike.parent_incident_id).toBe(storm.id);
    expect(summary.notes.join("\n")).toContain(`parent incident ${storm.reference} already explains this`);

    // The message id is kept for edits and replies (0188).
    expect(db.rows("alert_deliveries")[0]).toMatchObject({ kind: "alert", status: "sent", telegram_message_id: 501 });
  });

  it("escalating volume produces exactly ONE escalation reply; quiet produces exactly ONE recovery reply", async () => {
    const db = setupDb({ security_events: firstWave() });
    await runSecurityScan(NOW);
    expect(sends()).toHaveLength(1);
    const original = 501;

    // The storm keeps going and grows past 5× the threshold.
    db.table("security_events").push(...stormBetween(NOW, NOW + 30 * MIN, 20));
    await runSecurityScan(NOW + 30 * MIN);
    // Sev 2 now. The only message so far was silent, so nobody waits an hour.
    expect(sends()).toHaveLength(2);
    expect(db.rows("security_incidents").find((i) => i.fingerprint === "rate_limit_storm:/search")?.severity).toBe(2);

    db.table("security_events").push(...stormBetween(NOW + 30 * MIN, NOW + 65 * MIN, 20));
    await runSecurityScan(NOW + 65 * MIN);
    expect(sends()).toHaveLength(2);
    const escalation = sends()[1];
    expect(escalation.body.text).toContain("SECURITY INCIDENT ESCALATED");
    expect(escalation.body.text).toContain("Sev 3 → Sev 2");
    expect(escalation.body.reply_parameters).toEqual({ message_id: original, allow_sending_without_reply: true });
    expect(escalation.body.disable_notification).toBeUndefined();

    // Still going, no change in severity: no new message.
    db.table("security_events").push(...stormBetween(NOW + 65 * MIN, NOW + 70 * MIN, 20));
    await runSecurityScan(NOW + 70 * MIN);
    expect(sends()).toHaveLength(2);

    // It goes quiet.
    await runSecurityScan(NOW + 110 * MIN);
    await runSecurityScan(NOW + 150 * MIN);
    expect(sends()).toHaveLength(3);
    const recovery = sends()[2];
    expect(recovery.body.text).toContain("✅ SECURITY INCIDENT RECOVERED");
    expect(recovery.body.text).toContain("No further events");
    expect(recovery.body.text).toContain("of recorded events were refused by the rate limiter");
    expect(recovery.body.text).toContain("<b>Peak rate</b>");
    expect(recovery.body.text).toContain("<b>Clients</b> 1 distinct");
    expect(recovery.body.reply_parameters).toEqual({ message_id: original, allow_sending_without_reply: true });
    // The storm was paged audibly once (the escalation), so recovery may sound.
    expect(recovery.body.disable_notification).toBeUndefined();

    for (const message of sends()) {
      expect(message.body.text).not.toMatch(/attack stopped|hacker blocked|threat neutrali[sz]ed/i);
    }
  });

  it("a storm that never escalates recovers with a SILENT reply", async () => {
    setupDb({ security_events: firstWave() });
    await runSecurityScan(NOW);
    await runSecurityScan(NOW + 40 * MIN);
    await runSecurityScan(NOW + 80 * MIN);
    const recoveries = sends().filter((m) => String(m.body.text).includes("RECOVERED"));
    expect(recoveries).toHaveLength(1);
    expect(recoveries[0].body.disable_notification).toBe(true);
  });

  it("names the acknowledging admin's ROLE in the recovery, never who", async () => {
    const db = setupDb({
      security_events: firstWave(),
      profiles: [{ id: "11111111-1111-1111-1111-111111111111", role: "admin", full_name: "Sok Dara" }],
    });
    await runSecurityScan(NOW);
    const storm = db.table("security_incidents").find((i) => i.fingerprint === "rate_limit_storm:/search")!;
    storm.status = "acknowledged";
    storm.acknowledged_by = "11111111-1111-1111-1111-111111111111";
    storm.acknowledged_at = new Date(NOW + 5 * MIN).toISOString();
    await runSecurityScan(NOW + 40 * MIN);
    const recovery = sends().find((m) => String(m.body.text).includes("RECOVERED"))!;
    expect(recovery.body.text).toMatch(/<b>Acknowledged by<\/b> an admin at \d\d:\d\d/);
    expect(recovery.body.text).not.toContain("Sok Dara");
    expect(recovery.body.text).not.toContain("11111111");
  });
});

describe("edit in place (1.6)", () => {
  it("edits the original message only when what it shows has changed, never counting it as an alert", async () => {
    const db = setupDb({ security_events: stormBetween(NOW - 20 * MIN, NOW) });
    await runSecurityScan(NOW);
    expect(sends()).toHaveLength(1);
    expect(edits()).toHaveLength(0); // the message just sent is already current

    // Same clock, nothing new: nothing visible changed, no edit call at all.
    await runSecurityScan(NOW);
    expect(edits()).toHaveLength(0);

    // More events: the count changes, so the original is edited — once.
    db.table("security_events").push(...stormBetween(NOW, NOW + 5 * MIN));
    const summary = await runSecurityScan(NOW + 5 * MIN);
    expect(edits()).toHaveLength(1);
    expect(summary.messagesEdited).toBe(1);
    expect(edits()[0].body.message_id).toBe(501);
    expect(edits()[0].body.text).toContain("<b>Events</b> 375");
    expect(edits()[0].body.text).toContain("<b>Last seen</b>");

    const storm = db.rows("security_incidents")[0];
    expect(storm.alert_count).toBe(1);
    // Edits are not deliveries: the delivery log still holds the one alert.
    expect(db.rows("alert_deliveries")).toHaveLength(1);
    expect(sends()).toHaveLength(1);
  });

  it("treats 'message is not modified' as success and stops editing a deleted message", async () => {
    const db = setupDb({ security_events: stormBetween(NOW - 20 * MIN, NOW) });
    await runSecurityScan(NOW);

    fetchMock.mockImplementation(async () => ({
      ok: false,
      status: 400,
      text: async () => "",
      json: async () => ({ ok: false, description: "Bad Request: message to edit not found" }),
    }));
    db.table("security_events").push(...stormBetween(NOW, NOW + 5 * MIN));
    await runSecurityScan(NOW + 5 * MIN);
    expect(db.rows("security_incidents")[0].metadata).toMatchObject({ telegramEdit: "disabled" });

    db.table("security_events").push(...stormBetween(NOW + 5 * MIN, NOW + 10 * MIN));
    const before = edits().length;
    await runSecurityScan(NOW + 10 * MIN);
    expect(edits().length).toBe(before);
  });

  it("adds a Related line for a child incident on the parent's next edit", async () => {
    const db = setupDb({ security_events: stormBetween(NOW - 20 * MIN, NOW) });
    await runSecurityScan(NOW);
    db.table("security_events").push(...[0, 1, 2].map((i) => spikeEvent(NOW + i * MIN)));
    db.table("security_events").push(...stormBetween(NOW, NOW + 5 * MIN));
    await runSecurityScan(NOW + 5 * MIN);
    const edit = edits().at(-1)!;
    expect(edit.body.text).toMatch(/<b>Related:<\/b> SEC-20261220-\d{3} \(Event burst: rate_limited, \d+ events\)/);
    expect(sends()).toHaveLength(1); // the burst itself never paged
  });

  it("does nothing different when migration 0188 is not applied yet", async () => {
    const db = setupDb({ security_events: stormBetween(NOW - 20 * MIN, NOW) });
    // Make the column "missing": the insert with it fails, the retry without it works.
    const realFrom = db.from.bind(db);
    (db as unknown as { from: (t: string) => unknown }).from = (table: string) => {
      const q = realFrom(table) as unknown as { insert: (p: Record<string, unknown>) => unknown };
      if (table !== "alert_deliveries") return q;
      const insert = q.insert.bind(q);
      q.insert = (payload: Record<string, unknown>) =>
        "telegram_message_id" in payload
          ? Promise.resolve({ data: null, error: { code: "PGRST204", message: "column missing" } })
          : insert(payload);
      return q;
    };
    await runSecurityScan(NOW);
    expect(sends()).toHaveLength(1);
    expect(db.rows("alert_deliveries")).toHaveLength(1);
    expect(db.rows("alert_deliveries")[0].telegram_message_id).toBeUndefined();
  });
});

describe("privacy of the new message fields", () => {
  it("no address, User-Agent string, or hash beyond four characters reaches Telegram", async () => {
    setupDb({
      security_events: stormBetween(NOW - 20 * MIN, NOW).map((e) => ({
        ...e,
        // A row tampered with (or written by an older build) must still not leak.
        metadata: { uaFamily: "python-requests/2.31 203.0.113.7", country: "198.51.100.4", route: "/search" },
      })),
    });
    await runSecurityScan(NOW);
    const all = JSON.stringify(telegramCalls().map((c) => c.body));
    expect(all).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
    expect(all).not.toContain("python-requests/2.31");
    expect(all).not.toContain(STORM_CLIENT);
    expect(all).toContain("#a3f9");
  });
});
