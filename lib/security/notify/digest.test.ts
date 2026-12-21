import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkSafeForTelegram, TELEGRAM_MAX_LENGTH } from "./format";
import {
  buildDigestMessage,
  DIGEST_WORDS,
  isWeeklyDigestDay,
  ppDayStart,
  retuneCandidates,
  topRoutes,
  type DigestIncident,
  type DigestInput,
} from "./digest";

/** Digest content (plan 2.1). Pure: rows in, text out. */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Tuesday 22 Dec 2026, 08:00 Phnom Penh. */
const TUESDAY = Date.parse("2026-12-22T01:00:00Z");
/** Monday 21 Dec 2026, 08:00 Phnom Penh. */
const MONDAY = TUESDAY - DAY;

let seq = 0;
function incident(over: Partial<DigestIncident> = {}): DigestIncident {
  seq += 1;
  return {
    id: `inc-${seq}`,
    reference: `SEC-20261221-${String(seq).padStart(3, "0")}`,
    type: "rate_limit_storm",
    title: "Rate-limit storm on one route",
    fingerprint: "rate_limit_storm:/search",
    severity: 3,
    status: "recovered",
    eventCount: 200,
    firstSeen: TUESDAY - 20 * HOUR,
    acknowledgedAt: null,
    operatorAction: false,
    profile: null,
    ...over,
  };
}

function digest(over: Partial<DigestInput> = {}): string {
  return buildDigestMessage({
    now: TUESDAY,
    incidents: [],
    open: [],
    events: [],
    eventsTruncated: false,
    deliveries: { sent: 6, failed: 0 },
    retuneThreshold: 3,
    baseUrl: "https://library.ptec.edu.kh",
    language: "en",
    ...over,
  });
}

describe("which day it covers", () => {
  it("starts the day at midnight in Phnom Penh, not in UTC", () => {
    expect(new Date(ppDayStart(TUESDAY)).toISOString()).toBe("2026-12-21T17:00:00.000Z");
    // 23:59 local is still the same day; 00:00 local is the next.
    expect(ppDayStart(Date.parse("2026-12-22T16:59:59Z"))).toBe(ppDayStart(TUESDAY));
    expect(ppDayStart(Date.parse("2026-12-22T17:00:00Z"))).toBe(ppDayStart(TUESDAY) + DAY);
  });

  it("is weekly on Monday in Phnom Penh", () => {
    expect(isWeeklyDigestDay(MONDAY)).toBe(true);
    expect(isWeeklyDigestDay(TUESDAY)).toBe(false);
    // 00:30 Monday local is still Sunday in UTC.
    expect(isWeeklyDigestDay(Date.parse("2026-12-20T17:30:00Z"))).toBe(true);
  });

  it("counts yesterday's incidents only", () => {
    const text = digest({
      incidents: [
        incident({ firstSeen: ppDayStart(TUESDAY) - DAY }),
        incident({ firstSeen: ppDayStart(TUESDAY) - DAY - 1 }),
        incident({ firstSeen: ppDayStart(TUESDAY) }),
      ],
    });
    expect(text).toContain("<b>Yesterday</b> 1 new incident (Sev 3: 1)");
  });
});

describe("daily content", () => {
  it("reports severities, routes, pattern, what is open, and alert health", () => {
    const text = digest({
      incidents: [
        incident({
          severity: 2,
          eventCount: 1247,
          profile: {
            distinctClients: 3,
            topClientShare: 0.91,
            topClientHandle: "#a3f9",
            peakPerMinute: 42,
            avgPerMinute: 16,
            uaFamilies: [{ label: "python-requests", share: 0.9 }],
            countries: [],
            pattern: "concentrated",
            refusedShare: 1,
          },
        }),
        incident({ reference: "SEC-20261221-901", severity: 3, title: "Low one" }),
        incident({ reference: "SEC-20261221-902", severity: 4, title: "Lower one" }),
      ],
      open: [incident({ reference: "SEC-20261220-004", status: "acknowledged", severity: 2 })],
      events: [
        { where: "/search", result: "blocked", count: 1247 },
        { where: "/auth/login", result: "failed", count: 38 },
      ],
      deliveries: { sent: 6, failed: 1 },
    });
    expect(text).toContain("📊 <b>Security digest</b> — Tue, 22 Dec 2026");
    expect(text).toContain("3 new incidents (Sev 2: 1, Sev 3: 1, Sev 4: 1) · none still open");
    expect(text).toContain("<b>Most targeted</b> /search (1,247 refused), /auth/login (38 failed)");
    expect(text).toContain("<b>Top pattern</b> one bot (concentrated), python-requests, 3 clients");
    expect(text).toContain("• SEC-20261220-004 Sev 2: Rate-limit storm on one route (acknowledged)");
    expect(text).toContain("<b>Alert health</b> 6 sent, 1 failed");
    // Every Sev 3 and Sev 4 incident, by reference.
    expect(text).toContain("SEC-20261221-901 Sev 3: Low one");
    expect(text).toContain("SEC-20261221-902 Sev 4: Lower one");
    // A handle from yesterday means nothing today, so it is not repeated.
    expect(text).not.toContain("#a3f9");
    expect(text).not.toContain("Last 7 days");
  });

  it("says a quiet day was quiet", () => {
    const text = digest();
    expect(text).toContain("<b>Yesterday</b> no new incidents");
    expect(text).toContain("<b>Still open</b> nothing");
    expect(text).not.toContain("Most targeted");
  });

  it("does not call a capped read a total", () => {
    const text = digest({ events: [{ where: "/search", result: "blocked", count: 20_000 }], eventsTruncated: true });
    expect(text).toContain("20,000+ (more than one read could load)");
  });

  it("ranks routes by refusals and failures, grouped by shape, ignoring the app's own modules", () => {
    expect(
      topRoutes([
        { where: "/books/1", result: "blocked", count: 2 },
        { where: "/books/2", result: "blocked", count: 3 },
        { where: "/login", result: "failed", count: 4 },
        { where: "/admin/roles", result: "success", count: 99 },
        { where: "lib/rate-limit", result: "failed", count: 99 },
      ]),
    ).toEqual(["/books/:n (5 refused)", "/login (4 failed)"]);
  });

  it("fits in one message on a very bad day and says what it left out", () => {
    const many = Array.from({ length: 300 }, () => incident({ title: "A long incident title ".repeat(4) }));
    const text = digest({ incidents: many, open: many, language: "km" });
    expect(text.length).toBeLessThanOrEqual(TELEGRAM_MAX_LENGTH);
    expect(text).toMatch(/and \d+ more in the console/);
    // The end of the message survives.
    expect(text).toContain("/admin/security");
  });
});

describe("weekly content (Monday)", () => {
  const thisWeek = (days: number) => ppDayStart(MONDAY) - days * DAY + HOUR;

  it("compares the week with the one before", () => {
    const text = digest({
      now: MONDAY,
      incidents: [
        incident({ firstSeen: thisWeek(2), severity: 2, eventCount: 300 }),
        incident({ firstSeen: thisWeek(7), severity: 3, eventCount: 100 }),
        incident({ firstSeen: thisWeek(8), eventCount: 50 }),
      ],
    });
    expect(text).toContain("incidents 2 (the week before: 1), Sev 2: 1, Sev 3: 1");
    expect(text).toContain("events in incidents 400 (the week before: 50)");
  });

  it("gives the median time to acknowledge when anything was acknowledged", () => {
    const at = (days: number, minutes: number) =>
      incident({ firstSeen: thisWeek(days), acknowledgedAt: thisWeek(days) + minutes * 60_000 });
    expect(digest({ now: MONDAY, incidents: [at(1, 10), at(2, 20), at(3, 90)] })).toContain("median 20m 0s (3 incidents)");
    expect(digest({ now: MONDAY, incidents: [incident({ firstSeen: thisWeek(1) })] })).not.toContain("median");
  });

  it("names an alert that fired more than 3 times with nobody acting", () => {
    const four = [1, 2, 3, 4].map((d) => incident({ firstSeen: thisWeek(d) }));
    const text = digest({ now: MONDAY, incidents: four });
    expect(text).toContain("<b>Consider retuning</b> fired more than 3 times this week and nobody acted");
    // The newest of the four is the one to open.
    expect(text).toContain(`Rate-limit storm on one route: 4 times, latest ${four[0].reference}`);
  });

  it("does not name one that fired exactly 3 times, or one somebody handled", () => {
    const three = [1, 2, 3].map((d) => incident({ firstSeen: thisWeek(d) }));
    expect(retuneCandidates(three, 3)).toEqual([]);
    const handled = [...three, incident({ firstSeen: thisWeek(4), operatorAction: true })];
    expect(retuneCandidates(handled, 3)).toEqual([]);
  });
});

describe("language and privacy", () => {
  it.each(["en", "km", "both"] as const)("%s passes the gate", (language) => {
    const text = digest({ now: MONDAY, language, incidents: [incident({ firstSeen: MONDAY - 20 * HOUR })] });
    expect(checkSafeForTelegram(text)).toEqual({ safe: true });
    expect(/[ក-៿]/.test(text)).toBe(language !== "en");
  });

  it("has both languages for every label, each marked for review", () => {
    for (const [key, w] of Object.entries(DIGEST_WORDS)) {
      expect(w.en.trim(), key).not.toBe("");
      expect(w.km, key).toMatch(/[ក-៿]/);
      expect(checkSafeForTelegram(w.km), key).toEqual({ safe: true });
    }
    const src = readFileSync(join(process.cwd(), "lib/security/notify/digest.ts"), "utf8");
    const unmarked = src.split("\n").filter((l) => /\bkm: "/.test(l) && !l.includes("// REVIEW: Khmer wording"));
    expect(unmarked).toEqual([]);
  });

  it("escapes markup in a title", () => {
    const text = digest({ incidents: [incident({ title: "<b>x</b> & y" })] });
    expect(text).toContain("&lt;b&gt;x&lt;/b&gt; &amp; y");
  });
});
