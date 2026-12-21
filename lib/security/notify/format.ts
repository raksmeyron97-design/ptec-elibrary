/**
 * Telegram message formatting for security incidents.
 *
 * PURE. No network, no env, no secrets — everything the message needs is an
 * argument. That is what lets the privacy rules below be *tested* rather than
 * merely asserted in a comment.
 *
 * ── Why this file and not scripts/ops/alert-telegram.mjs ────────────────────
 * That script stays the transport for BOX and CI callers (backup jobs, GitHub
 * Actions): Node builtins only, reads credentials from a `.env` file on disk.
 * The production container has env vars but not the repo, so the app runtime
 * cannot use it. This module is the app-side formatter; `telegram.ts` beside
 * it is the app-side transport. They share the bot, the chat, the severity
 * tags and the timestamp format — `notify.parity.test.ts` reads the script's
 * source and fails if the two drift.
 *
 * ── The privacy contract (§27, catalog hygiene rule 6) ──────────────────────
 * A Telegram message may contain: severity, event type, risk, counts, service,
 * route shape, incident reference, request id, timestamps, and links.
 * It may NOT contain: credentials, tokens, cookies, email addresses, account
 * names, raw IPs, message bodies, or matched attack payloads. Everything that
 * could carry one of those has already been scrubbed by
 * `lib/security/model.ts`; `assertSafeForTelegram()` here is the last gate.
 */

import type { Severity } from "../model";
import type { AttackerProfile, AttackPattern } from "../profile";

export const SEVERITY_TAGS: Record<Severity, string> = {
  1: "🚨 SEV 1",
  2: "⚠️ SEV 2",
  3: "🔔 SEV 3",
  4: "ℹ️ SEV 4",
};

export const SEVERITY_MEANING: Record<Severity, string> = {
  1: "Critical — act immediately, any hour",
  2: "High — same working day",
  3: "Medium — next working day",
  4: "Informational — weekly review",
};

/**
 * Escape TEXT content. Telegram's HTML parse mode needs exactly these three,
 * and this matches `scripts/ops/alert-telegram.mjs` character for character
 * (pinned by the parity test).
 *
 * NOT sufficient for an attribute value — see {@link escapeAttribute}.
 */
export function escapeHtml(value: unknown): string {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Escape a value going inside an HTML ATTRIBUTE, e.g. `href="…"`.
 *
 * Text escaping is not enough here: it leaves `"` intact, so a quote in the
 * value closes the attribute early and everything after it is parsed as
 * markup. CodeQL flagged exactly this on the three `<a href>` sites below
 * (js/incomplete-html-attribute-sanitization), and it was right — the URLs are
 * built from `SITE_URL`, which is environment-supplied, so "we construct it
 * ourselves" is not the same as "it cannot contain a quote".
 *
 * Single quotes are escaped too, so the function is safe for either delimiter.
 */
export function escapeAttribute(value: unknown): string {
  return escapeHtml(value).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/**
 * Phnom Penh wall clock beside UTC — responders think in local time, and
 * post-incident review happens in UTC. Cambodia has no DST, but `Intl` is used
 * rather than a fixed offset because this runs once per alert, not per event.
 */
export function timestamps(date: Date): string {
  const utc = `${date.toISOString().replace("T", " ").slice(0, 19)} UTC`;
  const local = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Phnom_Penh",
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
  return `${local} Phnom Penh · ${utc}`;
}

/** "8m 41s" — the shape the brief's recovery example uses. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  if (minutes) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

/** Title case for an event type: "privilege_escalation" → "Privilege escalation". */
export function humanType(type: string): string {
  const words = type.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "3 min ago" — coarse on purpose: the message is edited at most once a pass. */
export function formatAgo(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ${minutes % 60} min ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

/** 0.913 → "91 %". Shares below 1 % but above zero read "<1 %", never "0 %". */
export function formatShare(share: number): string {
  if (share > 0 && share < 0.005) return "<1 %";
  return `${Math.round(share * 100)} %`;
}

function formatRate(n: number): string {
  return n >= 10 || Number.isInteger(n) ? String(Math.round(n)) : n.toFixed(1);
}

export const PATTERN_LABEL: Record<AttackPattern, string> = {
  concentrated: "one bot (concentrated)",
  several: "several clients",
  distributed: "distributed",
  unknown: "unknown (no client hash recorded)",
};

/** A child incident shown on its parent's message. */
export interface RelatedIncident {
  reference: string;
  title: string;
  eventCount: number;
}

/**
 * The attacker summary as label/value pairs — ONE definition, rendered as text
 * rows in Telegram and as a definition list on the incident page, so the two
 * cannot describe the same incident differently. Counts, shares, closed-list
 * labels, validated country codes and a four-character client handle — nothing
 * else can reach here, because the profile was re-validated by `readProfile()`.
 */
export function profileFacts(
  profile: AttackerProfile,
  refusedBy: string,
): { label: string; value: string }[] {
  const facts: { label: string; value: string }[] = [];
  if (profile.distinctClients > 0) {
    const top =
      profile.topClientShare !== null && profile.topClientHandle
        ? ` · top client ${formatShare(profile.topClientShare)} (${profile.topClientHandle})`
        : "";
    facts.push({ label: "Clients", value: `${profile.distinctClients} distinct${top}` });
  }
  facts.push({
    label: "Rate",
    value: `peak ${formatRate(profile.peakPerMinute)}/min · avg ${formatRate(profile.avgPerMinute)}/min`,
  });
  if (profile.uaFamilies.length) {
    facts.push({
      label: "Agents",
      value: profile.uaFamilies.map((f) => `${f.label} ${formatShare(f.share)}`).join(", "),
    });
  }
  if (profile.countries.length) {
    facts.push({
      label: "Origin",
      value: profile.countries.map((c) => `${c.code} ${formatShare(c.share)}`).join(", "),
    });
  }
  facts.push({ label: "Pattern", value: PATTERN_LABEL[profile.pattern] });
  facts.push({ label: "Refused", value: `${formatShare(profile.refusedShare)} ${refusedBy}` });
  return facts;
}

export function profileRows(profile: AttackerProfile, refusedBy: string): string[] {
  return profileFacts(profile, refusedBy).map((f) => row(f.label, f.value));
}

/** Who refused the evidence, in words that claim no more than happened. */
export function refusedByFor(type: string): string {
  return type === "rate_limit_storm" || type === "download_abuse" || type === "rate_limited"
    ? "refused by the rate limiter"
    : "refused by an existing control";
}

export interface IncidentMessageInput {
  reference: string;
  severity: Severity;
  type: string;
  title: string;
  category: string;
  service: string;
  riskScore: number;
  status: string;
  eventCount: number;
  firstSeen: Date;
  lastSeen: Date;
  detectionReason: string;
  runbook?: string | null;
  /** Absolute base URL of the site, e.g. https://library.ptec.edu.kh. */
  baseUrl: string;
  /** Present only for a re-alert. */
  escalatedFrom?: Severity | null;
  /** Attacker summary (plan 1.4). */
  profile?: AttackerProfile | null;
  /** Child incidents linked to this one, shown on edits (plan 1.1). */
  related?: RelatedIncident[];
  /** Render "last seen N min ago" relative to this clock (plan 1.6). */
  now?: Date;
  /** Sent once without a notification sound (downgraded storm). */
  quiet?: boolean;
}

export interface RecoveryMessageInput {
  reference: string;
  severity: Severity;
  type: string;
  title: string;
  eventCount: number;
  firstSeen: Date;
  recoveredAt: Date;
  baseUrl: string;
  /** Peak rate, distinct clients and share refused (plan 1.7). */
  profile?: AttackerProfile | null;
  /**
   * The ROLE of the admin who acknowledged the incident, never their name or
   * id (`admin`, `librarian`, …), and when.
   */
  acknowledged?: { role: string | null; at: Date } | null;
}

function incidentUrl(baseUrl: string, reference: string): string {
  return `${baseUrl.replace(/\/$/, "")}/admin/security/incidents/${encodeURIComponent(reference)}`;
}

/** One "Label: value" line. Compact — Telegram is read on a phone (§40). */
function row(label: string, value: string): string {
  return `<b>${escapeHtml(label)}</b> ${escapeHtml(value)}`;
}

/**
 * The alert message.
 *
 * Deliberately says what the evidence supports and no more: "pattern
 * detected", "possible", "blocked" — never "attack prevented" or "hacker
 * detected" (§42). The `detectionReason` comes from the detector and already
 * carries the numbers that fired.
 */
export function buildIncidentMessage(input: IncidentMessageInput): string {
  const tag = SEVERITY_TAGS[input.severity];
  const heading = input.escalatedFrom
    ? `${tag} — SECURITY INCIDENT ESCALATED`
    : `${tag} — SECURITY INCIDENT`;

  const lines: string[] = [
    `${heading}`,
    `<b>${escapeHtml(input.title)}</b>`,
    "",
    row("Incident", input.reference),
    row("Type", humanType(input.type)),
    row("Service", input.service),
    row("Risk", `${input.riskScore}/100`),
    row("Events", String(input.eventCount)),
    row("Status", input.status.toUpperCase()),
  ];

  if (input.now) {
    lines.push(row("Last seen", formatAgo(input.now.getTime() - input.lastSeen.getTime())));
  }

  if (input.escalatedFrom) {
    lines.push(row("Escalated", `Sev ${input.escalatedFrom} → Sev ${input.severity}`));
  }

  if (input.profile) lines.push("", ...profileRows(input.profile, refusedByFor(input.type)));

  if (input.related?.length) {
    lines.push("");
    for (const r of input.related.slice(0, 5)) {
      lines.push(row("Related:", `${r.reference} (${r.title}, ${r.eventCount} events)`));
    }
  }

  lines.push(
    "",
    row("Detected", timestamps(input.firstSeen)),
    "",
    `<i>${escapeHtml(input.detectionReason)}</i>`,
    "",
    row("Response", SEVERITY_MEANING[input.severity]),
    ...(input.quiet && !input.escalatedFrom
      ? ["🔕 <i>Sent without a notification sound: no user impact seen, digest severity.</i>"]
      : []),
    `🔗 <a href="${escapeAttribute(incidentUrl(input.baseUrl, input.reference))}">Open incident</a>`,
  );

  if (input.runbook) lines.push(`📕 Runbook: <code>${escapeHtml(input.runbook)}</code>`);

  return lines.join("\n");
}

/**
 * The recovery message. Sent at most once per incident.
 *
 * "No further events" is the honest claim: the detectors observe attacks, not
 * attackers, so quiet is evidence that it stopped — not evidence that we
 * stopped it.
 */
export function buildRecoveryMessage(input: RecoveryMessageInput): string {
  const duration = formatDuration(input.recoveredAt.getTime() - input.firstSeen.getTime());
  const p = input.profile;
  return [
    "✅ SECURITY INCIDENT RECOVERED",
    `<b>${escapeHtml(input.title)}</b>`,
    "",
    row("Incident", input.reference),
    row("Type", humanType(input.type)),
    row("Duration", duration),
    row("Events", String(input.eventCount)),
    ...(p
      ? [
          row("Peak rate", `${formatRate(p.peakPerMinute)}/min`),
          ...(p.distinctClients > 0 ? [row("Clients", `${p.distinctClients} distinct`)] : []),
          row("Refused", `${formatShare(p.refusedShare)} of recorded events were ${refusedByFor(input.type)}`),
        ]
      : []),
    ...(input.acknowledged
      ? [row("Acknowledged by", `${roleLabel(input.acknowledged.role)} at ${localTime(input.acknowledged.at)}`)]
      : []),
    row("Recovered", timestamps(input.recoveredAt)),
    "",
    "<i>No further events within the quiet period. The incident stopped producing evidence — this is not a claim that it was blocked or remediated.</i>",
    `🔗 <a href="${escapeAttribute(incidentUrl(input.baseUrl, input.reference))}">Open incident</a>`,
  ].join("\n");
}

/** "an admin" — a role in words. Never a name: the role is all the chat needs. */
export function roleLabel(role: string | null | undefined): string {
  switch (role) {
    case "super_admin":
      return "a super admin";
    case "admin":
      return "an admin";
    case "librarian":
      return "a librarian";
    case "staff":
      return "a staff member";
    default:
      return "an operator";
  }
}

function localTime(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Phnom_Penh",
    timeStyle: "short",
  }).format(date);
}

// ─────────────────────────────────────────────────────────────────────────────
// Link buttons (plan 1.8)
// ─────────────────────────────────────────────────────────────────────────────

/** The actions an alert links to. Each opens a CONFIRM dialog — never acts. */
export const INCIDENT_LINK_ACTIONS = ["acknowledge", "silence", "block"] as const;
export type IncidentLinkAction = (typeof INCIDENT_LINK_ACTIONS)[number];

/** Validate `?action=` from a URL. Anything unrecognised opens nothing. */
export function readIncidentLinkAction(value: unknown): IncidentLinkAction | null {
  return (INCIDENT_LINK_ACTIONS as readonly unknown[]).includes(value) ? (value as IncidentLinkAction) : null;
}

export interface InlineKeyboard {
  inline_keyboard: { text: string; url: string }[][];
}

/**
 * Telegram URL buttons for an incident: Open, Acknowledge, Silence 1 h, and
 * Block client when there is a top client to block.
 *
 * URL buttons only (decision D2 stands): every button opens the admin console,
 * where login, MFA, role checks and the audit log apply exactly as before. The
 * console reads `?action=` and opens a confirm dialog; nothing acts on load.
 *
 * Returns null unless the base URL is https: Telegram refuses a button whose
 * URL is http or localhost with a 400, which would lose the whole alert.
 * These URLs travel in JSON, not HTML, so they are percent-encoded rather
 * than entity-escaped (an `&amp;` here would reach the browser literally).
 */
export function buildIncidentKeyboard(input: {
  baseUrl: string;
  reference: string;
  hasTopClient: boolean;
}): InlineKeyboard | null {
  let base: URL;
  try {
    base = new URL(incidentUrl(input.baseUrl, input.reference));
  } catch {
    return null;
  }
  if (base.protocol !== "https:" || base.hostname === "localhost") return null;
  const link = (action?: IncidentLinkAction) => {
    const url = new URL(base.toString());
    if (action) url.searchParams.set("action", action);
    return url.toString();
  };
  const second: { text: string; url: string }[] = [{ text: "Silence 1 h", url: link("silence") }];
  if (input.hasTopClient) second.push({ text: "Block client", url: link("block") });
  return {
    inline_keyboard: [
      [
        { text: "Open incident", url: link() },
        { text: "Acknowledge", url: link("acknowledge") },
      ],
      second,
    ],
  };
}

/**
 * The alert-pipeline meta-alert (§41): security events are being recorded, but
 * nobody is being told. Sent through the same channel that is failing, on the
 * chance that it has recovered — and recorded either way.
 */
export function buildPipelineDegradedMessage(input: {
  eventsAffected: number;
  deliveryFailures: number;
  fallback: string;
  baseUrl: string;
}): string {
  return [
    `${SEVERITY_TAGS[2]} — ALERT PIPELINE DEGRADED`,
    "<b>Security alerts are not being delivered</b>",
    "",
    row("Incidents affected", String(input.eventsAffected)),
    row("Delivery failures", String(input.deliveryFailures)),
    row("Fallback", input.fallback),
    "",
    "<i>Detection and recording are working; only the notification channel is failing. Check the incident list directly.</i>",
    `🔗 <a href="${escapeAttribute(`${input.baseUrl.replace(/\/$/, "")}/admin/security`)}">Open security console</a>`,
  ].join("\n");
}

// ─────────────────────────────────────────────────────────────────────────────
// The last gate
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Patterns that must never appear in an outbound message. This is a backstop,
 * not the primary control — `sanitizeText`/`sanitizeMetadata` in
 * `lib/security/model.ts` already scrubbed everything on the way in. It exists
 * because a single careless template literal in a future detector is all it
 * would take, and a leak into a chat group is not recoverable.
 */
const FORBIDDEN: { re: RegExp; label: string }[] = [
  { re: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./, label: "a JWT" },
  { re: /\bsb[ps]?_[A-Za-z0-9_-]{20,}/, label: "a Supabase key" },
  { re: /\bAIza[0-9A-Za-z_-]{20,}/, label: "a Google API key" },
  { re: /\bghp_[A-Za-z0-9]{20,}/, label: "a GitHub token" },
  { re: /\b\d{8,10}:[A-Za-z0-9_-]{30,}/, label: "a Telegram bot token" },
  { re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, label: "an email address" },
  { re: /\b(?:password|passwd|secret|api[_-]?key|bearer)\s*[:=]\s*\S/i, label: "a labelled credential" },
  // A public IPv4. Private/loopback addresses are allowed: they appear in
  // SSRF signature names and carry no personal information.
  { re: /\b(?!10\.|127\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/, label: "a raw IP address" },
  { re: /<\s*script|javascript:|\bUNION\s+SELECT\b/i, label: "an attack payload" },
];

export interface SafetyVerdict {
  safe: boolean;
  violation?: string;
}

/** Check a composed message against the privacy contract. */
export function checkSafeForTelegram(message: string): SafetyVerdict {
  for (const { re, label } of FORBIDDEN) {
    if (re.test(message)) return { safe: false, violation: label };
  }
  return { safe: true };
}

/**
 * Redact rather than refuse. An alert that cannot be sent is worse than an
 * alert with a redacted field: the operator still needs to know an incident
 * opened. The violation is reported to the caller so it can be logged as a
 * bug in whichever detector produced it.
 */
export function redactForTelegram(message: string): { text: string; redacted: string[] } {
  const redacted: string[] = [];
  let text = message;
  for (const { re, label } of FORBIDDEN) {
    const global = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
    if (global.test(text)) {
      redacted.push(label);
      text = text.replace(new RegExp(re.source, `${re.flags.replace("g", "")}g`), "[redacted]");
    }
  }
  return { text, redacted };
}

/** Telegram rejects messages over 4096 characters. */
export const TELEGRAM_MAX_LENGTH = 4096;

export function clampToTelegramLimit(message: string): string {
  if (message.length <= TELEGRAM_MAX_LENGTH) return message;
  return `${message.slice(0, TELEGRAM_MAX_LENGTH - 20)}\n…(truncated)`;
}
