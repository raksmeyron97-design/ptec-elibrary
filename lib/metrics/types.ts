/**
 * What a metrics page shows about one record. Admin pages and public pages
 * (after lib/metrics/public.ts) draw from this same shape. Client-safe: types and constants only.
 * How the numbers are counted: docs/CONTENT-METRICS.md.
 */

export type MetricContentType = "book" | "research_report" | "publication";

/** What a metrics page is about. The messages choose their words by it. */
export type MetricsKind = "book" | "thesis" | "article" | "journal";

export const KIND_OF_TYPE = { book: "book", research_report: "thesis", publication: "article" } as const;

export type Measure = "views" | "opens" | "downloads";

/** What is counted per day. Opening and downloading an article only raise a
 *  lifetime counter, so a zero for them would be a false claim. */
export const MEASURES: Record<MetricsKind, readonly Measure[]> = {
  book: ["views", "opens", "downloads"],
  thesis: ["views", "opens", "downloads"],
  article: ["views"],
  journal: ["views"],
};

/** One Phnom Penh day. Days with nothing on them are left out. */
export type MetricDay = {
  /** YYYY-MM-DD */
  date: string;
  /** People, once a day each. The pages call these "views". */
  views: number;
  opens: number;
  downloads: number;
};

export type MetricTotals = { views: number; opens: number; downloads: number };

/** One part of a whole. `key` is a stored value ("search", "KH", "phone", "km"). */
export type MetricPart = { key: string; count: number };

/** `recorded` is the sum of the parts. The rest of the views carry nothing. */
export type MetricSplit = {
  parts: MetricPart[];
  recorded: number;
  /** Public pages only: every view outside the parts. Its value was not
   *  recorded, or belongs to a group too small to name. */
  other?: number;
};

export type MetricCountry = MetricPart & {
  /** In the language of the page. Browsers have no Khmer country names. */
  name: string;
};

export type MetricReading = {
  /** Signed-in readers with a saved position. */
  readers: number;
  /** Share of those readers, 0 to 100, who got at least this far. */
  reach: { percent: number; share: number }[];
  finished: number;
};

/** What the shared sections need. On a public page there is no number of
 *  readers: with one, a share would count a handful of people. */
export type ReachShares = Pick<MetricReading, "reach"> & { readers?: number };

export type PublicMetrics = Omit<ContentMetrics, "reading"> & { reading: Pick<MetricReading, "reach"> | null };

/** Either of the two, for the sections both pages draw. */
export type SharedMetrics = Omit<ContentMetrics, "reading"> & { reading: ReachShares | null };

export type RelatedRecord = {
  kind: Exclude<MetricsKind, "journal">;
  id: string;
  slug: string;
  title: string;
  author: string | null;
  coverUrl: string | null;
  readers: number;
};

export type ContentMetrics = {
  /** The first day that can be drawn: the day the record was added. */
  since: string;
  /** Today in Phnom Penh. */
  today: string;
  days: MetricDay[];
  totals: MetricTotals;
  entry: MetricSplit;
  device: MetricSplit;
  locale: MetricSplit;
  countries: { parts: MetricCountry[]; recorded: number; since: string | null; other?: number };
  /** Null below MIN_GROUP readers. */
  reading: MetricReading | null;
  /** 0 to 23, Phnom Penh time. Null without enough views. */
  busiestHour: number | null;
  related: RelatedRecord[];
};

/** Below this many people a split says more about persons than about a book. */
export const MIN_GROUP = 5;
