// lib/book-utils.ts
// ──────────────────────────────────────────────────────────────
// Pure, browser-safe utilities and types extracted from lib/books.ts.
// This file MUST NOT import node:fs, node:path, or any server-only module,
// so it can be safely imported from Client Components ("use client").
// ──────────────────────────────────────────────────────────────

import { unicodeSlug } from "@/lib/slug";
import { buildStorageFolderName, storageCategorySegment } from "@/lib/storage/folder-name";

export type Book = {
  slug: string;
  title: string;
  author: string;
  isbn: string;
  publisher?: string | null;
  department: string;
  category: string;
  language: string;
  year: number;
  format: "PDF" | "Print" | "Audio" | "Video";
  availability: "Available" | "Borrowed" | "Digital";
  rating: number;
  pages: number;
  summary: string;
  cover: string;
  pdfUrl?: string | null;
  /** The book's real publication date (books.published_at), NOT an upload
    *  timestamp. Named `uploadedAt` until V2, which is why the detail page's
    *  `publishedAt: book.uploadedAt` line read like the exact bug it was not
    *  (docs/SEO-V2-AUDIT.md F-9). It feeds `datePublished` in JSON-LD and
    *  `og:published_time`; undefined when the record has no date. */
  publicationDate?: string;
  tags: string[];
  coverUrl?: string | null;
  downloadCount?: number;
  viewCount?: number;
  dbId?: string | null;
  reviewCount?: number; // real number of reviews (0 = unrated → shows "New")
  createdAt?: string;   // ISO string from created_at column; used for NEW badge
  license?: string | null;
  verifiedAt?: string | null;
  /**
   * Library policy: may a reader take the file away? (books.allow_download,
   * migration 0131.) Defaults to true wherever the source row does not carry
   * the column, which is the column's own default — a partial select must
   * never silently restrict a book.
   *
   * Presentation only. The server re-decides on every request in
   * /api/books/[slug]/download; this is what stops the UI offering an action
   * that would be refused.
   */
  allowDownload?: boolean;
  /**
   * The authoritative file policy (books.file_access, migration 0151).
   * Absent reads as "public" — a partial select must never silently withdraw
   * a book. Presentation only, on the same terms as `allowDownload`: every
   * route re-decides through resolveBookAccess().
   */
  fileAccess?: string;
  /**
   * Who the file is for (books.audience_scope, 0187). Absent reads as
   * "public"; an unknown value admits nobody (lib/books/audience.ts).
   * Presentation only: the file route re-decides it on every request.
   */
  audienceScope?: string;
};



/**
 * Rights/license options for the admin upload & edit forms (migration 0062).
 * The blank "" option is the default and is deliberately omitted from the
 * insert/update payload (falls back to the DB default 'unknown') so the form
 * keeps working even before 0062 is applied.
 */
/**
 * The ONLY URL a book's PDF should ever be referred to by outside the server.
 *
 * `book_files.file_url` is a Zima CDN URL that `zimaFetch()` retrieves with no
 * credentials — anyone holding it can fetch the PDF, forever, with no session,
 * no rate limit, no download policy and no log entry. Handing that string to a
 * browser (a JSON route, a Server Action result, a prop on a Client Component)
 * therefore publishes the file, whatever the UI does with it afterwards.
 *
 * This route is the proxy in front of it: authenticated, rate-limited, and —
 * via its `?download=1` redirect into /api/books/[slug]/download — subject to
 * the book's download policy (migration 0131). Every client-facing `pdfUrl`
 * goes through here.
 */
export function bookFileHref(bookId: string): string {
  return `/api/books/${bookId}/file`;
}

export const LICENSE_OPTIONS: { value: string; label: string }[] = [
  { value: "",                    label: "Not specified" },
  { value: "public_domain",       label: "Public Domain" },
  { value: "cc_by",               label: "CC BY (attribution)" },
  { value: "cc_by_nc",            label: "CC BY-NC (non-commercial)" },
  { value: "cc_by_nc_nd",         label: "CC BY-NC-ND (no derivatives)" },
  { value: "moeys_open",          label: "MoEYS Open (Cambodian education use)" },
  { value: "all_rights_reserved", label: "All Rights Reserved" },
];

export const departments = [
  "Primary Education",
  "Lower Secondary",
  "Pedagogy",
  "Science",
  "Technology",
  "Language",
  "Research",
];

export const coverColors = [
  "bg-[#0f766e]",
  "bg-[#2563eb]",
  "bg-[#7c3aed]",
  "bg-[#16a34a]",
  "bg-[#db2777]",
  "bg-[#0891b2]",
  "bg-[#ca8a04]",
  "bg-[#ea580c]",
];

export function slugify(value: string) {
  return unicodeSlug(value) || `book-${Date.now()}`;
}

// ──────────────────────────────────────────────────────────────
// R2 storage path helpers
// ──────────────────────────────────────────────────────────────
// Goal: a clean, predictable folder layout in Cloudflare R2 so every
// asset is easy to locate, group, and delete. One folder == one book.
//
//   books/{category-slug}/{book-slug}-{uid}/book.pdf
//   books/{category-slug}/{book-slug}-{uid}/cover.{ext}
//   posts/{post-slug}-{uid}/cover-{NN}.{ext}
//
// Because the {uid} lives on the *folder*, the file names inside can
// stay fixed ("book.pdf", "cover.jpg") — editing a cover overwrites the
// same key instead of leaving orphaned files scattered around.
// ──────────────────────────────────────────────────────────────

/** 36^2 — the counter's period, and the alphabet size squared. */
const UID_COUNTER_PERIOD = 1296;

/**
 * `n` unbiased bytes from the platform CSPRNG. Node 18+ and every browser this
 * app supports expose `crypto.getRandomValues`; there is deliberately no
 * `Math.random()` fallback, because a silent downgrade to a predictable
 * sequence is exactly the failure this is guarding against.
 */
function randomBytes(n: number): Uint8Array {
  const buf = new Uint8Array(n);
  globalThis.crypto.getRandomValues(buf);
  return buf;
}

/**
 * Pick `count` characters from a 36-character alphabet without modulo bias:
 * 252 is 36 * 7, so a byte of 252..255 is redrawn rather than folded.
 */
function randomAlphabetChars(alphabet: string, count: number): string {
  let out = "";
  while (out.length < count) {
    for (const b of randomBytes(count * 2)) {
      if (b < 252) {
        out += alphabet[b % 36];
        if (out.length === count) break;
      }
    }
  }
  return out;
}

// Seeded from the CSPRNG on first use — lazily, so merely importing this module
// never touches `crypto` — then walked in order, so two processes starting in
// the same millisecond do not emit the same sequence of folder suffixes.
let uidCounter: number | null = null;

/**
 * Per-book or per-post short folder suffix: 8 url-safe characters
 * (`/^[a-z0-9]{8}$/`).
 *
 * Four time-derived characters keep folders roughly chronological. To guarantee
 * zero collisions across synchronous loops (e.g. bulk importer building 86+ jobs
 * or batch tests in the same millisecond), the next two characters are an
 * in-process counter cycling through 36^2 = 1,296 distinct values, followed by
 * two random characters for cross-session entropy.
 */
export function makeUid() {
  const time = Date.now().toString(36).slice(-4);
  const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
  if (uidCounter === null) {
    const seed = randomBytes(2);
    uidCounter = ((seed[0] << 8) | seed[1]) % UID_COUNTER_PERIOD;
  }
  const countPart = (uidCounter++ % UID_COUNTER_PERIOD).toString(36).padStart(2, "0");
  return `${time}${countPart}${randomAlphabetChars(alphabet, 2)}`;
}

/** Lower-cased file extension (no dot). Falls back to a sensible default. */
function fileExt(name: string, fallback = "bin") {
  const ext = name.split(".").pop()?.toLowerCase();
  return ext && ext !== name.toLowerCase() ? ext : fallback;
}

/**
 * Per-book folder: `books/{category}/{title}-{uid}` (no trailing slash).
 *
 * Both variable segments go through lib/storage/folder-name.ts, which keeps
 * them ASCII and inside Zima's 80-character-per-segment cap. Before that,
 * every academic title with a subtitle — "Interviewing as Qualitative
 * Research: A Guide for Researchers in Education and the Social Sciences (3rd
 * Edition)" is 116 characters slugified — produced a folder the storage server
 * refused with `400 {"error":"Invalid target folder"}`, so those books could
 * never be uploaded at all.
 *
 * The category segment is `storageCategorySegment()`: a Khmer category name
 * maps to a readable Latin shelf (`mathematics`, `education`, …) instead of
 * slugifying to nothing and collapsing every book into `uncategorized`.
 * Existing rows are moved by scripts/reorganize-book-folders.ts; nothing here
 * recomputes a stored `books.storage_folder`.
 */
export function bookFolder(category: string | null | undefined, title: string, uid: string) {
  return `books/${storageCategorySegment(category)}/${buildStorageFolderName(title, uid, "book")}`;
}

/** The book's PDF key inside its folder. */
export function bookPdfPath(folder: string) {
  return `${folder}/book.pdf`;
}

/** The book's cover key inside its folder. */
export function bookCoverPath(folder: string, coverFileName: string) {
  return `${folder}/cover.${fileExt(coverFileName, "jpg")}`;
}

/** Per-post folder: `posts/{title}-{uid}` (no trailing slash). */
export function postFolder(title: string, uid: string) {
  return `posts/${buildStorageFolderName(title, uid, "post")}`;
}

/** Per-thesis folder: `reports/{title}-{uid}` (the DB table is research_reports). */
export function thesisFolder(title: string, uid: string) {
  return `reports/${buildStorageFolderName(title, uid, "thesis")}`;
}

/** Per-publication folder: `publications/{slug}-{uid}`. */
export function publicationFolder(slug: string, uid: string) {
  return `publications/${buildStorageFolderName(slug, uid, "publication")}`;
}

/** A numbered cover key inside a post folder, e.g. `.../cover-01.jpg`. */
export function postCoverPath(folder: string, index: number, coverFileName: string) {
  const seq = String(index + 1).padStart(2, "0");
  return `${folder}/cover-${seq}.${fileExt(coverFileName, "jpg")}`;
}

/**
 * Given a public cover URL, recover the per-book folder if it follows the
 * `books/{category}/{slug}-{uid}/...` layout. Returns `null` for legacy/flat
 * URLs so callers can fall back to creating a fresh folder.
 */
export function bookFolderFromCoverUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const fromKey = (key: string) => {
    const m = key.replace(/^\/+/, "").match(/^(books\/[^/]+\/[^/]+)\//);
    return m ? m[1] : null;
  };
  try {
    return fromKey(new URL(url).pathname);
  } catch {
    // Not an absolute URL — try treating the value itself as a key.
    return fromKey(url);
  }
}