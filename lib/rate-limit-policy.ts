/**
 * Central rate-limit policy + emergency ("DDoS mode") switches.
 *
 * Every value can be overridden per-deploy with env vars, so limits can be
 * tightened during an attack without a code change (set the var and redeploy —
 * on Vercel this takes ~1 minute). See docs/DDOS-PROTECTION.md for the runbook.
 *
 * Emergency switches (all default OFF; "true" enables):
 *   DDOS_MODE=true                 — master switch: implies all of the below
 *   STRICT_RATE_LIMIT=true         — divide all public limits by 3
 *   DISABLE_EXPENSIVE_SEARCH=true  — skip the Gemini search summary and
 *                                    autocomplete suggestions (plain search
 *                                    keeps working)
 *   PDF_DOWNLOAD_LIMIT_STRICT=true — clamp file/download routes hard
 *
 * NEVER weakened by these switches: admin auth, MFA, ownership checks.
 */

export const isDdosMode = () => process.env.DDOS_MODE === "true";

export const isStrictRateLimit = () =>
  isDdosMode() || process.env.STRICT_RATE_LIMIT === "true";

export const isExpensiveSearchDisabled = () =>
  isDdosMode() || process.env.DISABLE_EXPENSIVE_SEARCH === "true";

export const isPdfLimitStrict = () =>
  isDdosMode() || process.env.PDF_DOWNLOAD_LIMIT_STRICT === "true";

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export interface RatePolicy {
  limit: number;
  windowMs: number;
}

/**
 * Named per-route policies. `strict` values apply when the corresponding
 * emergency switch is on; otherwise limits fall back to env override → default.
 */
const POLICIES = {
  /** AI search (Gemini summary) — per IP */
  search: () => ({
    limit: strictDiv(envInt("RL_SEARCH_PER_MIN", 10)),
    windowMs: 60_000,
  }),
  /** Full-text/native search — per IP */
  searchNative: () => ({
    limit: strictDiv(envInt("RL_SEARCH_NATIVE_PER_MIN", 30)),
    windowMs: 60_000,
  }),
  /** Autocomplete suggestions — per IP */
  suggestions: () => ({
    limit: strictDiv(envInt("RL_SUGGESTIONS_PER_MIN", 60)),
    windowMs: 60_000,
  }),
  /** Opening a PDF for inline reading (books/theses/publications) — per IP */
  fileRead: () => ({
    limit: isPdfLimitStrict() ? 10 : envInt("RL_FILE_READ_PER_MIN", 30),
    windowMs: 60_000,
  }),
  /**
   * Continuing an already-open PDF: a `Range` request for more of a document
   * the caller has already been authorized to read.
   *
   * Separate from `fileRead` because they are different events. pdf.js fetches
   * a book in chunks, so ONE reader opening ONE large book issues many ranged
   * requests — under the 30/min `fileRead` ceiling that reader exceeded their
   * own limit before the first page finished and got a 429 mid-open. Counting
   * every 512 KB of one authorized read as a fresh "file read" measured the
   * wrong thing.
   *
   * It is still a real ceiling, not an exemption: at 512 KB a chunk this
   * allows roughly 120 MB a minute per IP, about two full sequential reads of
   * the largest books in the collection, and it collapses with the others
   * under DDoS/strict mode.
   */
  fileRange: () => ({
    limit: isPdfLimitStrict() ? 40 : envInt("RL_FILE_RANGE_PER_MIN", 240),
    windowMs: 60_000,
  }),
  /** Authenticated book downloads — per user */
  download: () => ({
    limit: isPdfLimitStrict() ? 2 : envInt("RL_DOWNLOAD_PER_MIN", 5),
    windowMs: 60_000,
  }),
  /** Review submissions — per user */
  review: () => ({
    limit: envInt("RL_REVIEWS_PER_10MIN", 5),
    windowMs: 10 * 60_000,
  }),
  /** Note autosaves (1s debounce in the UI) — per user */
  noteSave: () => ({
    limit: envInt("RL_NOTES_PER_MIN", 40),
    windowMs: 60_000,
  }),
  /** Post draft autosaves (2s debounce + 25s interval fallback) — per user */
  postAutosave: () => ({
    limit: envInt("RL_POST_AUTOSAVE_PER_MIN", 40),
    windowMs: 60_000,
  }),
  /** Thesis draft autosaves (2s debounce + 25s interval fallback) — per user */
  thesisAutosave: () => ({
    limit: envInt("RL_THESIS_AUTOSAVE_PER_MIN", 40),
    windowMs: 60_000,
  }),
  /** OAI-PMH harvesting (/api/oai) — per IP. Harvesters page sequentially
   *  (one request per resumptionToken), so 30/min is generous for a
   *  well-behaved BASE/CORE/OpenAIRE crawl while still capping abuse. */
  oai: () => ({
    limit: strictDiv(envInt("RL_OAI_PER_MIN", 30)),
    windowMs: 60_000,
  }),
  /** Metadata export feeds (/api/export) — per IP. Same harvest cadence
   *  assumptions as OAI; responses are also CDN-cached for an hour. */
  export: () => ({
    limit: strictDiv(envInt("RL_EXPORT_PER_MIN", 30)),
    windowMs: 60_000,
  }),
  /** /admin/storage browsing (list/search/metadata) — per admin. Defense in
   *  depth: the storage service rate-limits its own /api/v1 independently. */
  storageBrowse: () => ({
    limit: envInt("RL_STORAGE_BROWSE_PER_MIN", 120),
    windowMs: 60_000,
  }),
  /** /admin/storage uploads — per admin. */
  storageUpload: () => ({
    limit: envInt("RL_STORAGE_UPLOAD_PER_HOUR", 60),
    windowMs: 3600_000,
  }),
  /** /admin/storage mutations (rename/move/copy/trash/restore) — per admin. */
  storageMutate: () => ({
    limit: envInt("RL_STORAGE_MUTATE_PER_HOUR", 120),
    windowMs: 3600_000,
  }),
  /** /admin/storage permanent delete — per admin. Deliberately tight. */
  storagePurge: () => ({
    limit: envInt("RL_STORAGE_PURGE_PER_HOUR", 10),
    windowMs: 3600_000,
  }),
  /**
   * Avatar upload on `/dashboard/settings`, per signed-in reader.
   *
   * Every avatar is written to Zima by THIS server, and Zima meters
   * `POST /api/upload` per client IP at `RL_UPLOAD_PER_HOUR` (60) — so the
   * whole library shares ONE bucket with the bulk book importer
   * (see the note at the top of lib/zima.ts). Without a limit here, any
   * authenticated reader could spend the institution's entire hourly upload
   * quota from a settings form and stall every librarian's book upload.
   * A person changes their portrait a handful of times, not sixty.
   */
  avatarUpload: () => ({
    limit: envInt("RL_AVATAR_UPLOAD_PER_HOUR", 6),
    windowMs: 3600_000,
  }),
  /**
   * Password sign-in, per client. Added with the server-side login proxy
   * (app/actions/sign-in.ts): before that the login form had NO rate limit of
   * its own — only Turnstile, which a headless client with a solver defeats.
   *
   * 10 per 5 minutes is generous for a person who mistypes and forgiving of a
   * shared campus NAT address, while making an unthrottled guessing run
   * impossible. NEVER weakened by DDOS_MODE/STRICT_RATE_LIMIT — those switches
   * exist to shed public read traffic during an attack, and tightening auth
   * limits during an incident is a decision an operator makes explicitly.
   */
  login: () => ({
    limit: envInt("RL_LOGIN_PER_5MIN", 10),
    windowMs: 5 * 60_000,
  }),
  /**
   * Password sign-in, per ACCOUNT. Stops a distributed run against one
   * mailbox, which the per-client limit cannot see. Keyed on a keyed hash of
   * the address, never the address itself.
   */
  loginAccount: () => ({
    limit: envInt("RL_LOGIN_PER_ACCOUNT_PER_15MIN", 15),
    windowMs: 15 * 60_000,
  }),
  /**
   * Reading-position saves (`POST /api/reader/progress`) — per signed-in user.
   *
   * The reader debounces its autosave at 1.5 s and only writes when the page
   * actually changed, and this endpoint additionally only carries the teardown
   * flush, so a real reading session produces a handful of requests. The
   * ceiling exists so a stuck client cannot hammer a write path; it is well
   * clear of a reader turning pages continuously.
   */
  readerProgress: () => ({
    limit: envInt("RL_READER_PROGRESS_PER_MIN", 60),
    windowMs: 60_000,
  }),
  /** Second-factor verification — per signed-in user, else per client. */
  /**
   * Reader telemetry beacons — per IP, anonymous by necessity (a beacon fires
   * as the document is torn down, and there is no session to key on).
   *
   * A reading session emits a handful: one first-page event, one session
   * summary, and one per failure or outage. 120/min is far above that and far
   * below anything that could be used to write rows in volume; over the limit
   * the event is dropped with a 204, never a 429 — a beacon cannot read a
   * reply and must not retry.
   */
  readerEvents: () => ({
    limit: strictDiv(envInt("RL_READER_EVENTS_PER_MIN", 120)),
    windowMs: 60_000,
  }),
  mfaVerify: () => ({
    limit: envInt("RL_MFA_VERIFY_PER_5MIN", 10),
    windowMs: 5 * 60_000,
  }),
  /**
   * Add by ISBN lookups — per signed-in librarian. Each uncached lookup calls
   * public metadata providers (Open Library, Google Books) on the library's
   * behalf; 60 per 10 minutes clears a librarian scanning a cart of new books
   * and bounds what a stuck client can spend of a shared provider quota.
   */
  isbnLookup: () => ({
    limit: envInt("RL_ISBN_LOOKUP_PER_10MIN", 60),
    windowMs: 10 * 60_000,
  }),
  /**
   * Found-cover previews (`/api/admin/catalogs/cover-preview`) — per librarian.
   * One per candidate card and one on the pre-filled form; each is a server
   * fetch from Open Library on the library's behalf. Private-cached for an hour.
   */
  coverPreview: () => ({
    limit: envInt("RL_COVER_PREVIEW_PER_10MIN", 120),
    windowMs: 10 * 60_000,
  }),
  /**
   * "Fetch from publisher link" on the catalogue forms — per librarian. Each
   * one is a server fetch of a page a librarian pasted (lib/net/public-fetch.ts);
   * 30 per 10 minutes is a book every 20 seconds, and bounds what a stuck
   * client can make the library's address request from one publisher.
   */
  publisherFetch: () => ({
    limit: envInt("RL_PUBLISHER_FETCH_PER_10MIN", 30),
    windowMs: 10 * 60_000,
  }),
  /**
   * Online renewals (Phase 10.1) — per reader. Each press is one write to
   * Koha; a reader with a full shelf renews a handful at a time, so 20 an hour
   * is generous for people and a wall for a script. Koha's own renewal limit
   * is the real policy; this only protects Koha's two Plack workers.
   */
  kohaRenew: () => ({
    limit: strictDiv(envInt("RL_KOHA_RENEW_PER_HOUR", 20)),
    windowMs: 60 * 60_000,
  }),
  /**
   * Online holds (Phase 10.2) — per reader, placing AND cancelling in ONE
   * bucket, so a place/cancel loop cannot churn a title's queue (every place
   * and cancel reorders everyone behind it). 20 an hour is more holds than a
   * reader keeps; Koha's hold limits are the real policy.
   */
  kohaHold: () => ({
    limit: strictDiv(envInt("RL_KOHA_HOLD_PER_HOUR", 20)),
    windowMs: 60 * 60_000,
  }),
  /**
   * Institutional membership requests (Institutional Book Access, Phase 2) —
   * per reader. A request is one row per person for life, so a person presses
   * it once; the bucket exists so a script holding a session cannot turn the
   * action into a write loop against the membership table and the audit log.
   */
  membershipRequest: () => ({
    limit: strictDiv(envInt("RL_MEMBERSHIP_REQUEST_PER_HOUR", 10)),
    windowMs: 60 * 60_000,
  }),
  /**
   * "May the books saved on this device stay?" (Institutional Book Access,
   * Phase 6) — per IP. A device asks when the offline library or the offline
   * reader opens online: a handful of times a day. Generous because a college
   * lab is many readers behind one address, and a refusal costs nothing — the
   * device keeps its copies and asks again next time.
   */
  offlineStatus: () => ({
    limit: strictDiv(envInt("RL_OFFLINE_STATUS_PER_MIN", 60)),
    windowMs: 60_000,
  }),
} as const;

export type PolicyName = keyof typeof POLICIES;

function strictDiv(limit: number): number {
  return isStrictRateLimit() ? Math.max(1, Math.floor(limit / 3)) : limit;
}

export function ratePolicy(name: PolicyName): RatePolicy {
  return POLICIES[name]();
}
