import "server-only";

import { unstable_cache } from "next/cache";
import { findDuplicateGroups } from "@/lib/admin/duplicates";
import { duplicateGroupFingerprint } from "@/lib/admin/duplicate-dismissal";
import { loadDismissals, loadDuplicateBooks } from "@/lib/admin/duplicate-scan";
import { TAGS } from "@/lib/cache/revalidate";
import { createServiceClient } from "@/lib/supabase/server";

// The counts beside the section tabs of the book pages. A count that cannot be
// read is `null` and the tab shows none: "0" would say the queue is empty.

export async function countFeaturedBooks(): Promise<number | null> {
  const { count, error } = await createServiceClient()
    .from("books")
    .select("id", { count: "exact", head: true })
    .not("featured_at", "is", null);
  return error ? null : count;
}

export async function countPendingRetiredUrls(): Promise<number | null> {
  const { count, error } = await createServiceClient()
    .from("retired_url_queue")
    .select("path", { count: "exact", head: true })
    .eq("resolution", "pending");
  return error ? null : count;
}

// Finding duplicates reads every published book, too much for each page view.
// A change to a book makes the list stale; the next view gets it looked at again.
const cachedGroupFingerprints = unstable_cache(
  async () => {
    const { books, incomplete } = await loadDuplicateBooks();
    // Thrown so that a wrong answer is never kept.
    if (incomplete) throw new Error("duplicate scan incomplete");
    return findDuplicateGroups(books).map((group) => duplicateGroupFingerprint(group.books.map((book) => book.id)));
  },
  ["admin-duplicate-group-fingerprints"],
  { revalidate: 600, tags: [TAGS.books] },
);

export async function countDuplicateGroups(): Promise<number | null> {
  const [groups, dismissals] = await Promise.all([cachedGroupFingerprints().catch(() => null), loadDismissals()]);
  if (!groups || dismissals.unavailable) return null;
  const dismissed = new Set(dismissals.rows.map((row) => row.fingerprint));
  return groups.filter((fingerprint) => !dismissed.has(fingerprint)).length;
}
