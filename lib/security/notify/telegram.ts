import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { serverSupabaseUrl } from "@/lib/supabase/origin";
import { SITE_URL } from "@/lib/seo/site";
import { logSecurityEvent } from "@/lib/security-log";
import { alertLanguage, alertMaxAttempts, telegramTopicId } from "../config";
import {
  buildIncidentKeyboard,
  buildIncidentMessage,
  buildPipelineDegradedMessage,
  buildRecoveryMessage,
  checkSafeForTelegram,
  clampToTelegramLimit,
  redactForTelegram,
  type InlineKeyboard,
  type RelatedIncident,
} from "./format";
import type { Severity } from "../model";
import type { AttackerProfile } from "../profile";

/**
 * App-side Telegram transport for security incidents.
 *
 * ── Not a second alert system ───────────────────────────────────────────────
 * Same bot, same chat, same severity vocabulary as
 * `scripts/ops/alert-telegram.mjs` (pinned by `format.test.ts`). The CLI stays
 * the sender for box jobs and GitHub Actions, which cannot import TypeScript
 * and read credentials from a `.env` file on disk. The production container has
 * env vars but not the repo, so the app needs this one. Formatting and policy
 * are shared; only the credential path differs.
 *
 * ── Failure posture (§30) ───────────────────────────────────────────────────
 * A broken Telegram must never damage the application, and must never make an
 * incident disappear:
 *   • the incident is already persisted before this is called;
 *   • every attempt is recorded in `alert_deliveries`, success or not;
 *   • a permanent failure emits `alert_delivery_failed`, which the detection
 *     pass promotes to an `alert_pipeline_degraded` incident (§41);
 *   • nothing here throws, and nothing here is awaited by a user request.
 */

const TELEGRAM_TIMEOUT_MS = 15_000;

export type DeliveryKind = "alert" | "recovery" | "escalation" | "digest" | "test";
export type DeliveryStatus = "sent" | "failed" | "suppressed" | "skipped";

export interface DeliveryResult {
  status: DeliveryStatus;
  attempts: number;
  errorClass?: string;
  latencyMs?: number;
  /** Set when the privacy gate had to remove something — a detector bug. */
  redacted?: string[];
  /** Telegram's id for the sent message — what edits and replies refer to. */
  messageId?: number | null;
}

function serviceClient(): SupabaseClient | null {
  const url = serverSupabaseUrl();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/**
 * Classify a failure into a short, non-sensitive label. Telegram's response
 * body can echo the message back, so it is never stored — only the class.
 */
function classifyError(status: number | null, error?: unknown): string {
  if (status === 401 || status === 403) return "auth_rejected";
  if (status === 400) return "bad_request";
  if (status === 429) return "rate_limited";
  if (status && status >= 500) return `upstream_${status}`;
  if (status) return `http_${status}`;
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (/abort|timeout/i.test(message)) return "timeout";
  if (/fetch|network|ENOTFOUND|ECONNREFUSED/i.test(message)) return "unreachable";
  return "unknown";
}

/** Retry only what retrying can fix. A 400 will be a 400 forever. */
function isRetryable(errorClass: string): boolean {
  return (
    errorClass === "timeout" ||
    errorClass === "unreachable" ||
    errorClass === "rate_limited" ||
    errorClass.startsWith("upstream_")
  );
}

/** Outcome of one Bot API call. `description` is read only to classify — never stored. */
type TelegramCall =
  | { ok: true; messageId: number | null }
  | { ok: false; errorClass: string; description: string };

/**
 * The forum topic no longer exists, was closed, or the chat is not a forum.
 * The message is still deliverable: to the main chat.
 */
function isTopicError(description: string): boolean {
  return /message thread not found|TOPIC_(?:CLOSED|DELETED|ID_INVALID)|not a forum/i.test(description);
}

/** Parse a response body without letting a malformed one throw. */
async function readJson(res: Response): Promise<unknown> {
  try {
    return typeof res.json === "function" ? await res.json() : null;
  } catch {
    return null;
  }
}

async function callTelegram(
  token: string,
  method: "sendMessage" | "editMessageText",
  body: Record<string, unknown>,
): Promise<TelegramCall> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TELEGRAM_TIMEOUT_MS);
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    // The body is parsed for exactly two things: the new message's id, and
    // Telegram's error description so "message is not modified" can be told
    // apart from a real failure. Neither the body nor the description is
    // written anywhere — they can echo the message back.
    const json = (await readJson(res)) as
      | { result?: { message_id?: unknown }; description?: unknown }
      | null;
    if (res.ok) {
      const id = json?.result?.message_id;
      return { ok: true, messageId: typeof id === "number" && Number.isSafeInteger(id) ? id : null };
    }
    return {
      ok: false,
      errorClass: classifyError(res.status),
      description: typeof json?.description === "string" ? json.description : "",
    };
  } catch (e) {
    return { ok: false, errorClass: classifyError(null, e), description: "" };
  } finally {
    clearTimeout(timer);
  }
}

/** A missing column means migration 0188 has not been applied yet. */
function isMissingColumn(code: string | undefined): boolean {
  return code === "42703" || code === "PGRST204";
}

/** Record one delivery attempt. Best-effort: a missing table must not throw. */
async function recordDelivery(
  incidentId: string | null,
  kind: DeliveryKind,
  result: DeliveryResult,
): Promise<void> {
  const db = serviceClient();
  if (!db) return;
  const row: Record<string, unknown> = {
    incident_id: incidentId,
    channel: "telegram",
    kind,
    status: result.status,
    attempt: result.attempts,
    error_class: result.errorClass ?? null,
    latency_ms: result.latencyMs ?? null,
  };
  if (result.messageId) row.telegram_message_id = result.messageId;
  try {
    let { error } = await db.from("alert_deliveries").insert(row);
    // Running ahead of migration 0188: keep the delivery record, lose only
    // the message id (which disables editing for this one incident).
    if (error && isMissingColumn(error.code) && "telegram_message_id" in row) {
      delete row.telegram_message_id;
      ({ error } = await db.from("alert_deliveries").insert(row));
    }
    if (error && !["42P01", "PGRST205"].includes(error.code ?? "")) {
      console.error("[security-notify] delivery record failed:", error.message);
    }
  } catch (e) {
    console.error("[security-notify] delivery record failed:", e instanceof Error ? e.message : e);
  }
}

export interface SendOptions {
  incidentId?: string | null;
  kind: DeliveryKind;
  reference?: string;
  /** Reply to this message (escalation and recovery thread under the alert). */
  replyTo?: number | null;
  /** Deliver without a notification sound. */
  silent?: boolean;
  /** URL buttons. Never callback buttons (decision D2). */
  keyboard?: InlineKeyboard | null;
}

/** The privacy gate, applied to anything about to leave the building. */
function gate(message: string): { text: string; redacted?: string[] } {
  // Redact rather than refuse: an operator who is not told an incident opened
  // is worse off than one told with a field blanked out. The violation is
  // logged loudly because it means a detector is composing something it
  // should not.
  const verdict = checkSafeForTelegram(message);
  if (verdict.safe) return { text: clampToTelegramLimit(message) };
  const result = redactForTelegram(message);
  console.error(
    `[security-notify] BUG: an outbound alert contained ${verdict.violation}; it was redacted before sending. Fix the detector that composed it.`,
  );
  return { text: clampToTelegramLimit(result.text), redacted: result.redacted };
}

/** A keyboard is sent only if its URLs pass the same gate as the text. */
function gatedKeyboard(keyboard: InlineKeyboard | null | undefined): InlineKeyboard | null {
  if (!keyboard) return null;
  return checkSafeForTelegram(JSON.stringify(keyboard)).safe ? keyboard : null;
}

/**
 * Send one message, with the privacy gate, bounded retries, and a durable
 * record of what happened. Never throws.
 */
export async function sendSecurityMessage(message: string, opts: SendOptions): Promise<DeliveryResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  const { text, redacted } = gate(message);

  if (!token || !chatId) {
    const result: DeliveryResult = { status: "skipped", attempts: 0, errorClass: "no_credentials", redacted };
    await recordDelivery(opts.incidentId ?? null, opts.kind, result);
    console.warn(
      `[security-notify] TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID not set — ${opts.kind} for ${opts.reference ?? "incident"} NOT delivered.`,
    );
    return result;
  }

  const keyboard = gatedKeyboard(opts.keyboard);
  const body: Record<string, unknown> = {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  };
  if (opts.silent) body.disable_notification = true;
  if (opts.replyTo) {
    // If the original was deleted, still deliver — as a plain message.
    body.reply_parameters = { message_id: opts.replyTo, allow_sending_without_reply: true };
  }
  if (keyboard) body.reply_markup = keyboard;
  // A digest has its own topic; everything else this app sends is a security
  // alert. No topic configured means the main chat, as before.
  const threadId = telegramTopicId(opts.kind === "digest" ? "digest" : "security");
  if (threadId) body.message_thread_id = threadId;

  const maxAttempts = alertMaxAttempts();
  const startedAt = Date.now();
  let lastErrorClass = "unknown";

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let outcome = await callTelegram(token, "sendMessage", body);
    if (!outcome.ok && "message_thread_id" in body && isTopicError(outcome.description)) {
      // A deleted or mistyped topic must not cost an alert. Not a retry of a
      // failure: it is the same message, addressed to the chat itself.
      delete body.message_thread_id;
      console.warn(
        `[security-notify] Telegram topic ${threadId} is not usable; sent to the main chat instead. Check TELEGRAM_TOPIC_* (docs/SECURITY-MONITORING.md §9).`,
      );
      outcome = await callTelegram(token, "sendMessage", body);
    }
    if (outcome.ok) {
      const result: DeliveryResult = {
        status: "sent",
        attempts: attempt,
        latencyMs: Date.now() - startedAt,
        redacted,
        messageId: outcome.messageId,
      };
      await recordDelivery(opts.incidentId ?? null, opts.kind, result);
      return result;
    }
    lastErrorClass = outcome.errorClass;
    if (!isRetryable(outcome.errorClass) || attempt === maxAttempts) break;
    // Linear backoff; Telegram's 429 window is short and this is not a
    // high-volume channel.
    await new Promise((r) => setTimeout(r, 1000 * attempt));
  }

  const result: DeliveryResult = {
    status: "failed",
    attempts: maxAttempts,
    errorClass: lastErrorClass,
    latencyMs: Date.now() - startedAt,
    redacted,
  };
  await recordDelivery(opts.incidentId ?? null, opts.kind, result);

  // Make the failure itself a security event. It is Sev 3, which is below the
  // notification threshold, so this cannot recurse into another send — the
  // detection pass promotes a RUN of these into one pipeline-degraded incident.
  logSecurityEvent({
    type: "alert_delivery_failed",
    where: "lib/security/notify/telegram",
    detail: `${opts.kind} delivery failed after ${maxAttempts} attempts (${lastErrorClass})`,
    metadata: { kind: opts.kind, errorClass: lastErrorClass, attempts: maxAttempts },
  });
  console.error(
    `[security-notify] ${opts.kind} for ${opts.reference ?? "incident"} NOT delivered after ${maxAttempts} attempts (${lastErrorClass}). The incident is recorded; check /admin/security.`,
  );
  return result;
}

export type EditStatus = "edited" | "unchanged" | "gone" | "failed" | "skipped";

/**
 * Edit an alert in place (plan 1.6). Editing does not notify anyone, so the
 * chat stays current with no extra noise.
 *
 * Deliberately NOT an alert: an edit is not recorded in `alert_deliveries`
 * (it would mask real delivery failures in the pipeline-health check) and
 * never touches `alert_count`. One attempt, no retry — the next pass tries
 * again if the content still differs. Never throws.
 *
 * "message is not modified" is success: the chat already shows this text.
 * "message to edit not found" (deleted by someone in the chat) is `gone`, and
 * the caller stops editing that incident.
 */
export async function editSecurityMessage(
  messageId: number,
  message: string,
  keyboard?: InlineKeyboard | null,
): Promise<EditStatus> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return "skipped";
  const { text } = gate(message);
  const safeKeyboard = gatedKeyboard(keyboard);
  const outcome = await callTelegram(token, "editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(safeKeyboard ? { reply_markup: safeKeyboard } : {}),
  });
  if (outcome.ok) return "edited";
  if (/message is not modified/i.test(outcome.description)) return "unchanged";
  if (/message to edit not found|message can't be edited|MESSAGE_ID_INVALID/i.test(outcome.description)) {
    return "gone";
  }
  console.error(`[security-notify] edit of message ${messageId} failed (${outcome.errorClass}); will retry next pass if still needed.`);
  return "failed";
}

// ── Typed entry points ──────────────────────────────────────────────────────

export interface IncidentNotification {
  id: string;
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
  escalatedFrom?: Severity | null;
  profile?: AttackerProfile | null;
  related?: RelatedIncident[];
  quiet?: boolean;
  /** Clock for "last seen N min ago". */
  now?: Date;
}

/** The URL buttons for an incident, against this deployment's site URL. */
export function incidentKeyboard(incident: Pick<IncidentNotification, "reference" | "profile">): InlineKeyboard | null {
  return buildIncidentKeyboard({
    baseUrl: SITE_URL,
    reference: incident.reference,
    hasTopClient: Boolean(incident.profile?.topClientHandle),
  });
}

/** The text of an incident's ORIGINAL message, as sent and as edited. */
export function renderIncident(incident: IncidentNotification): string {
  return buildIncidentMessage({ ...incident, baseUrl: SITE_URL, language: alertLanguage() });
}

export async function notifyIncident(
  incident: IncidentNotification,
  opts: { replyTo?: number | null; silent?: boolean; kind?: "alert" | "escalation" } = {},
): Promise<DeliveryResult & { text: string }> {
  const text = renderIncident(incident);
  const result = await sendSecurityMessage(text, {
    incidentId: incident.id,
    kind: opts.kind ?? (incident.escalatedFrom ? "escalation" : "alert"),
    reference: incident.reference,
    replyTo: opts.replyTo,
    silent: opts.silent,
    keyboard: incidentKeyboard(incident),
  });
  return { ...result, text };
}

/** Edit an incident's original message to its current state. */
export async function editIncident(
  messageId: number,
  incident: IncidentNotification,
): Promise<{ status: EditStatus; text: string }> {
  const text = renderIncident(incident);
  const status = await editSecurityMessage(messageId, text, incidentKeyboard(incident));
  return { status, text };
}

export function notifyRecovery(
  incident: {
    id: string;
    reference: string;
    severity: Severity;
    type: string;
    title: string;
    eventCount: number;
    firstSeen: Date;
    recoveredAt: Date;
    profile?: AttackerProfile | null;
    acknowledged?: { role: string | null; at: Date } | null;
    block?: { clients: number; until: Date } | null;
  },
  opts: { replyTo?: number | null; silent?: boolean } = {},
): Promise<DeliveryResult> {
  return sendSecurityMessage(buildRecoveryMessage({ ...incident, baseUrl: SITE_URL, language: alertLanguage() }), {
    incidentId: incident.id,
    kind: "recovery",
    reference: incident.reference,
    replyTo: opts.replyTo,
    silent: opts.silent,
  });
}

export function notifyPipelineDegraded(input: {
  eventsAffected: number;
  deliveryFailures: number;
  fallback: string;
}): Promise<DeliveryResult> {
  return sendSecurityMessage(buildPipelineDegradedMessage({ ...input, baseUrl: SITE_URL, language: alertLanguage() }), {
    kind: "alert",
    reference: "alert-pipeline",
  });
}
