import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { sourceDigest } from "@/lib/indexing/state";
import { getStorageFileMetadata, moveStorageFile, type ActorContext } from "@/lib/storage-client";
import { folderFor, placementOf, storageKeyOf, withStorageKey, type FilePlacement } from "@/lib/storage/protected-key";
import { isZimaUrl } from "@/lib/zima";

/**
 * Moves a book's files between public and protected storage, and keeps every
 * row that names them in step (Institutional Book Access, decision Q-C).
 *
 * The audience is enforced by the app's routes; this is what makes it true of
 * the FILE as well, whose /files address needs no key. Two orders, both on the
 * safe side:
 *
 *   restricting   move first, save the audience after. A move that fails
 *                 leaves the book as it was, and the audience is refused.
 *   lifting       save the audience first, move after. A move that fails
 *                 leaves a public book in protected storage, which the app
 *                 reads just as well.
 *
 * A move and the row naming it are two systems, so either half can be lost.
 * Both are recoverable: an interrupted run is finished by saving again,
 * because a file missing at its old place is looked for at its new one.
 */

type PlaceResult = { ok: true; url: string; moved: boolean } | { ok: false; error: string };

const OUTSIDE =
  "This book's file is not kept in PTEC storage, so it cannot be protected. Replace the PDF first, then restrict the book.";
const NOT_MOVED =
  "The file could not be moved to protected storage, so the audience was not changed. Try again, or ask the system administrator to check the storage server.";
const UNSURE = "The storage server did not confirm the move. Save again to finish it.";

const CONFIRM_ATTEMPTS = 4;
const CONFIRM_DELAY_MS = 1_000;

/** Put ONE stored file where `placement` says. Touches no database row. */
export async function placeFile(fileUrl: string, placement: FilePlacement, actor: ActorContext): Promise<PlaceResult> {
  // A bare legacy R2 key is in a private bucket: already unreadable without
  // credentials, and nothing to move.
  if (!/^https?:\/\//i.test(fileUrl)) return { ok: true, url: fileUrl, moved: false };

  const key = isZimaUrl(fileUrl) ? storageKeyOf(fileUrl) : null;
  if (!key) return placement === "public" ? { ok: true, url: fileUrl, moved: false } : { ok: false, error: OUTSIDE };
  if (placementOf(key) === placement) return { ok: true, url: fileUrl, moved: false };

  const folder = folderFor(key, placement);
  const result = await moveStorageFile(actor, key, folder);
  if (result.ok) {
    // Believe where the server says the file is, not where it was asked to go.
    if (placementOf(result.data.storageKey) !== placement) return { ok: false, error: NOT_MOVED };
    return { ok: true, url: withStorageKey(fileUrl, result.data.storageKey), moved: true };
  }

  // No answer, or "not found" at the old place: the move may have happened —
  // now, or in an earlier run whose second half was lost.
  const code = result.error.code;
  const mayHaveMoved = code === "NOT_FOUND" || code === "TIMEOUT" || code === "NETWORK_ERROR";
  if (mayHaveMoved) {
    const target = `${folder ? `${folder}/` : ""}${key.slice(key.lastIndexOf("/") + 1)}`;
    const attempts = code === "NOT_FOUND" ? 1 : CONFIRM_ATTEMPTS;
    for (let i = 0; i < attempts; i++) {
      if (i > 0) await new Promise((r) => setTimeout(r, CONFIRM_DELAY_MS));
      const found = await getStorageFileMetadata(actor, target);
      if (found.ok && found.data.status === "active") {
        return { ok: true, url: withStorageKey(fileUrl, target), moved: true };
      }
    }
    if (code !== "NOT_FOUND") return { ok: false, error: UNSURE };
  }
  console.error(`[protected-file] move to ${placement} refused: ${code}`);
  return { ok: false, error: NOT_MOVED };
}

/** Put every file of a book where `placement` says, and point its rows there. */
export async function placeBookFiles(
  db: SupabaseClient,
  bookId: string,
  placement: FilePlacement,
  actor: ActorContext,
): Promise<{ ok: true; moved: number } | { ok: false; error: string; moved: number }> {
  let moved = 0;
  const fail = (error: string) => ({ ok: false as const, error, moved });

  const { data: rows, error } = await db.from("book_files").select("id, file_url").eq("book_id", bookId);
  if (error) return fail("The book's files could not be read. Nothing was changed.");

  for (const row of (rows ?? []) as { id: string; file_url: string | null }[]) {
    const from = row.file_url?.trim();
    if (!from) continue;

    // Another book naming the same object would lose its file.
    const { data: others, error: sharedError } = await db
      .from("book_files")
      .select("id")
      .eq("file_url", row.file_url as string)
      .neq("book_id", bookId)
      .limit(1);
    if (sharedError) return fail("The book's files could not be checked. Nothing was changed.");
    if (others?.length) return fail("Another book uses the same file, so it cannot be moved. Give this book its own PDF first.");

    const placed = await placeFile(from, placement, actor);
    if (!placed.ok) return fail(placed.error);
    if (!placed.moved) continue;
    moved++;

    const { data: updated } = await db
      .from("book_files")
      .update({ file_url: placed.url })
      .eq("id", row.id)
      .eq("file_url", row.file_url as string)
      .select("id");
    if (!updated?.length) {
      // Refused, lost, or somebody replaced the PDF meanwhile. Ask the row
      // before undoing: a lost ANSWER to a write that landed is not a failure.
      const { data: now, error: readError } = await db.from("book_files").select("file_url").eq("id", row.id).maybeSingle();
      if (now?.file_url !== placed.url) {
        if (!readError) await placeFile(placed.url, placement === "protected" ? "public" : "protected", actor);
        return fail("The book's file record could not be updated. Try again.");
      }
    }

    // The bytes did not change, only the address: without these the record
    // reads as stale and is extracted again, and its health row names nothing.
    const [digest, health] = await Promise.all([
      db
        .from("resource_index_state")
        .update({ source_digest: sourceDigest(placed.url) })
        .eq("record_type", "book")
        .eq("record_id", bookId)
        .eq("source_digest", sourceDigest(row.file_url as string)),
      db
        .from("file_health")
        .update({ url: placed.url })
        .eq("record_type", "book")
        .eq("record_id", bookId)
        .eq("field", "file_url")
        .eq("url", row.file_url as string),
    ]);
    if (digest.error || health.error) console.warn("[protected-file] index/health row not updated after a move");
  }
  return { ok: true, moved };
}
