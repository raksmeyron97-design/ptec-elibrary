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
import { KIND_OF_TYPE, type ContentMetrics, type MetricContentType, type RelatedRecord } from "./types";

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
    dailyRows(db, type, [id]),
    type === "book" ? furthestReads(db, id) : [],
    withHour ? readBusiestHour(db, type, id) : null,
    relatedRecords(db, type, id),
  ]);
  return { ...figuresOf(rows, since, locale), reading: readingOf(furthest), busiestHour, related };
}

/**
 * The figures of several records of one type added up, and those of each. One
 * person who opened two of them counts in both: the sum is views, not people.
 * Reading, the hour and related records do not add up, so they are left out.
 */
export async function getSummedMetrics(
  type: MetricContentType,
  ids: string[],
  { since, locale }: { since: string; locale: string },
): Promise<{ total: ContentMetrics; each: Map<string, ContentMetrics> }> {
  const rows = await dailyRows(createServiceClient(), type, ids);
  const byId = new Map<string, DailyRow[]>(ids.map((id) => [id, []]));
  for (const row of rows) byId.get(row.content_id)?.push(row);
  const alone = { reading: null, busiestHour: null, related: [] };
  return {
    total: { ...figuresOf(rows, since, locale), ...alone },
    each: new Map([...byId].map(([id, own]) => [id, { ...figuresOf(own, since, locale), ...alone }])),
  };
}

function figuresOf(rows: DailyRow[], since: string, locale: string): Omit<ContentMetrics, "reading" | "busiestHour" | "related"> {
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
  };
}

/** The ids travel in the address of the request, so not too many at once. */
const IDS_AT_ONCE = 100;

async function dailyRows(db: Service, type: MetricContentType, ids: string[]): Promise<(DailyRow & { content_id: string })[]> {
  const groups = Array.from({ length: Math.ceil(ids.length / IDS_AT_ONCE) }, (_, i) => ids.slice(i * IDS_AT_ONCE, (i + 1) * IDS_AT_ONCE));
  const rows = await Promise.all(groups.map((group) =>
    fetchAllRows<DailyRow & { content_id: string }>((from, to) =>
      db
        .from("content_daily_metrics")
        .select("content_id, date, viewers, reader_opens, downloads, by_entry, by_country, by_device, by_locale")
        .eq("content_type", type)
        .in("content_id", group)
        .order("date", { ascending: true })
        .order("content_id", { ascending: true })
        .range(from, to),
    ),
  ));
  return rows.flat();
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

const RECORDS = {
  book: { table: "books", select: "id, slug, title, cover_url, authors(name)" },
  research_report: { table: "research_reports", select: "id, slug, title, cover_url, author_names" },
  publication: { table: "publications", select: "id, slug, title, cover_url" },
} as const;

type RecordRow = {
  id: string;
  slug: string;
  title: string;
  cover_url: string | null;
  author_names?: string | null;
  authors?: { name: string | null } | { name: string | null }[] | null;
};

/** What the same readers opened. A book's page is about books; a thesis or an
 *  article has few of its own kind beside it, so theirs may name any record.
 *  content_co_readers does not know what is still published, so ask. */
async function relatedRecords(db: Service, type: MetricContentType, id: string): Promise<RelatedRecord[]> {
  const wanted: MetricContentType[] = type === "book" ? ["book"] : ["book", "research_report", "publication"];
  const pairs = await db
    .from("content_co_readers")
    .select("other_type, other_id, readers")
    .eq("content_type", type)
    .eq("content_id", id)
    .in("other_type", wanted)
    .order("readers", { ascending: false })
    .order("other_id", { ascending: true });
  if (pairs.error) throw new Error(`Content metrics: related records failed: ${pairs.error.message}`);

  const found = new Map<string, RelatedRecord>();
  await Promise.all(wanted.map(async (other) => {
    const near = pairs.data.filter((p) => p.other_type === other);
    if (near.length === 0) return;
    const { table, select } = RECORDS[other];
    const { data, error } = await db.from(table).select(select).in("id", near.map((p) => p.other_id)).eq("is_published", true);
    if (error) throw new Error(`Content metrics: related ${table} failed: ${error.message}`);
    for (const row of data as unknown as RecordRow[]) {
      const author = Array.isArray(row.authors) ? row.authors[0] : row.authors;
      found.set(row.id, {
        kind: KIND_OF_TYPE[other],
        id: row.id,
        slug: row.slug,
        title: row.title,
        author: author?.name ?? row.author_names ?? null,
        coverUrl: row.cover_url,
        readers: near.find((p) => p.other_id === row.id)!.readers,
      });
    }
  }));
  return pairs.data.flatMap((pair) => found.get(pair.other_id) ?? []).slice(0, RELATED_SHOWN);
}
