import "server-only";

import { fetchAllRows } from "@/lib/admin/dashboard";
import { intlLocale, phnomPenhDay } from "@/components/admin/dashboard/formatters";
import { createServiceClient } from "@/lib/supabase/server";
import {
  busiestHourOf,
  daysOf,
  firstRecordedDay,
  readingOf,
  splitOf,
  startDay,
  totalsOf,
  type DailyRow,
} from "./aggregate";
import type { ContentMetrics, MetricContentType, RelatedRecord } from "./types";

type Service = ReturnType<typeof createServiceClient>;

const HOUR_WINDOW_DAYS = 180;
const RELATED_SHOWN = 6;

/**
 * Everything a metrics page shows about one record. The caller has already
 * decided that the viewer may see it: both tables refuse browsers, so this
 * reads with the service client.
 *
 * Any failed read throws. A zero here is a claim about a book, so a page that
 * could not ask must show its error screen and not "0 views".
 */
export async function getContentMetrics(
  type: MetricContentType,
  id: string,
  { since, locale, withHour = true }: {
    /** When the record was added (ISO). */
    since: string;
    locale: string;
    /** Public pages never show the hour, so they do not read it either. */
    withHour?: boolean;
  },
): Promise<ContentMetrics> {
  const db = createServiceClient();
  const [rows, furthest, busiestHour, related] = await Promise.all([
    dailyRows(db, type, id),
    type === "book" ? furthestReads(db, id) : [],
    withHour ? readBusiestHour(db, type, id) : null,
    type === "book" ? relatedBooks(db, id) : [],
  ]);

  const today = phnomPenhDay(new Date().toISOString())!;
  const days = daysOf(rows);
  const countries = splitOf(rows, "by_country");
  const names = new Intl.DisplayNames([intlLocale(locale)], { type: "region" });

  return {
    since: startDay(since, days, today),
    today,
    days,
    totals: totalsOf(days),
    entry: splitOf(rows, "by_entry"),
    device: splitOf(rows, "by_device"),
    locale: splitOf(rows, "by_locale"),
    countries: {
      parts: countries.parts.map((p) => ({ ...p, name: names.of(p.key) ?? p.key })),
      recorded: countries.recorded,
      since: firstRecordedDay(rows, "by_country"),
    },
    reading: readingOf(furthest),
    busiestHour,
    related,
  };
}

function dailyRows(db: Service, type: MetricContentType, id: string): Promise<DailyRow[]> {
  return fetchAllRows<DailyRow>((from, to) =>
    db
      .from("content_daily_metrics")
      .select("date, viewers, reader_opens, downloads, by_entry, by_country, by_device, by_locale")
      .eq("content_type", type)
      .eq("content_id", id)
      .order("date", { ascending: true })
      .range(from, to),
  );
}

async function furthestReads(db: Service, bookId: string): Promise<number[]> {
  const rows = await fetchAllRows<{ max_progress_pct: number | string | null; progress_pct: number | null }>((from, to) =>
    db
      .from("reading_progress")
      .select("max_progress_pct, progress_pct")
      .eq("book_id", bookId)
      .order("id", { ascending: true })
      .range(from, to),
  );
  return rows.map((r) => Math.max(Number(r.max_progress_pct ?? 0), r.progress_pct ?? 0));
}

/** The newest 1,000 views are plenty to name an hour, and fit in one answer. */
async function readBusiestHour(db: Service, type: MetricContentType, id: string): Promise<number | null> {
  const from = new Date(Date.now() - HOUR_WINDOW_DAYS * 86_400_000).toISOString();
  const { data, error } = await db
    .from("view_logs")
    .select("viewed_at")
    .eq("content_type", type)
    .eq("content_id", id)
    .gte("viewed_at", from)
    .order("viewed_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(`Content metrics: view hours failed: ${error.message}`);
  return busiestHourOf(data.map((r) => r.viewed_at as string));
}

/** content_co_readers does not know what is still published, so ask `books`. */
async function relatedBooks(db: Service, bookId: string): Promise<RelatedRecord[]> {
  const pairs = await db
    .from("content_co_readers")
    .select("other_id, readers")
    .eq("content_type", "book")
    .eq("content_id", bookId)
    .eq("other_type", "book")
    .order("readers", { ascending: false })
    .order("other_id", { ascending: true });
  if (pairs.error) throw new Error(`Content metrics: related records failed: ${pairs.error.message}`);
  if (pairs.data.length === 0) return [];

  const books = await db
    .from("books")
    .select("id, slug, title, cover_url, authors(name)")
    .in("id", pairs.data.map((p) => p.other_id))
    .eq("is_published", true);
  if (books.error) throw new Error(`Content metrics: related books failed: ${books.error.message}`);

  const byId = new Map(books.data.map((b) => [b.id as string, b]));
  return pairs.data.flatMap((pair) => {
    const book = byId.get(pair.other_id);
    if (!book) return [];
    const author = Array.isArray(book.authors) ? book.authors[0] : (book.authors as { name: string | null } | null);
    return [{ id: book.id, slug: book.slug, title: book.title, author: author?.name ?? null, coverUrl: book.cover_url, readers: pair.readers }];
  }).slice(0, RELATED_SHOWN);
}
