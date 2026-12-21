import { describe, it, expect } from "vitest";
import {
  buildIncidentKeyboard,
  readIncidentLinkAction,
  buildIncidentMessage,
  buildRecoveryMessage,
  checkSafeForTelegram,
  formatAgo,
  formatShare,
  PATTERN_LABEL,
  profileRows,
  refusedByFor,
  roleLabel,
  type IncidentMessageInput,
} from "./format";
import { computeProfile, readProfile, type AttackerProfile } from "../profile";

/**
 * Phase 1 message fields (plan 1.4, 1.6, 1.7, 1.8). Every new field gets a
 * privacy-gate test: the composed message must pass `checkSafeForTelegram`,
 * and a hostile input must not survive into it.
 */

const PROFILE: AttackerProfile = {
  distinctClients: 3,
  topClientShare: 0.91,
  topClientHandle: "#a3f9",
  peakPerMinute: 42,
  avgPerMinute: 16.4,
  uaFamilies: [
    { label: "python-requests", share: 0.88 },
    { label: "curl", share: 0.09 },
    { label: "browser", share: 0.03 },
  ],
  countries: [
    { code: "US", share: 0.61 },
    { code: "SG", share: 0.35 },
    { code: "KH", share: 0.04 },
  ],
  pattern: "concentrated",
  refusedShare: 1,
};

const BASE: IncidentMessageInput = {
  reference: "SEC-20261220-001",
  severity: 3,
  type: "rate_limit_storm",
  title: "Rate-limit storm on one route",
  category: "abuse",
  service: "search",
  riskScore: 70,
  status: "open",
  eventCount: 987,
  firstSeen: new Date("2026-12-20T10:48:00Z"),
  lastSeen: new Date("2026-12-20T11:02:00Z"),
  detectionReason: "987 rate-limit refusals on rate_limited:/search in the last 1 h (threshold 100).",
  baseUrl: "https://library.ptec.edu.kh",
};

describe("attacker summary rows (1.4)", () => {
  it("renders the plan's five rows", () => {
    const rows = profileRows(PROFILE, refusedByFor("rate_limit_storm")).join("\n");
    expect(rows).toContain("<b>Clients</b> 3 distinct · top client 91 % (#a3f9)");
    expect(rows).toContain("<b>Rate</b> peak 42/min · avg 16/min");
    expect(rows).toContain("<b>Agents</b> python-requests 88 %, curl 9 %, browser 3 %");
    expect(rows).toContain("<b>Origin</b> US 61 %, SG 35 %, KH 4 %");
    expect(rows).toContain("<b>Pattern</b> one bot (concentrated)");
    expect(rows).toContain("<b>Refused</b> 100 % refused by the rate limiter");
  });

  it("omits Origin when no country was captured, and Clients when no hash was", () => {
    const rows = profileRows({ ...PROFILE, countries: [], distinctClients: 0, topClientHandle: null, topClientShare: null }, "x").join("\n");
    expect(rows).not.toContain("Origin");
    expect(rows).not.toContain("Clients");
  });

  it("has a label for every pattern", () => {
    expect(PATTERN_LABEL.distributed).toBe("distributed");
    expect(Object.keys(PATTERN_LABEL).sort()).toEqual(["concentrated", "distributed", "several", "unknown"]);
  });

  it("never claims more than the evidence: 'refused', not 'blocked the attacker'", () => {
    expect(refusedByFor("rate_limit_storm")).toBe("refused by the rate limiter");
    expect(refusedByFor("brute_force")).toBe("refused by an existing control");
  });

  it("formats shares without inventing a zero", () => {
    expect(formatShare(0.913)).toBe("91 %");
    expect(formatShare(0.001)).toBe("<1 %");
    expect(formatShare(0)).toBe("0 %");
  });
});

describe("incident message with Phase 1 fields", () => {
  const message = buildIncidentMessage({
    ...BASE,
    profile: PROFILE,
    related: [{ reference: "SEC-20261220-002", title: "Event burst: rate_limited", eventCount: 260 }],
    now: new Date("2026-12-20T11:05:00Z"),
    quiet: true,
  });

  it("passes the privacy gate", () => {
    expect(checkSafeForTelegram(message)).toEqual({ safe: true });
  });

  it("shows last seen, related incidents and the quiet note", () => {
    expect(message).toContain("<b>Last seen</b> 3 min ago");
    expect(message).toContain("<b>Related:</b> SEC-20261220-002 (Event burst: rate_limited, 260 events)");
    expect(message).toContain("Sent without a notification sound");
  });

  it("the quiet note is not on an escalation", () => {
    const escalated = buildIncidentMessage({ ...BASE, severity: 2, escalatedFrom: 3, quiet: true });
    expect(escalated).not.toContain("without a notification sound");
  });

  it("a hostile related title is escaped, not interpreted", () => {
    const m = buildIncidentMessage({ ...BASE, related: [{ reference: "SEC-1", title: "<b>x</b>", eventCount: 1 }] });
    expect(m).toContain("&lt;b&gt;x&lt;/b&gt;");
  });

  it("a tampered profile read back from jsonb cannot put an address in the message", () => {
    const tampered = readProfile({
      ...PROFILE,
      topClientHandle: "203.0.113.7",
      countries: [{ code: "198.51.100.4", share: 1 }],
      uaFamilies: [{ label: "python-requests 203.0.113.7", share: 1 }],
    });
    const m = buildIncidentMessage({ ...BASE, profile: tampered });
    expect(checkSafeForTelegram(m)).toEqual({ safe: true });
    expect(m).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
  });

  it("a computed profile from real-shaped events passes the gate", () => {
    const profile = computeProfile(
      Array.from({ length: 50 }, (_, i) => ({
        ipHash: i % 10 === 0 ? "b00100000000beef" : "a3f9000000000000",
        count: 1,
        result: "blocked" as const,
        occurredAt: i * 10_000,
        metadata: { uaFamily: "Go-http-client", country: "SG" },
      })),
      { distributedThreshold: 50 },
    );
    expect(checkSafeForTelegram(buildIncidentMessage({ ...BASE, profile }))).toEqual({ safe: true });
  });
});

describe("formatAgo", () => {
  it.each([
    [0, "just now"],
    [59_000, "just now"],
    [3 * 60_000, "3 min ago"],
    [125 * 60_000, "2 h 5 min ago"],
    [26 * 3600_000, "1 d ago"],
  ])("%d ms → %s", (ms, out) => expect(formatAgo(ms)).toBe(out));
});

describe("recovery message (1.7)", () => {
  const recovery = buildRecoveryMessage({
    reference: "SEC-20261220-001",
    severity: 3,
    type: "rate_limit_storm",
    title: "Rate-limit storm on one route",
    eventCount: 987,
    firstSeen: new Date("2026-12-20T10:48:00Z"),
    recoveredAt: new Date("2026-12-20T11:32:00Z"),
    baseUrl: "https://library.ptec.edu.kh",
    profile: PROFILE,
    acknowledged: { role: "admin", at: new Date("2026-12-20T11:02:00Z") },
  });

  it("adds duration, peak rate, clients, share refused and the acknowledging ROLE", () => {
    expect(recovery).toContain("<b>Duration</b> 44m 0s");
    expect(recovery).toContain("<b>Peak rate</b> 42/min");
    expect(recovery).toContain("<b>Clients</b> 3 distinct");
    expect(recovery).toContain("<b>Refused</b> 100 % of recorded events were refused by the rate limiter");
    expect(recovery).toContain("<b>Acknowledged by</b> an admin at 18:02");
  });

  it("keeps the honest wording and passes the gate", () => {
    expect(recovery).toContain("No further events within the quiet period");
    expect(recovery).not.toMatch(/attack stopped|hacker blocked|threat neutrali[sz]ed/i);
    expect(checkSafeForTelegram(recovery)).toEqual({ safe: true });
  });

  it("a role is rendered in words, and anything unknown is 'an operator'", () => {
    expect(roleLabel("super_admin")).toBe("a super admin");
    expect(roleLabel("librarian")).toBe("a librarian");
    expect(roleLabel("Sok Dara")).toBe("an operator");
    expect(roleLabel(null)).toBe("an operator");
  });
});

describe("URL buttons (1.8)", () => {
  it("links every button to the incident page with an action, Block only with a top client", () => {
    const k = buildIncidentKeyboard({ baseUrl: BASE.baseUrl, reference: "SEC-20261220-001", hasTopClient: true })!;
    expect(k.inline_keyboard.flat()).toEqual([
      { text: "Open incident", url: "https://library.ptec.edu.kh/admin/security/incidents/SEC-20261220-001" },
      { text: "Acknowledge", url: "https://library.ptec.edu.kh/admin/security/incidents/SEC-20261220-001?action=acknowledge" },
      { text: "Silence 1 h", url: "https://library.ptec.edu.kh/admin/security/incidents/SEC-20261220-001?action=silence" },
      { text: "Block client", url: "https://library.ptec.edu.kh/admin/security/incidents/SEC-20261220-001?action=block" },
    ]);
    const noClient = buildIncidentKeyboard({ baseUrl: BASE.baseUrl, reference: "SEC-1", hasTopClient: false })!;
    expect(noClient.inline_keyboard.flat().map((b) => b.text)).not.toContain("Block client");
  });

  it("has URL buttons only — no callback_data anywhere", () => {
    const k = buildIncidentKeyboard({ baseUrl: BASE.baseUrl, reference: "SEC-1", hasTopClient: true })!;
    expect(JSON.stringify(k)).not.toContain("callback_data");
  });

  it("is withheld for an http or localhost base URL, which Telegram would reject", () => {
    expect(buildIncidentKeyboard({ baseUrl: "http://library.ptec.edu.kh", reference: "SEC-1", hasTopClient: true })).toBeNull();
    expect(buildIncidentKeyboard({ baseUrl: "https://localhost:3000", reference: "SEC-1", hasTopClient: true })).toBeNull();
    expect(buildIncidentKeyboard({ baseUrl: "not a url", reference: "SEC-1", hasTopClient: true })).toBeNull();
  });

  it("encodes a hostile reference so it cannot add a query parameter or break out of the path", () => {
    const k = buildIncidentKeyboard({ baseUrl: BASE.baseUrl, reference: 'X"&action=resolve#', hasTopClient: false })!;
    const ack = new URL(k.inline_keyboard[0][1].url);
    expect(ack.searchParams.getAll("action")).toEqual(["acknowledge"]);
    expect(ack.hash).toBe("");
    expect(ack.pathname).toBe("/admin/security/incidents/X%22%26action%3Dresolve%23");
  });

  it("button URLs pass the privacy gate", () => {
    const k = buildIncidentKeyboard({ baseUrl: BASE.baseUrl, reference: "SEC-20261220-001", hasTopClient: true });
    expect(checkSafeForTelegram(JSON.stringify(k))).toEqual({ safe: true });
  });
});

describe("?action= is validated against the closed list", () => {
  it("reads the three known actions and nothing else", () => {
    expect(["acknowledge", "silence", "block"].map(readIncidentLinkAction)).toEqual(["acknowledge", "silence", "block"]);
    for (const bad of ["resolve", "", "ACKNOWLEDGE", ["acknowledge"], undefined, null]) {
      expect(readIncidentLinkAction(bad)).toBeNull();
    }
  });
});
