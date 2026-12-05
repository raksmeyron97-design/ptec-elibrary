/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  type Book,
  bookFileHref,
  departments,
  coverColors,
  slugify,
} from "../book-utils";
import { bookFileExists } from "./file-presence";

export { departments, coverColors, slugify };

/** `books.id` is a uuid; anything else cannot name a proxy route. */
const BOOK_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isBookId(id: unknown): id is string {
  return typeof id === "string" && BOOK_ID_RE.test(id);
}
export type { Book };

// license/verified_at (migration 0062) are deliberately NOT included here —
// this shared select is used by the homepage trending section and
// recommendations, and an unknown-column error on those call sites would
// silently empty the result (no per-call fallback like the book detail page
// has). Badges only need the dedicated selects on the detail pages.
export const BOOK_SELECT = `id, title, slug, description, cover_color, cover_url, language,
   published_at, created_at, department, pages, isbn, publisher, rating, download_count, view_count,
   authors(name), categories(name), departments(name), book_files(format, file_url, file_size_kb), reviews(rating)`;

export function mapRowToBook(row: any): Book & { reviewCount: number } {
  const files = Array.isArray(row.book_files) ? row.book_files : [];
  const pdfFile = files.find((f: any) => f.format === "pdf") ?? files[0] ?? null;

  // ── Real review stats ──────────────────────────────────────────────
  // Supports BOTH data shapes:
  //  (A) the `books_with_stats` view  → row.review_count / row.avg_rating
  //  (B) an embedded select            → row.reviews = [{ rating }, ...]
  // We deliberately IGNORE row.rating (books.rating DEFAULT 5.0) so that
  // unrated books no longer show a fake 5.0.
  const embeddedReviews = Array.isArray(row.reviews) ? row.reviews : [];

  const reviewCount =
    typeof row.review_count === "number"
      ? row.review_count
      : embeddedReviews.length;

  const avgFromEmbedded = embeddedReviews.length
    ? embeddedReviews.reduce(
        (sum: number, r: any) => sum + Number(r.rating || 0),
        0,
      ) / embeddedReviews.length
    : null;

  const realRating =
    row.avg_rating != null ? Number(row.avg_rating) : avgFromEmbedded;
  // ────────────────────────────────────────────────────────────────────

  return {
    slug:          row.slug,
    title:         row.title,
    author:        row.authors?.name     ?? "Unknown",
    isbn:          row.isbn              ?? "N/A",
    publisher:     row.publisher         ?? null,
    department:    row.departments?.name ?? row.department ?? "General",
    category:      row.categories?.name  ?? "General",
    language:      row.language          ?? "English",
    // 0 = unknown (books imported without a real publication date keep
    // published_at NULL). Never default to the current year — that fabricates
    // a publication year in displays and citations.
    year:          row.published_at
                     ? new Date(row.published_at).getFullYear()
                     : 0,
    format:        "PDF",
    availability:  "Digital",
    // Real average (rounded to 1 decimal). Only shown when reviewCount > 0,
    // so the exact value here is irrelevant for unrated books.
    rating:        realRating != null ? Math.round(realRating * 10) / 10 : 0,
    reviewCount,
    pages:         row.pages             ?? 1,
    summary:       row.description       ?? "",
    cover:         row.cover_color       ?? "bg-[#0a1629]",
    coverUrl:      row.cover_url         ?? null,
    // The PROXY url, never the raw storage url. A Book flows into Client
    // Components and Server Action results, so `pdfUrl` is a published string;
    // book_files.file_url is credential-free and would be a permanent, policy-
    // free download link for anyone who read it out of the payload.
    //
    // Fail-closed (Institutional Book Access, PR 1a-i): a row without a valid
    // book id has no proxy route to point at, so it gets NO link rather than
    // the raw address. This mapper never returns `file_url` under any input.
    //
    // Whether a file exists is read through `bookFileExists()`, so a PUBLIC
    // read can select `book_files.has_file` (0176) and never `file_url` at
    // all; service-role reads that still select `file_url` get the same
    // answer from the same rule.
    pdfUrl:        bookFileExists(pdfFile) && isBookId(row.id)
                     ? bookFileHref(row.id)
                     : null,
    allowDownload: row.allow_download !== false,
    fileAccess:    row.file_access ?? undefined,
    audienceScope: row.audience_scope ?? undefined,
    publicationDate: row.published_at    ?? undefined,
    createdAt:     row.created_at        ?? undefined,
    downloadCount: row.download_count    ?? 0,
    viewCount:     row.view_count        ?? 0,
    dbId:          row.id                ?? null,
    tags:          row.tags              ?? [],
    license:       row.license           ?? null,
    verifiedAt:    row.verified_at       ?? null,
  };
}