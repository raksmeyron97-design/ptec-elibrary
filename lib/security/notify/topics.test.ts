import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { sendSecurityMessage } from "./telegram";
import { sendTelegramAlert } from "../../../scripts/ops/alert-telegram.mjs";

/**
 * Forum topics (plan 2.2): both senders put a message in the topic it belongs
 * to, and neither loses one because a topic is unset, deleted or mistyped.
 * `fetch` is stubbed throughout: nothing here can reach Telegram.
 */

type Body = Record<string, unknown>;
let bodies: Body[] = [];
let respond: (body: Body) => { ok: boolean; status: number; json: unknown };

const OK = { ok: true, status: 200, json: { ok: true, result: { message_id: 7 } } };
const NO_THREAD = {
  ok: false,
  status: 400,
  json: { ok: false, description: "Bad Request: message thread not found" },
};

const ENV = {
  TELEGRAM_BOT_TOKEN: "test-token",
  TELEGRAM_CHAT_ID: "-100",
  TELEGRAM_TOPIC_SECURITY: "11",
  TELEGRAM_TOPIC_UPTIME: "12",
  TELEGRAM_TOPIC_SEO: "13",
  TELEGRAM_TOPIC_DIGEST: "14",
};

beforeEach(() => {
  bodies = [];
  respond = () => OK;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as Body;
      bodies.push(body);
      const r = respond(body);
      return { ok: r.ok, status: r.status, json: async () => r.json, text: async () => JSON.stringify(r.json) };
    }),
  );
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
  // No database: delivery records are skipped, not written.
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("app sender", () => {
  it("sends alerts to the security topic and digests to the digest topic", async () => {
    await sendSecurityMessage("a", { kind: "alert" });
    await sendSecurityMessage("r", { kind: "recovery", replyTo: 5 });
    await sendSecurityMessage("d", { kind: "digest" });
    expect(bodies.map((b) => b.message_thread_id)).toEqual([11, 11, 14]);
  });

  it("uses the main chat when no topic is configured", async () => {
    vi.stubEnv("TELEGRAM_TOPIC_SECURITY", "");
    await sendSecurityMessage("a", { kind: "alert" });
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).not.toHaveProperty("message_thread_id");
  });

  it("falls back to the main chat once when the topic is gone", async () => {
    respond = (b) => ("message_thread_id" in b ? NO_THREAD : OK);
    const result = await sendSecurityMessage("a", { kind: "alert" });
    expect(result).toMatchObject({ status: "sent", attempts: 1, messageId: 7 });
    expect(bodies.map((b) => b.message_thread_id)).toEqual([11, undefined]);
  });

  it("does not resend for any other refusal", async () => {
    respond = () => ({ ok: false, status: 400, json: { description: "Bad Request: chat not found" } });
    const result = await sendSecurityMessage("a", { kind: "alert" });
    expect(result.status).toBe("failed");
    expect(bodies).toHaveLength(1);
  });
});

describe("command-line sender", () => {
  const alert = { title: "t", severity: 3 };

  it.each([
    ["security", 11],
    ["uptime", 12],
    ["seo", 13],
    ["digest", 14],
  ])("--topic %s goes to topic %i", async (topic, id) => {
    expect(await sendTelegramAlert(ENV, { ...alert, topic })).toBe(true);
    expect(bodies[0].message_thread_id).toBe(id);
  });

  it("uses the main chat with no topic, an unset one, or a typo in the variable", async () => {
    await sendTelegramAlert(ENV, alert);
    await sendTelegramAlert({ ...ENV, TELEGRAM_TOPIC_SEO: undefined }, { ...alert, topic: "seo" });
    await sendTelegramAlert({ ...ENV, TELEGRAM_TOPIC_SEO: "abc" }, { ...alert, topic: "seo" });
    for (const b of bodies) expect(b).not.toHaveProperty("message_thread_id");
    expect(bodies).toHaveLength(3);
  });

  it("falls back to the main chat when the topic is gone", async () => {
    respond = (b) => ("message_thread_id" in b ? NO_THREAD : OK);
    expect(await sendTelegramAlert(ENV, { ...alert, topic: "uptime" })).toBe(true);
    expect(bodies).toHaveLength(2);
  });
});

describe("parity across the three senders", () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
  const config = read("lib/security/config.ts");
  const cli = read("scripts/ops/alert-telegram.mjs");
  const action = read(".github/actions/telegram-alert/action.yml");
  const app = read("lib/security/notify/telegram.ts");

  it("names the same four topic variables in the app and the CLI", () => {
    const names = (src: string) => [...new Set(src.match(/TELEGRAM_TOPIC_[A-Z]+/g))].sort();
    const expected = ["DIGEST", "SECURITY", "SEO", "UPTIME"].map((n) => `TELEGRAM_TOPIC_${n}`);
    expect(names(config)).toEqual(expected);
    expect(names(cli)).toEqual(expected);
  });

  it("recognises the same 'topic is gone' answers in the app and the CLI", () => {
    const pattern = "message thread not found|TOPIC_(?:CLOSED|DELETED|ID_INVALID)|not a forum";
    expect(app).toContain(pattern);
    expect(cli).toContain(pattern);
    expect(action).toContain("message thread not found");
    expect(action).toContain("message_thread_id=");
  });

  it("every workflow that alerts names a topic, and SEO checks go to the SEO topic", () => {
    const files = ["ci", "codeql", "cron", "entity-verification", "migrate", "subject-gate", "uptime"];
    for (const f of files) {
      const src = read(`.github/workflows/${f}.yml`);
      const uses = src.split("uses: ./.github/actions/telegram-alert").length - 1;
      expect(uses, f).toBeGreaterThan(0);
      expect(src.match(/topic-id: \$\{\{ vars\.TELEGRAM_TOPIC_/g) ?? [], f).toHaveLength(uses);
    }
    for (const f of ["entity-verification", "subject-gate"]) {
      const topics = read(`.github/workflows/${f}.yml`).match(/vars\.TELEGRAM_TOPIC_[A-Z]+/g);
      expect(new Set(topics)).toEqual(new Set(["vars.TELEGRAM_TOPIC_SEO"]));
    }
  });
});
