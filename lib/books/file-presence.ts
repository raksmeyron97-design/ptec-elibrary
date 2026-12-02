// lib/books/file-presence.ts
//
// "Does this book have a file?" — answered without the file's address.
//
// `book_files.file_url` is a storage URL Zima serves to anonymous callers, so
// a reader that only needs to know a PDF EXISTS should never select it. Since
// 0176 the database answers that question directly with `book_files.has_file`
// (generated from `file_url`), and public/session reads select that instead.
//
// Two rules live here so every caller applies them identically:
//
//   bookFileExists()   one definition of "has a file", for both row shapes —
//                      a `has_file` boolean (0176+) or a legacy `file_url`
//                      string (service-role readers, and a database that has
//                      not applied 0176 yet). It mirrors the SQL exactly:
//                      `coalesce(btrim(file_url), '') <> ''`, and `btrim`
//                      with no second argument trims SPACES only.
//
//   withFilePresenceFallback()
//                      run a public read with `has_file`; ONLY if the database
//                      says that column does not exist, run it once more with
//                      the legacy `file_url`. Code and migration ship through
//                      different pipelines (the image vs migrate.yml / the
//                      box's migrate.sh), so the code must not assume the
//                      column is already there. Any other error is returned
//                      untouched — a permission error in particular must
//                      surface, never be "fixed" by asking for file_url.
//
// Pure and client-safe: no database, no server-only import.

export const FILE_PRESENCE_COLUMN = "has_file" as const;
export const LEGACY_FILE_PRESENCE_COLUMN = "file_url" as const;

export type FilePresenceColumn =
  | typeof FILE_PRESENCE_COLUMN
  | typeof LEGACY_FILE_PRESENCE_COLUMN;

/** The parts of a `book_files` row this decision reads. */
export interface BookFilePresence {
  has_file?: boolean | null;
  file_url?: string | null;
}

/** True when the row describes a file that actually has an address. */
export function bookFileExists(file: BookFilePresence | null | undefined): boolean {
  if (!file) return false;
  if (typeof file.has_file === "boolean") return file.has_file;
  return typeof file.file_url === "string" && file.file_url.replace(/^ +| +$/g, "") !== "";
}

/** The shape of a PostgREST error, as far as this module needs it. */
export interface PostgrestLikeError {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
}

/**
 * Is this the database saying `has_file` does not exist (a pre-0176 schema)?
 *
 * Narrow on purpose: an undefined-column error whose MESSAGE names
 * `has_file`, and nothing else. A missing `last_page` or `featured_at` has its
 * own fallback in its own caller, and must not be mistaken for this one.
 *
 * The message only — never the hint. Measured against a local PostgREST: a
 * misspelt column on a database that HAS 0176 answers
 * `column book_files_1.has_filex does not exist` with the hint
 * `Perhaps you meant to reference the column "book_files_1.has_file"`, so
 * reading the hint would treat a post-0176 typo as a pre-0176 schema.
 */
export function isMissingFilePresenceColumn(error: PostgrestLikeError | null | undefined): boolean {
  if (!error) return false;
  if (error.code !== "42703" && error.code !== "PGRST204") return false;
  return /\bhas_file\b/.test(error.message ?? "");
}

/**
 * Run a read with `has_file`, falling back to the legacy column only when the
 * database does not have `has_file` yet. At most two calls; the second only
 * on a pre-0176 schema.
 */
export async function withFilePresenceFallback<R extends { error: PostgrestLikeError | null }>(
  run: (column: FilePresenceColumn) => PromiseLike<R>,
): Promise<R> {
  const first = await run(FILE_PRESENCE_COLUMN);
  if (!isMissingFilePresenceColumn(first.error)) return first;
  return run(LEGACY_FILE_PRESENCE_COLUMN);
}
