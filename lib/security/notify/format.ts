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

import type { AlertLanguage } from "../config";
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

export function formatRate(n: number): string {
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

export function profileRows(
  profile: AttackerProfile,
  refusedBy: string,
  language: AlertLanguage = "en",
): string[] {
  return profileFacts(profile, refusedBy).map((f) => row(labelIn(f.label, language), f.value));
}

export function refusedByLimiter(type: string): boolean {
  return type === "rate_limit_storm" || type === "download_abuse" || type === "rate_limited";
}

/** Who refused the evidence, in words that claim no more than happened. */
export function refusedByFor(type: string): string {
  return refusedByLimiter(type)
    ? "refused by the rate limiter"
    : "refused by an existing control";
}

// ─────────────────────────────────────────────────────────────────────────────
// Languages (plan 2.3) and suggested next steps (plan 2.5)
// ─────────────────────────────────────────────────────────────────────────────

/** One sentence in both languages. */
export interface Bilingual {
  en: string;
  km: string;
}

export interface IncidentCopy {
  /** What was observed, in one line. Claims a pattern, never an attacker. */
  summary: Bilingual;
  /** The first runbook step for this type, in words a duty librarian can act on. */
  nextStep: Bilingual;
}

/**
 * Per incident type. Technical words (route, Sev, runbook section, button
 * names) stay in Latin script in the Khmer text so they match the console.
 * `format.phase2.test.ts` fails when a type a detector can raise is missing,
 * when either language is blank, or when a line fails the privacy gate.
 */
export const INCIDENT_COPY: Record<string, IncidentCopy> = {
  brute_force: {
    summary: {
      en: "Repeated failed sign-in attempts on one account",
      km: "មានការព្យាយាមចូលគណនីមួយបរាជ័យម្ដងហើយម្ដងទៀត", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Check that no sign-in succeeded after the failures. If one did, reset that account's password and end its sessions (I8).",
      km: "ពិនិត្យថាគ្មានការចូលគណនីណាជោគជ័យបន្ទាប់ពីការបរាជ័យទាំងនេះ។ បើមាន សូមប្ដូរពាក្យសម្ងាត់គណនីនោះ និងបិទសម័យប្រើប្រាស់របស់វា (I8)។", // REVIEW: Khmer wording
    },
  },
  credential_stuffing: {
    summary: {
      en: "One client is trying to sign in to many accounts",
      km: "ម៉ាស៊ីនមួយកំពុងព្យាយាមចូលគណនីជាច្រើន", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Open the incident and look for any successful sign-in from the same client. If there is none, use Block client (I8).",
      km: "បើកឧប្បត្តិហេតុ ហើយរកមើលការចូលគណនីជោគជ័យពីម៉ាស៊ីនដដែល។ បើគ្មាន សូមប្រើ Block client (I8)។", // REVIEW: Khmer wording
    },
  },
  mfa_failure_spike: {
    summary: {
      en: "Second-factor codes are being rejected repeatedly",
      km: "លេខកូដផ្ទៀងផ្ទាត់ជំហានទីពីរត្រូវបានបដិសេធម្ដងហើយម្ដងទៀត", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Ask the account owner whether it was them. If not, their password is known to someone else: reset it now (I8).",
      km: "សួរម្ចាស់គណនីថាតើជាពួកគេឬទេ។ បើមិនមែន មានន័យថាអ្នកផ្សេងដឹងពាក្យសម្ងាត់៖ សូមប្ដូរវាភ្លាម (I8)។", // REVIEW: Khmer wording
    },
  },
  auth_anomaly: {
    summary: {
      en: "A sign-in succeeded after many failures",
      km: "មានការចូលគណនីជោគជ័យ បន្ទាប់ពីបរាជ័យច្រើនដង", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Contact the account owner by phone or in person. If it was not them, suspend the account and end its sessions (I8).",
      km: "ទាក់ទងម្ចាស់គណនីតាមទូរសព្ទ ឬដោយផ្ទាល់។ បើមិនមែនជាពួកគេ សូមផ្អាកគណនី និងបិទសម័យប្រើប្រាស់ (I8)។", // REVIEW: Khmer wording
    },
  },
  admin_auth_anomaly: {
    summary: {
      en: "Repeated refusals on the admin area",
      km: "មានការបដិសេធម្ដងហើយម្ដងទៀតនៅផ្នែករដ្ឋបាល", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Find out whether a colleague is missing a permission. If nobody recognises it, treat the account as compromised (I8).",
      km: "ពិនិត្យថាតើមានបុគ្គលិកណាខ្វះសិទ្ធិឬទេ។ បើគ្មាននរណាស្គាល់ សូមចាត់ទុកគណនីនោះថាអាចត្រូវបានគេលួចប្រើ (I8)។", // REVIEW: Khmer wording
    },
  },
  privilege_escalation: {
    summary: {
      en: "An account was given an admin role",
      km: "គណនីមួយត្រូវបានផ្ដល់តួនាទីជាអ្នកគ្រប់គ្រង", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Confirm the change with the person who made it, then acknowledge. If nobody made it, remove the role at once (I9).",
      km: "បញ្ជាក់ការផ្លាស់ប្ដូរនេះជាមួយអ្នកដែលបានធ្វើ រួចចុច Acknowledge។ បើគ្មាននរណាធ្វើ សូមដកតួនាទីនោះចេញភ្លាម (I9)។", // REVIEW: Khmer wording
    },
  },
  rate_limit_storm: {
    summary: {
      en: "Too many requests to one part of the site",
      km: "មានសំណើច្រើនហួសកម្រិតទៅកាន់ផ្នែកមួយនៃគេហទំព័រ", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "If this continues for more than 1 h, use Block client, or a Cloudflare Managed Challenge on the route (I13).",
      km: "បើបន្តលើសពី 1 ម៉ោង សូមប្រើ Block client ឬ Cloudflare Managed Challenge លើ route នោះ (I13)។", // REVIEW: Khmer wording
    },
  },
  download_abuse: {
    summary: {
      en: "Too many file or download requests",
      km: "មានសំណើទាញយកឯកសារច្រើនហួសកម្រិត", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Check whether it is a class on campus or one client. If it is one client, use Block client (I13).",
      km: "ពិនិត្យថាតើជាថ្នាក់រៀននៅក្នុងវិទ្យាស្ថាន ឬម៉ាស៊ីនតែមួយ។ បើម៉ាស៊ីនតែមួយ សូមប្រើ Block client (I13)។", // REVIEW: Khmer wording
    },
  },
  captcha_storm: {
    summary: {
      en: "Many failed CAPTCHA checks on the forms",
      km: "ការផ្ទៀងផ្ទាត់ CAPTCHA លើទម្រង់បែបបទបរាជ័យច្រើនខុសធម្មតា", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Check that the forms still work for a real person. If they do, no action is needed unless it continues tomorrow.",
      km: "សាកល្បងថាទម្រង់បែបបទនៅតែដំណើរការសម្រាប់មនុស្សពិត។ បើដំណើរការ មិនចាំបាច់ធ្វើអ្វីទេ លើកលែងតែវាបន្តដល់ថ្ងៃស្អែក។", // REVIEW: Khmer wording
    },
  },
  enumeration: {
    summary: {
      en: "One client is requesting many addresses that do not exist",
      km: "ម៉ាស៊ីនមួយកំពុងស្នើអាសយដ្ឋានជាច្រើនដែលមិនមាន", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Look at the routes on the incident page. If they look like a scan, use Block client.",
      km: "មើល route នៅលើទំព័រឧប្បត្តិហេតុ។ បើមើលទៅដូចជាការស្កេន សូមប្រើ Block client។", // REVIEW: Khmer wording
    },
  },
  injection_pattern: {
    summary: {
      en: "Requests that look like an attempt to inject code",
      km: "មានសំណើដែលមើលទៅដូចជាការព្យាយាមបញ្ចូលកូដ", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Read the signature class and the result on the incident page. If any request was not blocked, tell the developer today.",
      km: "មើលប្រភេទ signature និងលទ្ធផលនៅលើទំព័រឧប្បត្តិហេតុ។ បើសំណើណាមួយមិនត្រូវបានបដិសេធ សូមប្រាប់អ្នកអភិវឌ្ឍន៍នៅថ្ងៃនេះ។", // REVIEW: Khmer wording
    },
  },
  upload_abuse: {
    summary: {
      en: "Uploads are being rejected repeatedly",
      km: "ការផ្ទុកឯកសារឡើងត្រូវបានបដិសេធម្ដងហើយម្ដងទៀត", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Ask the staff member uploading what they see. If nobody is uploading, review the account on the incident page.",
      km: "សួរបុគ្គលិកដែលកំពុងផ្ទុកឯកសារថាឃើញអ្វី។ បើគ្មាននរណាកំពុងផ្ទុកទេ សូមពិនិត្យគណនីនៅលើទំព័រឧប្បត្តិហេតុ។", // REVIEW: Khmer wording
    },
  },
  malware_upload: {
    summary: {
      en: "A problem with malware scanning of an upload",
      km: "មានបញ្ហាទាក់ទងនឹងការស្កេនរកមេរោគលើឯកសារដែលផ្ទុកឡើង", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Do not open the file. Contact the person who uploaded it, and check that scanning is running (I12).",
      km: "កុំបើកឯកសារនោះ។ ទាក់ទងអ្នកដែលបានផ្ទុកវា ហើយពិនិត្យថាការស្កេនកំពុងដំណើរការ (I12)។", // REVIEW: Khmer wording
    },
  },
  cron_auth_failed: {
    summary: {
      en: "A scheduled-job address was called without the right key",
      km: "អាសយដ្ឋានការងារស្វ័យប្រវត្តិត្រូវបានហៅដោយគ្មានសោត្រឹមត្រូវ", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Check whether CRON_SECRET was changed in only one place. If it was not, rotate it (I10).",
      km: "ពិនិត្យថាតើ CRON_SECRET ត្រូវបានប្ដូរតែមួយកន្លែងឬទេ។ បើមិនមែន សូមប្ដូរវាថ្មី (I10)។", // REVIEW: Khmer wording
    },
  },
  rate_limiter_degraded: {
    summary: {
      en: "The rate limiter is running in its reduced fallback mode",
      km: "ប្រព័ន្ធកំណត់អត្រាកំពុងដំណើរការក្នុងរបៀបបម្រុង", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Check the database first: open /api/health and the server's disk space (I2).",
      km: "ពិនិត្យមូលដ្ឋានទិន្នន័យជាមុន៖ បើក /api/health និងមើលទំហំថាសរបស់ម៉ាស៊ីនបម្រើ (I2)។", // REVIEW: Khmer wording
    },
  },
  lockdown_blocked: {
    summary: {
      en: "An emergency lockdown switch is refusing requests",
      km: "កុងតាក់បិទបន្ទាន់កំពុងបដិសេធសំណើ", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Confirm that a lockdown was declared. If it was not, find who set the environment variable and treat this as Sev 1.",
      km: "បញ្ជាក់ថាមានការប្រកាសបិទបន្ទាន់។ បើគ្មាន សូមរកអ្នកដែលបានកំណត់ environment variable ហើយចាត់ទុកជា Sev 1។", // REVIEW: Khmer wording
    },
  },
  security_spike: {
    summary: {
      en: "A sudden burst of one kind of security event",
      km: "មានការកើនឡើងភ្លាមៗនៃព្រឹត្តិការណ៍សុវត្ថិភាពមួយប្រភេទ", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Open the incident and check whether the burst is still going. One short burst usually needs no action.",
      km: "បើកឧប្បត្តិហេតុ ហើយពិនិត្យថាតើវានៅបន្តឬទេ។ ការកើនឡើងខ្លីតែម្ដង ជាធម្មតាមិនចាំបាច់ធ្វើអ្វីទេ។", // REVIEW: Khmer wording
    },
  },
  other: {
    summary: {
      en: "A security incident was opened",
      km: "ឧប្បត្តិហេតុសុវត្ថិភាពមួយត្រូវបានបើក", // REVIEW: Khmer wording
    },
    nextStep: {
      en: "Open the incident and read the detection reason before acting.",
      km: "បើកឧប្បត្តិហេតុ ហើយអានមូលហេតុមុនពេលធ្វើសកម្មភាព។", // REVIEW: Khmer wording
    },
  },
};

export function incidentCopy(type: string): IncidentCopy {
  return Object.hasOwn(INCIDENT_COPY, type) ? INCIDENT_COPY[type] : INCIDENT_COPY.other;
}

/**
 * Words around an incident: field labels, headings and fixed sentences. The
 * Khmer half of a label is used only when the language is `km`; `both` keeps
 * English labels under a Khmer first line.
 */
export const MESSAGE_WORDS = {
  securityIncident: { en: "SECURITY INCIDENT", km: "ឧប្បត្តិហេតុសុវត្ថិភាព" }, // REVIEW: Khmer wording
  securityIncidentEscalated: { en: "SECURITY INCIDENT ESCALATED", km: "ឧប្បត្តិហេតុសុវត្ថិភាពកាន់តែធ្ងន់ធ្ងរ" }, // REVIEW: Khmer wording
  securityIncidentRecovered: { en: "SECURITY INCIDENT RECOVERED", km: "ឧប្បត្តិហេតុសុវត្ថិភាពបានស្ងប់" }, // REVIEW: Khmer wording
  recoveredSummary: { en: "No further events", km: "គ្មានព្រឹត្តិការណ៍បន្ថែមទៀតទេ" }, // REVIEW: Khmer wording
  pipelineSummary: { en: "Security alerts are not being delivered", km: "ការជូនដំណឹងសុវត្ថិភាពមិនត្រូវបានបញ្ជូនដល់ទេ" }, // REVIEW: Khmer wording
  Incident: { en: "Incident", km: "ឧប្បត្តិហេតុ" }, // REVIEW: Khmer wording
  Type: { en: "Type", km: "ប្រភេទ" }, // REVIEW: Khmer wording
  Service: { en: "Service", km: "ផ្នែក" }, // REVIEW: Khmer wording
  Risk: { en: "Risk", km: "ហានិភ័យ" }, // REVIEW: Khmer wording
  Events: { en: "Events", km: "ព្រឹត្តិការណ៍" }, // REVIEW: Khmer wording
  Status: { en: "Status", km: "ស្ថានភាព" }, // REVIEW: Khmer wording
  "Last seen": { en: "Last seen", km: "ឃើញចុងក្រោយ" }, // REVIEW: Khmer wording
  Escalated: { en: "Escalated", km: "ឡើងកម្រិត" }, // REVIEW: Khmer wording
  Clients: { en: "Clients", km: "ម៉ាស៊ីន" }, // REVIEW: Khmer wording
  Rate: { en: "Rate", km: "អត្រា" }, // REVIEW: Khmer wording
  Agents: { en: "Agents", km: "កម្មវិធី" }, // REVIEW: Khmer wording
  Origin: { en: "Origin", km: "ប្រទេស" }, // REVIEW: Khmer wording
  Pattern: { en: "Pattern", km: "លំនាំ" }, // REVIEW: Khmer wording
  Refused: { en: "Refused", km: "បានបដិសេធ" }, // REVIEW: Khmer wording
  Detected: { en: "Detected", km: "បានរកឃើញ" }, // REVIEW: Khmer wording
  Response: { en: "Response", km: "ការឆ្លើយតប" }, // REVIEW: Khmer wording
  Suggested: { en: "Suggested", km: "ការណែនាំ" }, // REVIEW: Khmer wording
  Duration: { en: "Duration", km: "រយៈពេល" }, // REVIEW: Khmer wording
  "Peak rate": { en: "Peak rate", km: "អត្រាខ្ពស់បំផុត" }, // REVIEW: Khmer wording
  "Acknowledged by": { en: "Acknowledged by", km: "បានទទួលស្គាល់ដោយ" }, // REVIEW: Khmer wording
  Recovered: { en: "Recovered", km: "បានស្ងប់" }, // REVIEW: Khmer wording
  Block: { en: "Block", km: "ការទប់ស្កាត់" }, // REVIEW: Khmer wording
  quietNote: {
    en: "Sent without a notification sound: no user impact seen, digest severity.",
    km: "ផ្ញើដោយគ្មានសំឡេង៖ មិនឃើញផលប៉ះពាល់ដល់អ្នកប្រើទេ។", // REVIEW: Khmer wording
  },
  recoveryNote: {
    en: "No further events within the quiet period. The incident stopped producing evidence — this is not a claim that it was blocked or remediated.",
    km: "គ្មានព្រឹត្តិការណ៍បន្ថែមទៀតក្នុងរយៈពេលរង់ចាំ។ នេះមិនមែនមានន័យថាវាត្រូវបានទប់ស្កាត់ ឬដោះស្រាយរួចទេ។", // REVIEW: Khmer wording
  },
  openIncident: { en: "Open incident", km: "បើកឧប្បត្តិហេតុ" }, // REVIEW: Khmer wording
} satisfies Record<string, Bilingual>;

type WordKey = keyof typeof MESSAGE_WORDS;

/** A label or fixed sentence. Only `km` replaces the English. */
function word(key: WordKey, language: AlertLanguage): string {
  return MESSAGE_WORDS[key][language === "km" ? "km" : "en"];
}

/** Translate a label that came from {@link profileFacts}. */
function labelIn(label: string, language: AlertLanguage): string {
  return Object.hasOwn(MESSAGE_WORDS, label) ? word(label as WordKey, language) : label;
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
  /** Defaults to English; the transport passes SECURITY_ALERT_LANGUAGE. */
  language?: AlertLanguage;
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
  /**
   * A block an administrator placed from this incident that is still in force
   * (plan 2.4). Without this line "no further events" would read as the client
   * having left, when it may only be refused.
   */
  block?: { clients: number; until: Date } | null;
  language?: AlertLanguage;
}

function incidentUrl(baseUrl: string, reference: string): string {
  return `${baseUrl.replace(/\/$/, "")}/admin/security/incidents/${encodeURIComponent(reference)}`;
}

/** One "Label: value" line. Compact — Telegram is read on a phone (§40). */
export function row(label: string, value: string): string {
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
  const language = input.language ?? "en";
  const tag = SEVERITY_TAGS[input.severity];
  const copy = incidentCopy(input.type);
  const heading = word(input.escalatedFrom ? "securityIncidentEscalated" : "securityIncident", language);
  const label = (key: WordKey, value: string) => row(word(key, language), value);

  const lines: string[] = [
    // The Khmer line comes FIRST so the phone's notification preview shows it.
    ...(language === "en" ? [] : [`${tag} — ${escapeHtml(copy.summary.km)}`]),
    language === "km" ? heading : `${tag} — ${heading}`,
    `<b>${escapeHtml(input.title)}</b>`,
    "",
    label("Incident", input.reference),
    label("Type", humanType(input.type)),
    label("Service", input.service),
    label("Risk", `${input.riskScore}/100`),
    label("Events", String(input.eventCount)),
    label("Status", input.status.toUpperCase()),
  ];

  if (input.now) {
    lines.push(label("Last seen", formatAgo(input.now.getTime() - input.lastSeen.getTime())));
  }

  if (input.escalatedFrom) {
    lines.push(label("Escalated", `Sev ${input.escalatedFrom} → Sev ${input.severity}`));
  }

  if (input.profile) lines.push("", ...profileRows(input.profile, refusedByFor(input.type), language));

  if (input.related?.length) {
    lines.push("");
    for (const r of input.related.slice(0, 5)) {
      lines.push(row("Related:", `${r.reference} (${r.title}, ${r.eventCount} events)`));
    }
  }

  lines.push(
    "",
    label("Detected", timestamps(input.firstSeen)),
    "",
    `<i>${escapeHtml(input.detectionReason)}</i>`,
    "",
    label("Response", SEVERITY_MEANING[input.severity]),
    label("Suggested", copy.nextStep[language === "km" ? "km" : "en"]),
    ...(input.quiet && !input.escalatedFrom ? [`🔕 <i>${escapeHtml(word("quietNote", language))}</i>`] : []),
    openIncidentLink(input, language),
  );

  if (input.runbook) lines.push(`📕 Runbook: <code>${escapeHtml(input.runbook)}</code>`);

  return lines.join("\n");
}

function openIncidentLink(input: { baseUrl: string; reference: string }, language: AlertLanguage): string {
  const href = escapeAttribute(incidentUrl(input.baseUrl, input.reference));
  return `🔗 <a href="${href}">${escapeHtml(word("openIncident", language))}</a>`;
}

/**
 * The recovery message. Sent at most once per incident.
 *
 * "No further events" is the honest claim: the detectors observe attacks, not
 * attackers, so quiet is evidence that it stopped — not evidence that we
 * stopped it.
 */
export function buildRecoveryMessage(input: RecoveryMessageInput): string {
  const language = input.language ?? "en";
  const duration = formatDuration(input.recoveredAt.getTime() - input.firstSeen.getTime());
  const p = input.profile;
  const label = (key: WordKey, value: string) => row(word(key, language), value);
  return [
    ...(language === "en"
      ? []
      : [`✅ ${escapeHtml(MESSAGE_WORDS.recoveredSummary.km)}: ${escapeHtml(incidentCopy(input.type).summary.km)}`]),
    language === "km"
      ? word("securityIncidentRecovered", language)
      : `✅ ${word("securityIncidentRecovered", language)}`,
    `<b>${escapeHtml(input.title)}</b>`,
    "",
    label("Incident", input.reference),
    label("Type", humanType(input.type)),
    label("Duration", duration),
    label("Events", String(input.eventCount)),
    ...(p
      ? [
          label("Peak rate", `${formatRate(p.peakPerMinute)}/min`),
          ...(p.distinctClients > 0 ? [label("Clients", `${p.distinctClients} distinct`)] : []),
          label("Refused", `${formatShare(p.refusedShare)} of recorded events were ${refusedByFor(input.type)}`),
        ]
      : []),
    ...(input.acknowledged
      ? [label("Acknowledged by", `${roleLabel(input.acknowledged.role)} at ${localTime(input.acknowledged.at)}`)]
      : []),
    ...(input.block
      ? [
          label(
            "Block",
            `${input.block.clients} client${input.block.clients === 1 ? "" : "s"} still blocked until ${localTime(input.block.until)}. Requests refused by the block are not counted as events.`,
          ),
        ]
      : []),
    label("Recovered", timestamps(input.recoveredAt)),
    "",
    `<i>${escapeHtml(word("recoveryNote", language))}</i>`,
    openIncidentLink(input, language),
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
  language?: AlertLanguage;
}): string {
  return [
    ...((input.language ?? "en") === "en"
      ? []
      : [`${SEVERITY_TAGS[2]} — ${escapeHtml(MESSAGE_WORDS.pipelineSummary.km)}`]),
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
