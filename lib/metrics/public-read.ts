import "server-only";

import { unstable_cache } from "next/cache";
import { TAGS } from "@/lib/cache/revalidate";
import { getContentMetrics } from "./content-metrics";
import { toPublicMetrics } from "./public";
import type { MetricContentType } from "./types";

/** Small groups are folded before anything is stored, so neither the cache nor
 *  a page ever holds them. The daily table changes once a night. */
const cached = (type: MetricContentType, tags: string[]) =>
  unstable_cache(
    async (id: string, since: string, locale: string) =>
      toPublicMetrics(await getContentMetrics(type, id, { since, locale, withHour: false })),
    ["public-content-metrics-v1", type],
    { revalidate: 3600, tags },
  );

// A page names related records, so it follows every collection it may name.
const ALL = [TAGS.books, TAGS.theses, TAGS.publications];

export const getPublicBookMetrics = cached("book", [TAGS.books]);
export const getPublicThesisMetrics = cached("research_report", ALL);
export const getPublicArticleMetrics = cached("publication", ALL);
