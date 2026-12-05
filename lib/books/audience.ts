// lib/books/audience.ts
//
// WHO a book's file is for (0187), and the one decision every route and page
// asks: what may THIS viewer do with THIS book?
//
// Pure and browser-safe, like lib/books/access.ts — and deliberately built ON
// it rather than beside it: `resolveBookDownloadAccess()` is not modified, its
// result is taken as given, and the audience can only ever NARROW it. Every
// `can*` flag below is `file.can* && <audience rule>`; there is no branch in
// this file that turns a false into a true. That is what makes a
// catalogue_only book closed to members too — the file layer said no first.
//
// Two readings are opposite to access.ts on purpose:
//  * an UNRECOGNISED audience value is DENIED (fail closed). An unknown
//    file_access reads as `public` because it is a relaxation a librarian
//    never chose; an audience is an opt-in RESTRICTION, so an unknown one
//    must restrict.
//  * an ABSENT value (null/undefined — a database before 0187, or a select
//    that did not ask) reads as `public`. That is a certainty rather than a
//    guess: where the column does not exist, no book can be restricted by it.
//    Callers must therefore ASK for the column wherever they decide —
//    lib/books/audience-boundary.test.ts reads their selects.
//
// The MVP rules (owner decision Q3): a members-only book is read online by an
// admitted member and nothing more — no download, no offline copy, no file
// pointer advertised to machines, and its text is not quoted by search or the
// assistant for ANYONE (lib/books/restricted.ts). With INSTITUTIONAL_ACCESS
// off, a members-only book is closed to everyone: the switch turns the
// membership check off, never the restriction.

import {
  resolveBookDownloadAccess,
  type BookDownloadAccess,
  type BookDownloadAccessInput,
  type BookDownloadDenialReason,
} from "./access";
import type { Standing } from "@/lib/institutional/standing";

export type BookAudience = "public" | "ptec_members" | "ptec_students" | "ptec_staff";

export const BOOK_AUDIENCE_VALUES: readonly BookAudience[] = [
  "public",
  "ptec_members",
  "ptec_students",
  "ptec_staff",
];

/** The audience as read from a row: a known value, or a value this code does not know. */
export type AudienceReading = BookAudience | "unrecognised";

export function isBookAudience(value: unknown): value is BookAudience {
  return BOOK_AUDIENCE_VALUES.includes(value as BookAudience);
}

/**
 * Absent → `public` (the column default; nothing can be restricted by a column
 * that is not there). A known value → itself. Anything else → `unrecognised`,
 * which every decision below treats as restricted AND admits nobody to.
 */
export function readBookAudience(raw: unknown): AudienceReading {
  if (raw === null || raw === undefined) return "public";
  return isBookAudience(raw) ? raw : "unrecognised";
}

/** True for every audience that is not `public`, the unrecognised one included. */
export function isRestrictedAudience(raw: unknown): boolean {
  return readBookAudience(raw) !== "public";
}

/**
 * Who is asking.
 *
 *  neutral      a render shared by everyone — a prerendered page, a search
 *               result, an export, JSON-LD. It knows no viewer, so it admits
 *               nobody: what it draws for a members-only book is the notice,
 *               never the file.
 *  anonymous    no session
 *  unavailable  signed in, but the membership could not be read — a refusal,
 *               never "not a member" (the two are told differently)
 *  signed_in    a session and a standing read fresh for this request
 */
export type AudienceViewer =
  | { kind: "neutral" }
  | { kind: "anonymous" }
  | { kind: "unavailable" }
  | { kind: "signed_in"; standing: Standing };

export const NEUTRAL_VIEWER: AudienceViewer = { kind: "neutral" };

export type AudienceDenial =
  | "institutional_access_off"
  | "audience_unrecognised"
  | "viewer_unknown"
  | "authentication_required"
  | "membership_unavailable"
  | "workspace_identity_required"
  | "google_sign_in_required"
  | "membership_not_found"
  | "membership_pending"
  | "membership_expired"
  | "identity_reverify_required"
  | "membership_suspended"
  | "membership_rejected"
  | "identity_mismatch"
  | "membership_unknown"
  | "student_membership_required"
  | "staff_membership_required";

export type BookAccessDenialReason = BookDownloadDenialReason | "members-only";

export interface BookAccess extends Omit<BookDownloadAccess, "reason"> {
  /**
   * Why not, when canDownload is false. `members-only` whenever the audience
   * is what withheld the download — for an admitted member too, who reads
   * online and is told why there is no download.
   */
  reason: BookAccessDenialReason | null;
  audience: AudienceReading;
  /** The audience restricts this book (an unrecognised value included). */
  membersOnly: boolean;
  /**
   * Why THIS viewer may not read it, when the audience is what refused.
   * Null for a public book, for an admitted member, and when the file layer
   * had already refused (no file, catalogue-only) — membership is then not
   * the question, and saying "become a member" would be a lie.
   */
  audienceDenial: AudienceDenial | null;
}

export interface BookAccessInput extends BookDownloadAccessInput {
  /** Column from 0187. Absent → public; unknown → denied. */
  audience_scope?: string | null;
}

/** Does an active membership of this type satisfy this audience? */
function typeAdmits(audience: BookAudience, type: string): boolean {
  switch (audience) {
    case "public":
      return true;
    case "ptec_members":
      return true; // any active membership: student, staff or other
    case "ptec_students":
      return type === "student";
    case "ptec_staff":
      return type === "staff";
  }
}

function standingDenial(audience: BookAudience, standing: Standing): AudienceDenial | null {
  switch (standing.kind) {
    case "active":
      if (typeAdmits(audience, standing.type)) return null;
      return audience === "ptec_students" ? "student_membership_required" : "staff_membership_required";
    case "not_workspace":
      return "workspace_identity_required";
    case "google_sign_in_required":
      return "google_sign_in_required";
    case "can_request":
      return "membership_not_found";
    case "pending":
      return "membership_pending";
    case "expired":
      return "membership_expired";
    case "reverify":
      return "identity_reverify_required";
    case "suspended":
      return "membership_suspended";
    case "rejected":
      return "membership_rejected";
    case "identity_mismatch":
      return "identity_mismatch";
    case "unknown":
      return "membership_unknown";
  }
}

/** Why this viewer is not admitted to a restricted book; null when admitted. */
export function audienceDenialFor(
  audience: AudienceReading,
  viewer: AudienceViewer,
  enabled: boolean,
): AudienceDenial | null {
  if (audience === "public") return null;
  if (!enabled) return "institutional_access_off";
  if (audience === "unrecognised") return "audience_unrecognised";
  switch (viewer.kind) {
    case "neutral":
      return "viewer_unknown";
    case "anonymous":
      return "authentication_required";
    case "unavailable":
      return "membership_unavailable";
    case "signed_in":
      return standingDenial(audience, viewer.standing);
  }
}

/**
 * Intersect a file decision with the audience. Never widens: each flag is the
 * file's flag AND the audience's rule.
 */
export function narrowByAudience(
  file: BookDownloadAccess,
  audienceRaw: unknown,
  viewer: AudienceViewer,
  enabled: boolean,
): BookAccess {
  const audience = readBookAudience(audienceRaw);
  if (audience === "public") {
    return { ...file, audience, membersOnly: false, audienceDenial: null };
  }

  // The file layer refused first (no file, catalogue-only): membership is not
  // the question and unlocks nothing. Everything stays off.
  const fileRefused = !file.canServeBytes;
  const denial = fileRefused ? null : audienceDenialFor(audience, viewer, enabled);
  const admitted = !fileRefused && denial === null;

  return {
    // Members read online and nothing more (MVP, Q3): these four are off for
    // EVERY viewer of a restricted book, admitted or not.
    canDownload: false,
    canSaveOffline: false,
    canAdvertiseFile: false,
    canQuoteText: false,
    canReadOnline: file.canReadOnline && admitted,
    canServeBytes: file.canServeBytes && admitted,
    fileAccess: file.fileAccess,
    reason: fileRefused ? file.reason : "members-only",
    message: file.message,
    audience,
    membersOnly: true,
    audienceDenial: denial,
  };
}

/**
 * THE decision. Every surface that decides what a book offers resolves
 * through this — never through `resolveBookDownloadAccess` directly
 * (pinned by lib/books/audience-boundary.test.ts).
 *
 * `viewer` defaults to neutral, which admits nobody to a restricted book:
 * forgetting to pass one can only hide a file, never hand one out.
 */
export function resolveBookAccess(
  book: BookAccessInput,
  options: { viewer?: AudienceViewer; enabled?: boolean } = {},
): BookAccess {
  return narrowByAudience(
    resolveBookDownloadAccess(book),
    book.audience_scope,
    options.viewer ?? NEUTRAL_VIEWER,
    options.enabled ?? false,
  );
}

/**
 * What a reader is told about a members-only book, as a message key under
 * `bookDetail.membersOnly` — one sentence per thing they can DO next, not one
 * per internal state. Null when the audience is not the reason (a public
 * book, or one the file layer refused: catalogue-only has its own notice).
 */
export type AudienceNotice =
  | "admitted"
  | "signIn"
  | "membership"
  | "reverify"
  | "pending"
  | "inactive"
  | "studentsOnly"
  | "staffOnly"
  | "unavailable"
  | "closed";

const NOTICE_FOR: Record<AudienceDenial, AudienceNotice> = {
  institutional_access_off: "closed",
  audience_unrecognised: "closed",
  viewer_unknown: "signIn",
  authentication_required: "signIn",
  membership_unavailable: "unavailable",
  workspace_identity_required: "membership",
  google_sign_in_required: "membership",
  membership_not_found: "membership",
  membership_pending: "pending",
  membership_expired: "inactive",
  identity_reverify_required: "reverify",
  membership_suspended: "inactive",
  membership_rejected: "inactive",
  identity_mismatch: "inactive",
  membership_unknown: "inactive",
  student_membership_required: "studentsOnly",
  staff_membership_required: "staffOnly",
};

export function audienceNotice(access: BookAccess): AudienceNotice | null {
  if (!access.membersOnly) return null;
  if (access.audienceDenial) return NOTICE_FOR[access.audienceDenial];
  return access.canReadOnline ? "admitted" : null;
}
