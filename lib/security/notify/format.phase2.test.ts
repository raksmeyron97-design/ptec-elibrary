import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildIncidentMessage,
  buildPipelineDegradedMessage,
  buildRecoveryMessage,
  checkSafeForTelegram,
  INCIDENT_COPY,
  incidentCopy,
  MESSAGE_WORDS,
  SEVERITY_TAGS,
  TELEGRAM_MAX_LENGTH,
  type IncidentMessageInput,
} from "./format";
import type { AlertLanguage } from "../config";
import type { AttackerProfile } from "../profile";

/**
 * Phase 2 message content: the Khmer/English dictionary (plan 2.3) and the
 * suggested next step (plan 2.5).
 */

const KHMER = /[ក-៿]/;
const OVERCLAIM = /attack stopped|hacker|threat neutrali[sz]ed|attack prevented|fully protected/i;

const PROFILE: AttackerProfile = {
  distinctClients: 3,
  topClientShare: 0.91,
  topClientHandle: "#a3f9",
  peakPerMinute: 42,
  avgPerMinute: 16.4,
  uaFamilies: [{ label: "python-requests", share: 0.88 }],
  countries: [{ code: "SG", share: 0.9 }],
  pattern: "concentrated",
  refusedShare: 1,
};

const incident = (over: Partial<IncidentMessageInput> = {}): IncidentMessageInput => ({
  reference: "SEC-20261220-001",
  severity: 2,
  type: "rate_limit_storm",
  title: "Rate-limit storm on one route",
  category: "abuse",
  service: "search",
  riskScore: 55,
  status: "open",
  eventCount: 1247,
  firstSeen: new Date("2026-12-20T03:00:00Z"),
  lastSeen: new Date("2026-12-20T04:00:00Z"),
  detectionReason: "1247 rate-limit refusals on /api/search/native in the last 1 h (threshold 100).",
  runbook: "docs/RUNBOOKS.md §I13",
  baseUrl: "https://library.ptec.edu.kh",
  profile: PROFILE,
  now: new Date("2026-12-20T04:03:00Z"),
  ...over,
});

const recovery = (language: AlertLanguage) =>
  buildRecoveryMessage({
    reference: "SEC-20261220-001",
    severity: 2,
    type: "rate_limit_storm",
    title: "Rate-limit storm on one route",
    eventCount: 1247,
    firstSeen: new Date("2026-12-20T03:00:00Z"),
    recoveredAt: new Date("2026-12-20T05:00:00Z"),
    baseUrl: "https://library.ptec.edu.kh",
    profile: PROFILE,
    acknowledged: { role: "admin", at: new Date("2026-12-20T04:00:00Z") },
    language,
  });

/** Every type string the detectors can put on a finding, read from source. */
function detectableTypes(): string[] {
  const src = readFileSync(join(process.cwd(), "lib/security/detect.ts"), "utf8");
  const types = new Set([...src.matchAll(/\btype: "([a-z_]+)"/g)].map((m) => m[1]));
  // Raised through a variable rather than a literal.
  for (const t of ["brute_force", "auth_anomaly", "rate_limit_storm", "download_abuse"]) {
    expect(src, `${t} is no longer raised by detect.ts`).toContain(`"${t}"`);
    types.add(t);
  }
  return [...types].sort();
}

describe("the dictionary", () => {
  it.each(detectableTypes())("has a summary and a next step for %s", (type) => {
    expect(Object.hasOwn(INCIDENT_COPY, type), `${type} falls back to the generic text`).toBe(true);
  });

  const lines: [string, string, string][] = [
    ...Object.entries(INCIDENT_COPY).flatMap(([type, c]): [string, string, string][] => [
      [`${type}.summary`, c.summary.en, c.summary.km],
      [`${type}.nextStep`, c.nextStep.en, c.nextStep.km],
    ]),
    ...Object.entries(MESSAGE_WORDS).map(([k, w]): [string, string, string] => [k, w.en, w.km]),
  ];

  it.each(lines)("%s exists in both languages, claims nothing and is safe to send", (_key, en, km) => {
    expect(en.trim()).not.toBe("");
    expect(km.trim()).not.toBe("");
    expect(km).toMatch(KHMER);
    expect(en).not.toMatch(KHMER);
    expect(en).not.toMatch(OVERCLAIM);
    expect(km).not.toMatch(OVERCLAIM);
    expect(checkSafeForTelegram(en)).toEqual({ safe: true });
    expect(checkSafeForTelegram(km)).toEqual({ safe: true });
    // One line: a summary has to survive a phone notification.
    expect(`${en}${km}`).not.toContain("\n");
  });

  it("marks every Khmer string for review by the library", () => {
    const src = readFileSync(join(process.cwd(), "lib/security/notify/format.ts"), "utf8");
    const unmarked = src
      .split("\n")
      .filter((l) => /\bkm: "/.test(l) && !l.includes("// REVIEW: Khmer wording"));
    expect(unmarked).toEqual([]);
  });

  it("answers for a type it has never seen, including an inherited key", () => {
    expect(incidentCopy("something_new")).toBe(INCIDENT_COPY.other);
    expect(incidentCopy("constructor")).toBe(INCIDENT_COPY.other);
  });
});

describe("message language", () => {
  it("both: a Khmer first line, then the English body", () => {
    const text = buildIncidentMessage(incident({ language: "both" }));
    const [first, second] = text.split("\n");
    expect(first).toBe(`${SEVERITY_TAGS[2]} — ${INCIDENT_COPY.rate_limit_storm.summary.km}`);
    expect(second).toBe(`${SEVERITY_TAGS[2]} — SECURITY INCIDENT`);
    expect(text).toContain("<b>Incident</b> SEC-20261220-001");
    // Exactly one Khmer line.
    expect(text.split("\n").filter((l) => KHMER.test(l))).toHaveLength(1);
  });

  it("en: no Khmer at all, and the default when no language is given", () => {
    const en = buildIncidentMessage(incident({ language: "en" }));
    expect(en).not.toMatch(KHMER);
    expect(buildIncidentMessage(incident())).toBe(en);
  });

  it("km: Khmer labels, with the technical values still in Latin script", () => {
    const text = buildIncidentMessage(incident({ language: "km" }));
    expect(text).toContain(`<b>${MESSAGE_WORDS.Incident.km}</b> SEC-20261220-001`);
    expect(text).toContain(`<b>${MESSAGE_WORDS.Clients.km}</b>`);
    expect(text).toContain(INCIDENT_COPY.rate_limit_storm.nextStep.km);
    for (const technical of ["SEV 2", "/api/search/native", "1247", "42/min", "§I13", "#a3f9"]) {
      expect(text).toContain(technical);
    }
    expect(text).not.toContain("<b>Incident</b>");
    expect(text).not.toContain("<b>Suggested</b>");
  });

  it.each(["en", "km", "both"] as const)("%s: every message passes the gate and fits", (language) => {
    const pipeline = buildPipelineDegradedMessage({
      eventsAffected: 2,
      deliveryFailures: 6,
      fallback: "the security console",
      baseUrl: "https://library.ptec.edu.kh",
      language,
    });
    const all = [
      ...Object.keys(INCIDENT_COPY).map((type) => buildIncidentMessage(incident({ type, language, quiet: true }))),
      buildIncidentMessage(incident({ language, severity: 1, escalatedFrom: 2 })),
      recovery(language),
      pipeline,
    ];
    for (const text of all) {
      expect(checkSafeForTelegram(text)).toEqual({ safe: true });
      expect(text.length).toBeLessThan(TELEGRAM_MAX_LENGTH);
      expect(text).not.toMatch(OVERCLAIM);
    }
  });

  it("recovery says 'no further events' in Khmer too, never that it was stopped", () => {
    const [first, second] = recovery("both").split("\n");
    expect(first).toContain(MESSAGE_WORDS.recoveredSummary.km);
    expect(first).toContain(INCIDENT_COPY.rate_limit_storm.summary.km);
    expect(second).toBe("✅ SECURITY INCIDENT RECOVERED");
    expect(recovery("km")).toContain(MESSAGE_WORDS.recoveryNote.km);
  });
});

describe("suggested next step", () => {
  it("is on the message, in plain words, with the runbook section", () => {
    const text = buildIncidentMessage(incident());
    expect(text).toContain("<b>Suggested</b> If this continues for more than 1 h, use Block client");
    expect(text).toContain("(I13)");
  });

  it("names only runbook sections that exist", () => {
    const runbooks = readFileSync(join(process.cwd(), "docs/RUNBOOKS.md"), "utf8");
    for (const [type, copy] of Object.entries(INCIDENT_COPY)) {
      for (const text of [copy.nextStep.en, copy.nextStep.km]) {
        for (const [, section] of text.matchAll(/\((I\d+)\)/g)) {
          expect(runbooks, `${type} cites ${section}`).toContain(`### ${section} `);
        }
      }
    }
  });
});

describe("recovery while a block is still in force (plan 2.4)", () => {
  const message = (language: AlertLanguage, block: { clients: number; until: Date } | null) =>
    buildRecoveryMessage({
      reference: "SEC-2026-12-21-001",
      severity: 2,
      type: "rate_limit_storm",
      title: "Rate-limit storm on one route",
      eventCount: 1204,
      firstSeen: new Date("2026-12-21T09:00:00Z"),
      recoveredAt: new Date("2026-12-21T10:00:00Z"),
      baseUrl: "https://library.example",
      language,
      block,
    });

  it("says so, in every language, without claiming more, and passes the privacy gate", () => {
    for (const language of ["en", "both", "km"] as const) {
      const text = message(language, { clients: 1, until: new Date("2026-12-21T11:00:00Z") });
      expect(text).toContain("1 client still blocked until 18:00. Requests refused by the block are not counted as events.");
      expect(text).not.toMatch(OVERCLAIM);
      expect(checkSafeForTelegram(text).safe).toBe(true);
    }
  });

  it("is absent when no block is active", () => {
    expect(message("en", null)).not.toContain("still blocked");
  });
});
