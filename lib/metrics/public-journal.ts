import "server-only";

import { unstable_cache } from "next/cache";
import { fetchAllRows } from "@/lib/admin/dashboard";
import { TAGS } from "@/lib/cache/revalidate";
import { createPublicClient } from "@/lib/supabase/public";
import { getSummedMetrics } from "./content-metrics";
import { toPublicSum } from "./public";
import type { PublicMetrics } from "./types";

const ARTICLES_SHOWN = 10;

export type JournalArticle = { id: string; slug: string; title: string; coverUrl: string | null; views: number };

type Row = { id: string; slug: string; title: string; cover_url: string | null; created_at: string };

/** A journal is its published articles: views of the journal's own page are
 *  not recorded. It starts on the day its first article was added. */
export const getPublicJournalMetrics = unstable_cache(
  async (journalId: string, locale: string): Promise<{ metrics: PublicMetrics; count: number; articles: JournalArticle[] }> => {
    const rows = await fetchAllRows<Row>((from, to) =>
      createPublicClient()
        .from("publications")
        .select("id, slug, title, cover_url, created_at")
        .eq("journal_id", journalId)
        .eq("is_published", true)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    );
    const since = rows[0]?.created_at ?? new Date().toISOString();
    const { total, each } = await getSummedMetrics("publication", rows.map((r) => r.id), { since, locale });
    return {
      metrics: toPublicSum(total, [...each.values()]),
      count: rows.length,
      articles: rows
        .map((r) => ({ id: r.id, slug: r.slug, title: r.title, coverUrl: r.cover_url, views: each.get(r.id)!.totals.views }))
        .filter((a) => a.views > 0)
        .sort((a, b) => b.views - a.views)
        .slice(0, ARTICLES_SHOWN),
    };
  },
  ["public-journal-metrics-v1"],
  { revalidate: 3600, tags: [TAGS.journals, TAGS.publications] },
);
