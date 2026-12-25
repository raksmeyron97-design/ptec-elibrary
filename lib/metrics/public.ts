import { MIN_GROUP, type ContentMetrics, type MetricPart, type MetricReading, type PublicMetrics, type RelatedRecord } from "./types";

/** Below this many views a public page shows the totals and nothing else. */
export const PUBLIC_MIN_VIEWS = 20;

/**
 * Names only the groups of at least MIN_GROUP and folds the rest into `other`,
 * together with the views that recorded nothing.
 *
 * What is folded must not come back by subtraction. When `other` would itself
 * be under MIN_GROUP, the smallest named group joins it.
 */
export function foldSmall<P extends MetricPart>(
  split: { parts: P[]; recorded: number },
  total: number,
): { parts: P[]; recorded: number; other: number } {
  const parts = split.parts.filter((p) => p.count >= MIN_GROUP).sort((a, b) => b.count - a.count);
  const sum = () => parts.reduce((all, p) => all + p.count, 0);
  const hidden = split.recorded - sum();
  let other = Math.max(hidden, total - sum());

  if (hidden > 0) {
    while (other < MIN_GROUP && parts.length > 0) other += parts.pop()!.count;
  }
  // Too few to mention: a handful without a record, or a record with no named group.
  if (other < MIN_GROUP) other = 0;
  return { parts, recorded: sum(), other };
}

/** Shares to the nearest tenth, without the number of readers or of those who
 *  finished: "2 of 6 readers" is a group of two. */
function publicReach({ reach }: MetricReading): PublicMetrics["reading"] {
  return { reach: reach.map((r) => ({ percent: r.percent, share: Math.round(r.share / 10) * 10 })) };
}

/**
 * The part of a record's metrics that any visitor may have. It runs on the
 * server: what it drops never reaches the browser.
 *
 * Totals per day stay as they are; they say how many, not who. The hour goes,
 * and so does everything but the totals of a record that few people opened.
 */
export function toPublicMetrics(metrics: ContentMetrics): PublicMetrics {
  const { totals } = metrics;
  const enough = totals.views >= PUBLIC_MIN_VIEWS;
  const fold = <P extends MetricPart>(split: { parts: P[]; recorded: number }) =>
    enough ? foldSmall(split, totals.views) : { parts: [], recorded: 0, other: 0 };
  const countries = fold(metrics.countries);

  // Built field by field: a new field of ContentMetrics is not public by default.
  return {
    since: metrics.since,
    today: metrics.today,
    totals: { views: totals.views, opens: totals.opens, downloads: totals.downloads },
    days: enough ? metrics.days : [],
    entry: fold(metrics.entry),
    device: fold(metrics.device),
    locale: fold(metrics.locale),
    countries: { ...countries, since: countries.parts.length > 0 ? metrics.countries.since : null },
    reading: enough && metrics.reading && metrics.reading.readers >= MIN_GROUP ? publicReach(metrics.reading) : null,
    busiestHour: null,
    related: enough ? metrics.related.filter((r: RelatedRecord) => r.readers >= MIN_GROUP) : [],
  };
}

/**
 * The public figures of a journal: its articles added up.
 *
 * Each article has a public page too. A country with 6 views in the journal
 * and 5 on one article's page would say that one came from the other article.
 * So the sum may go past what the articles' own pages show only by a whole
 * group; otherwise it stays at what they show and the rest is folded.
 */
export function toPublicSum(total: ContentMetrics, each: ContentMetrics[]): PublicMetrics {
  const shown = each.map(toPublicMetrics);
  const safe = <P extends MetricPart, S extends { parts: P[]; recorded: number }>(
    split: S,
    name: "entry" | "device" | "locale" | "countries",
  ): S => {
    const known = new Map<string, number>();
    for (const article of shown) {
      for (const part of article[name].parts) known.set(part.key, (known.get(part.key) ?? 0) + part.count);
    }
    return {
      ...split,
      parts: split.parts.map((part) => {
        const already = known.get(part.key) ?? 0;
        return part.count - already >= MIN_GROUP ? part : { ...part, count: already };
      }),
    };
  };
  return toPublicMetrics({
    ...total,
    entry: safe(total.entry, "entry"),
    device: safe(total.device, "device"),
    locale: safe(total.locale, "locale"),
    countries: safe(total.countries, "countries"),
  });
}

/** "Number 2 of 9 most viewed": only in the upper half of a shelf that is long
 *  enough for a place on it to mean something. */
export function worthRanking(rank: number, peers: number): boolean {
  return peers > 4 && rank <= 10 && rank * 2 <= peers;
}
