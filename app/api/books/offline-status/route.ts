// GET /api/books/offline-status?ids=<uuid>,<uuid>,…
//
// May the copies of these books that this device saved stay on it?
// (Institutional Book Access, Phase 6 — lib/books/offline-eligibility.ts.)
//
// The device asks; lib/offline.ts removes whatever this answers `keep: false`
// for. Three properties make that safe to act on:
//
//   * VIEWER-NEUTRAL. No viewer may keep a members-only, read-online-only or
//     catalogue-only book offline, so the answer is a fact about each book and
//     needs no session, no membership read, and reveals nothing a book's own
//     public page does not already say.
//   * FRESH. Read on every request, never through the `books` tag cache: the
//     point is to notice a change the cache may not have caught up with, and
//     a device asks about at most 20 books, rarely.
//   * NO GUESSING. A failed read is a 503 with no verdicts, never an empty
//     list — the client would read an empty list as "every book is gone" and
//     delete a reader's whole offline library over a timeout.
import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { blockedResponse } from "@/lib/security/blocked-response";
import { ratePolicy } from "@/lib/rate-limit-policy";
import { logSecurityEvent } from "@/lib/security-log";
import { requestSignals } from "@/lib/security/request-signals";
import { clientIp } from "@/lib/client-ip";
import { isMissingColumn } from "@/lib/db/missing-column";
import {
  offlineVerdicts,
  parseOfflineStatusIds,
  type OfflineEligibilityRow,
} from "@/lib/books/offline-eligibility";

const NO_STORE = { "Cache-Control": "private, no-store" };

// Each fallback drops ONE policy column, and only when the database says that
// column does not exist (a migration not yet applied — no book can be
// restricted by it). Any other error answers 503: falling back on it would
// read a members-only book as public on a bad moment.
const SELECTS = [
  "id, file_access, allow_download, audience_scope, book_files ( file_url, format )",
  "id, file_access, allow_download, book_files ( file_url, format )",
  "id, allow_download, book_files ( file_url, format )",
  "id, book_files ( file_url, format )",
];

type BookRow = {
  id: string;
  file_access?: string | null;
  allow_download?: boolean | null;
  audience_scope?: string | null;
  book_files?: { file_url?: string | null; format?: string | null }[] | { file_url?: string | null; format?: string | null } | null;
};

function toEligibilityRow(row: BookRow): OfflineEligibilityRow {
  const files = Array.isArray(row.book_files) ? row.book_files : row.book_files ? [row.book_files] : [];
  const pdf = files.find((f) => f?.format === "pdf") ?? files[0];
  return {
    id: row.id,
    file_access: row.file_access ?? null,
    allow_download: row.allow_download ?? null,
    audience_scope: row.audience_scope ?? null,
    fileUrl: pdf?.file_url ?? null,
  };
}

export async function GET(request: Request) {
  const ids = parseOfflineStatusIds(new URL(request.url).searchParams.get("ids"));
  if (!ids) {
    return NextResponse.json({ error: "Invalid ids." }, { status: 400, headers: NO_STORE });
  }

  const ip = clientIp(request.headers);
  const { limit, windowMs } = ratePolicy("offlineStatus");
  const rl = await rateLimit(`offline-status:${ip}`, limit, windowMs, {
    client: { headers: request.headers, where: "/api/books/offline-status" },
  });
  const blocked = blockedResponse(rl);
  if (blocked) return blocked;
  if (!rl.success) {
    logSecurityEvent({ type: "rate_limited", where: "/api/books/offline-status", ip, ...requestSignals(request.headers) });
    return NextResponse.json({ error: "Too many requests." }, { status: 429, headers: NO_STORE });
  }

  const supabase = createServiceClient();
  let data: BookRow[] | null = null;
  let error: { code?: string } | null = null;
  for (const select of SELECTS) {
    ({ data, error } = (await supabase
      .from("books")
      .select(select)
      .in("id", ids)
      .eq("is_published", true)) as { data: BookRow[] | null; error: { code?: string } | null });
    if (!isMissingColumn(error)) break;
  }
  if (error || !data) {
    return NextResponse.json({ error: "Unavailable." }, { status: 503, headers: NO_STORE });
  }

  return NextResponse.json(
    { books: offlineVerdicts(ids, data.map(toEligibilityRow)) },
    { headers: NO_STORE },
  );
}
