import type {
  ContactDetail,
  ContactMessage,
  ContactStatus,
  ContactStatusFilter,
} from "@/app/actions/contact-messages";
import { dateTimeFormat, phnomPenhDay } from "@/components/admin/dashboard/formatters";

export const PAGE_SIZE = 20;
export const FIRST_VIEW: ContactStatusFilter = "needs_attention";

export const TABS = ["needs_attention", "replied", "closed", "spam", "all"] as const;
export type InboxTab = (typeof TABS)[number];

/** Statuses with no tab of their own. Every one is part of "Needs attention". */
export const NARROWER = ["new", "read", "pending_reply", "email_failed"] as const;

export const STATUSES: ContactStatus[] = ["new", "read", "pending_reply", "replied", "email_failed", "closed", "spam"];

export function tabOf(status: ContactStatusFilter): InboxTab {
  return TABS.find((tab) => tab === status) ?? "needs_attention";
}

export function hasFailedDelivery(message: ContactMessage): boolean {
  return (
    message.admin_notification_status === "failed" ||
    message.user_confirmation_status === "failed" ||
    message.last_reply_status === "failed" ||
    message.status === "email_failed"
  );
}

/** Two letters of a Latin name. A Khmer name gets its first letter: a second
 *  one would need the vowels around it to be readable. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (/^[\u1780-\u17FF]/.test(words[0])) return words[0][0];
  return words.slice(0, 2).map((word) => [...word][0]).join("").toUpperCase();
}

// ── Dates ───────────────────────────────────────────────────────────────────

export type DayGroup = "today" | "yesterday" | "earlier";

export function dayGroup(iso: string, now: number): DayGroup {
  const day = phnomPenhDay(iso);
  if (day === phnomPenhDay(new Date(now).toISOString())) return "today";
  if (day === phnomPenhDay(new Date(now - 86_400_000).toISOString())) return "yesterday";
  return "earlier";
}

/** Messages come newest first, so each group is one run of the list. */
export function groupByDay(messages: ContactMessage[], now: number): { group: DayGroup; messages: ContactMessage[] }[] {
  const groups: { group: DayGroup; messages: ContactMessage[] }[] = [];
  for (const message of messages) {
    const group = dayGroup(message.created_at, now);
    const last = groups[groups.length - 1];
    if (last?.group === group) last.messages.push(message);
    else groups.push({ group, messages: [message] });
  }
  return groups;
}

const yearOf = (iso: string) => phnomPenhDay(iso)?.slice(0, 4);

function dayFormat(iso: string, now: number): Intl.DateTimeFormatOptions {
  const sameYear = yearOf(iso) === yearOf(new Date(now).toISOString());
  return { day: "numeric", month: "short", ...(!sameYear && { year: "numeric" }) };
}

// Some engines put a narrow no-break space before AM/PM and others a plain
// one. Left alone, the server's text and the browser's would differ.
const plainSpaces = (text: string) => text.replace(/\s/g, " ");

/** In the list: a clock time for today and yesterday, a date before that. */
export function rowTime(iso: string, now: number, locale: string): string {
  const options: Intl.DateTimeFormatOptions =
    dayGroup(iso, now) === "earlier" ? dayFormat(iso, now) : { hour: "numeric", minute: "2-digit" };
  return plainSpaces(dateTimeFormat(locale, options).format(new Date(iso)));
}

export function fullTime(iso: string, now: number, locale: string): string {
  return plainSpaces(
    dateTimeFormat(locale, { ...dayFormat(iso, now), hour: "numeric", minute: "2-digit" }).format(new Date(iso)),
  );
}

// ── Reply form ──────────────────────────────────────────────────────────────

export type ReplyForm = { subject: string; body: string; cc: string; bcc: string };
export type ReplyFault = "badRecipient" | "noSubject" | "noBody" | "badCc" | "badBcc";

export function defaultReplySubject(subject: string): string {
  return /^re:/i.test(subject.trim()) ? subject.trim() : `Re: ${subject.trim()}`;
}

/** What the form starts with: the viewer's saved draft, or an empty reply. */
export function replyFormOf(detail: ContactDetail): ReplyForm {
  return {
    subject: detail.draft?.subject || defaultReplySubject(detail.message.subject),
    body: detail.draft?.reply_body ?? "",
    cc: detail.draft?.cc ?? "",
    bcc: detail.draft?.bcc ?? "",
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isEmailList(raw: string): boolean {
  return raw
    .split(/[;,]/)
    .map((email) => email.trim())
    .filter(Boolean)
    .every((email) => EMAIL_RE.test(email));
}

export function addressFault(form: ReplyForm): ReplyFault | null {
  if (!isEmailList(form.cc)) return "badCc";
  if (!isEmailList(form.bcc)) return "badBcc";
  return null;
}

export function replyFault(form: ReplyForm, recipient: string): ReplyFault | null {
  if (!EMAIL_RE.test(recipient)) return "badRecipient";
  if (!form.subject.trim()) return "noSubject";
  if (!form.body.trim()) return "noBody";
  return addressFault(form);
}

/** The server answers in English; these are the answers with a translation. */
const SERVER_ERRORS = {
  "Message not found.": "notFound",
  "Recipient email is invalid.": "badRecipient",
  "Reply is too long.": "replyTooLong",
  "Note is too long.": "noteTooLong",
  "Cannot mark as replied until an admin reply has been sent successfully.": "notRepliedYet",
} as const;
type ServerErrorKey = (typeof SERVER_ERRORS)[keyof typeof SERVER_ERRORS];

export function serverErrorKey<Fallback extends string>(
  error: string | undefined,
  fallback: Fallback,
): ServerErrorKey | Fallback {
  return (error && SERVER_ERRORS[error as keyof typeof SERVER_ERRORS]) || fallback;
}
