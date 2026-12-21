import { describe, it, expect, afterEach } from "vitest";
import {
  detect,
  isLowImpactRoute,
  spikeSuppressor,
  spikeTypeOf,
  stormSeverity,
  type DetectionContext,
  type SecurityEventRecord,
} from "./detect";
import type { SecurityEventType } from "./model";

/**
 * Phase 1 of docs/plans/SECURITY-ALERT-BOT-PLAN.md: one spike incident per
 * type (1.2), spikes suppressed by the durable incident that counts the same
 * events (1.1), the storm severity rules (1.3), and the attacker summary
 * carried by every finding (1.4).
 */

const NOW = Date.parse("2026-12-20T11:00:00.000Z");
const MIN = 60_000;
let nextId = 1;

function event(type: SecurityEventType, overrides: Partial<SecurityEventRecord> = {}): SecurityEventRecord {
  return {
    id: nextId++,
    type,
    severity: 4,
    riskScore: 4,
    service: "search",
    where: "/search",
    actorType: "anonymous",
    actorId: null,
    target: null,
    result: "blocked",
    detail: null,
    requestId: null,
    ipHash: "a3f9000000000000",
    count: 1,
    fingerprint: `${type}:/search`,
    metadata: {},
    occurredAt: NOW - 10 * MIN,
    ...overrides,
  };
}

function ctx(events: SecurityEventRecord[], extra: Partial<DetectionContext> = {}): DetectionContext {
  return { now: NOW, events, ...extra };
}

/** `n` refusals on /search spread over `minutes`, from the given clients. */
function storm(n: number, opts: { minutes?: number; clients?: string[]; where?: string; service?: string } = {}) {
  const minutes = opts.minutes ?? 20;
  const clients = opts.clients ?? ["a3f9000000000000"];
  const where = opts.where ?? "/search";
  return Array.from({ length: n }, (_, i) =>
    event("rate_limited", {
      where,
      service: opts.service ?? "search",
      fingerprint: `rate_limited:${where}`,
      ipHash: clients[i % clients.length],
      metadata: { uaFamily: "python-requests", country: "US", route: where },
      occurredAt: NOW - minutes * MIN + Math.floor((i * minutes * MIN) / n),
    }),
  );
}

const stormFinding = (events: SecurityEventRecord[], extra?: Partial<DetectionContext>) =>
  detect(ctx(events, extra)).find((f) => f.type === "rate_limit_storm");

afterEach(() => {
  delete process.env.RATE_LIMIT_STORM_REFUSED_RATIO;
  delete process.env.RATE_LIMIT_STORM_ESCALATE_FACTOR;
  delete process.env.RATE_LIMIT_STORM_ESCALATE_SECONDS;
  delete process.env.DISTRIBUTED_CLIENT_THRESHOLD;
});

// ─────────────────────────────────────────────────────────────────────────────
// 1.2 One spike incident per type
// ─────────────────────────────────────────────────────────────────────────────

describe("spikes are fingerprinted per type and route (1.2)", () => {
  const spike = (spikeType: string, where = "/search") =>
    event("security_spike", {
      severity: 2,
      where,
      target: spikeType,
      metadata: { spikeType, windowSeconds: 60 },
    });

  it("a rate-limit burst and an auth-failure burst are two findings, not one", () => {
    const findings = detect(ctx([spike("rate_limited"), spike("login_failed", "/auth/login")])).filter(
      (f) => f.type === "security_spike",
    );
    expect(findings.map((f) => f.fingerprint).sort()).toEqual([
      "security_spike:login_failed:/auth/login",
      "security_spike:rate_limited:/search",
    ]);
    expect(findings.find((f) => f.fingerprint.includes("rate_limited"))?.title).toBe("Event burst: rate_limited");
  });

  it("repeated bursts of one type on one route collapse onto one finding", () => {
    const findings = detect(ctx([spike("rate_limited"), spike("rate_limited"), spike("rate_limited")])).filter(
      (f) => f.type === "security_spike",
    );
    expect(findings).toHaveLength(1);
    expect(findings[0].detectionReason).toContain("3 in-process burst(s) of rate_limited");
  });

  it("reads pre-Phase-1 spike rows (no target) by their metadata", () => {
    const old = event("security_spike", { target: null, metadata: { spikeType: "captcha_failed" } });
    const [finding] = detect(ctx([old])).filter((f) => f.type === "security_spike");
    expect(finding.fingerprint).toBe("security_spike:captcha_failed:/search");
  });

  it("spikeTypeOf reads the type back out of the fingerprint", () => {
    expect(spikeTypeOf("security_spike:rate_limited:/search")).toBe("rate_limited");
    expect(spikeTypeOf("security_spike:/search")).toBeNull();
    expect(spikeTypeOf("rate_limit_storm:/search")).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 1.1 A spike is suppressed by the durable incident that counts the same events
// ─────────────────────────────────────────────────────────────────────────────

describe("spikeSuppressor (1.1)", () => {
  const live = [
    { reference: "SEC-20261220-001", fingerprint: "rate_limit_storm:/search", service: "search", type: "rate_limit_storm" },
  ];

  it("suppresses a rate_limited spike while a storm on the same service is live, naming it", () => {
    expect(
      spikeSuppressor({ fingerprint: "security_spike:rate_limited:/search", service: "search" }, live),
    ).toBe("SEC-20261220-001");
  });

  it("does not suppress a spike of a type the live incident does not count", () => {
    expect(
      spikeSuppressor({ fingerprint: "security_spike:login_failed:/search", service: "search" }, live),
    ).toBeNull();
  });

  it("does not suppress across services", () => {
    expect(
      spikeSuppressor({ fingerprint: "security_spike:rate_limited:/api/books/:id/file", service: "delivery" }, live),
    ).toBeNull();
  });

  it("is never suppressed by another spike", () => {
    const spikes = [{ ...live[0], fingerprint: "security_spike:rate_limited:/x", type: "security_spike" }];
    expect(
      spikeSuppressor({ fingerprint: "security_spike:rate_limited:/search", service: "search" }, spikes),
    ).toBeNull();
  });

  it("works for older incidents whose type is only their fingerprint family", () => {
    const auth = [{ reference: "SEC-1", fingerprint: "auth_attack:public", service: "auth", type: "auth_attack" }];
    expect(
      spikeSuppressor({ fingerprint: "security_spike:login_failed:/auth/login", service: "auth" }, auth),
    ).toBe("SEC-1");
  });

  it("ignores a non-spike child", () => {
    expect(spikeSuppressor({ fingerprint: "rate_limit_storm:/search", service: "search" }, live)).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 1.3 Storm severity
// ─────────────────────────────────────────────────────────────────────────────

describe("rate-limit storm severity (1.3)", () => {
  it("a fully refused search storm from one bot, below 5× the threshold, is a quiet Sev 3", () => {
    const finding = stormFinding(storm(300));
    expect(finding?.severity).toBe(3);
    expect(finding?.quiet).toBe(true);
    expect(finding?.detectionReason).toContain("100 % refused by the rate limiter");
    expect(finding?.detectionReason).toContain("Sev 3");
  });

  it("escalates to Sev 2 past 5× the threshold", () => {
    const finding = stormFinding(storm(501));
    expect(finding?.severity).toBe(2);
    expect(finding?.quiet).toBeFalsy();
    expect(finding?.detectionReason).toContain("more than 5× the threshold");
  });

  it("exactly 5× the threshold is still Sev 3 (strictly more than)", () => {
    expect(stormFinding(storm(500))?.severity).toBe(3);
  });

  it("escalates to Sev 2 once the INCIDENT has run longer than the escalate seconds", () => {
    const events = storm(200);
    const fp = "rate_limit_storm:/search";
    const finding = stormFinding(events, { incidentFirstSeen: new Map([[fp, NOW - 3 * 3600_000]]) });
    expect(finding?.severity).toBe(2);
    expect(finding?.detectionReason).toContain("lasted longer than 2 h");
  });

  it("the factor and duration are env-tunable", () => {
    process.env.RATE_LIMIT_STORM_ESCALATE_FACTOR = "2";
    expect(stormFinding(storm(250))?.severity).toBe(2);
    process.env.RATE_LIMIT_STORM_ESCALATE_FACTOR = "5";
    process.env.RATE_LIMIT_STORM_ESCALATE_SECONDS = "600";
    expect(stormFinding(storm(200, { minutes: 20 }))?.severity).toBe(2);
  });

  it("stays Sev 2 when the storm's clients were also let through elsewhere", () => {
    const events = storm(200);
    // The same client got 50 requests through that a detector recorded as allowed.
    const allowed = Array.from({ length: 50 }, () =>
      event("injection_pattern", { result: "allowed", fingerprint: "injection:x:/search" }),
    );
    const finding = stormFinding([...events, ...allowed]);
    expect(finding?.severity).toBe(2);
    expect(finding?.detectionReason).toContain("Only 80 % of the recorded events from the storm's clients were refused");
  });

  it("a distributed storm (≥ 50 distinct clients) is never downgraded", () => {
    const clients = Array.from({ length: 60 }, (_, i) => i.toString(16).padStart(16, "0"));
    const finding = stormFinding(storm(300, { clients }));
    expect(finding?.severity).toBe(2);
    expect(finding?.profile?.pattern).toBe("distributed");
  });

  it("a degraded limiter makes any storm Sev 1", () => {
    const degraded = [
      event("rate_limiter_degraded", { result: "failed", occurredAt: NOW - 2 * MIN, ipHash: null }),
      event("rate_limiter_degraded", { result: "failed", occurredAt: NOW - 1 * MIN, ipHash: null }),
    ];
    const finding = stormFinding([...storm(300), ...degraded]);
    expect(finding?.severity).toBe(1);
    expect(finding?.quiet).toBeFalsy();
    expect(finding?.detectionReason).toContain("degraded");
  });

  it("an outage signal during the storm makes it Sev 1", () => {
    const down = event("site_down", { result: "failed", ipHash: null, service: "app", where: "uptime" });
    expect(stormFinding([...storm(300), down])?.severity).toBe(1);
  });

  it("a storm on a download route keeps its own type and severity", () => {
    const events = storm(100, { where: "/api/books/[slug]/file", service: "delivery" });
    const finding = detect(ctx(events)).find((f) => f.type === "download_abuse");
    expect(finding?.severity).toBe(3); // download_abuse's catalog floor, unchanged
    expect(finding?.quiet).toBeFalsy();
  });

  it("a storm on another API route stays Sev 2", () => {
    const events = storm(300, { where: "/api/oai", service: "api" });
    expect(stormFinding(events)?.severity).toBe(2);
  });

  it("the catalogue counts as a low-impact surface; auth and admin do not", () => {
    expect(isLowImpactRoute("app", "/catalogs")).toBe(true);
    expect(isLowImpactRoute("app", "/km/catalogs/some-book")).toBe(true);
    expect(isLowImpactRoute("search", "/api/search/native")).toBe(true);
    expect(isLowImpactRoute("auth", "/auth/login")).toBe(false);
    expect(isLowImpactRoute("admin", "/admin/catalogs")).toBe(false);
    expect(isLowImpactRoute("delivery", "/api/books/x/download")).toBe(false);
  });

  it("stormSeverity: limiter beats outage beats the low-impact rules", () => {
    const base = {
      lowImpact: true,
      count: 300,
      threshold: 100,
      refusedShare: 1,
      distinctClients: 1,
      durationMs: 60_000,
      limiterDegraded: false,
      outage: false,
      baseSeverity: 2 as const,
    };
    expect(stormSeverity(base)).toMatchObject({ severity: 3, quiet: true });
    expect(stormSeverity({ ...base, lowImpact: false })).toMatchObject({ severity: 2, quiet: false });
    expect(stormSeverity({ ...base, refusedShare: 0.94 })).toMatchObject({ severity: 2 });
    expect(stormSeverity({ ...base, refusedShare: 0.95 })).toMatchObject({ severity: 3 });
    expect(stormSeverity({ ...base, outage: true })).toMatchObject({ severity: 1 });
    expect(stormSeverity({ ...base, limiterDegraded: true, outage: true }).why).toContain("rate limiter");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 1.4 Attacker summary
// ─────────────────────────────────────────────────────────────────────────────

describe("attacker summary on findings (1.4)", () => {
  it("summarizes one concentrated bot", () => {
    const events = [
      ...storm(91, { clients: ["a3f9aaaaaaaaaaaa"] }),
      ...storm(9, { clients: ["b001bbbbbbbbbbbb", "c002cccccccccccc"] }),
    ].map((e) => ({ ...e, fingerprint: "rate_limited:/search" }));
    const profile = stormFinding([...events, ...storm(100, { clients: ["a3f9aaaaaaaaaaaa"] })])?.profile;
    expect(profile?.distinctClients).toBe(3);
    expect(profile?.topClientHandle).toBe("#a3f9");
    expect(profile?.topClientShare).toBeGreaterThan(0.9);
    expect(profile?.pattern).toBe("concentrated");
    expect(profile?.uaFamilies[0]).toEqual({ label: "python-requests", share: 1 });
    expect(profile?.countries[0]).toEqual({ code: "US", share: 1 });
    expect(profile?.peakPerMinute).toBeGreaterThan(0);
    expect(profile?.avgPerMinute).toBeGreaterThan(0);
  });

  it("non-storm detectors carry a profile too when events have client signals", () => {
    const failures = Array.from({ length: 12 }, () =>
      event("login_failed", { where: "/auth/login", service: "auth", target: "u1", fingerprint: "auth_attack:public" }),
    );
    const finding = detect(ctx(failures)).find((f) => f.type === "brute_force");
    expect(finding?.profile?.topClientHandle).toBe("#a3f9");
  });

  it("system events with no client signal carry no profile", () => {
    const degraded = [
      event("rate_limiter_degraded", { result: "failed", ipHash: null, occurredAt: NOW - 2 * MIN }),
      event("rate_limiter_degraded", { result: "failed", ipHash: null, occurredAt: NOW - MIN }),
    ];
    const finding = detect(ctx(degraded)).find((f) => f.type === "rate_limiter_degraded");
    expect(finding).toBeDefined();
    expect(finding?.profile).toBeUndefined();
  });
});
