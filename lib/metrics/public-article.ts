import "server-only";

import { unstable_cache } from "next/cache";
import { authorList, toCitationLine } from "@/lib/citations";
import { TAGS } from "@/lib/cache/revalidate";
import { mapRowToPublication, PUBLICATION_PUBLIC_DETAIL_SELECT, type Publication } from "@/lib/publications";
import { articleAccess, type ArticleAccess } from "@/lib/publications/article-access";
import { createPublicClient } from "@/lib/supabase/public";

export type PublicMetricsArticle = {
  id: string;
  slug: string;
  title: string;
  titleKm: string | null;
  type: Publication["article_type"];
  authors: string[];
  citation: string;
  coverUrl: string | null;
  journalId: string | null;
  journalName: string | null;
  access: Pick<ArticleAccess, "mainAction" | "publisherHref">;
  addedAt: string;
};

/** The article page's own rule: published, and read as a visitor. A failed
 *  read throws: "not found" must not be cached after one timeout. */
export const getPublicMetricsArticle = unstable_cache(
  async (slug: string): Promise<PublicMetricsArticle | null> => {
    const { data, error } = await createPublicClient()
      .from("publications")
      .select(PUBLICATION_PUBLIC_DETAIL_SELECT)
      .eq("slug", slug)
      .eq("is_published", true)
      .maybeSingle();
    if (error) throw new Error(`Public metrics: article failed: ${error.message}`);
    if (!data) return null;
    const row = data as unknown as { created_at: string; journal_id: string | null };
    const pub = mapRowToPublication(data);
    const { mainAction, publisherHref } = articleAccess(pub);
    return {
      id: pub.id,
      slug: pub.slug,
      title: pub.title,
      titleKm: pub.title_km,
      type: pub.article_type,
      authors: authorList(pub),
      citation: toCitationLine(pub),
      coverUrl: pub.cover_url,
      journalId: row.journal_id,
      journalName: pub.journal_name,
      access: { mainAction, publisherHref },
      addedAt: row.created_at,
    };
  },
  ["public-metrics-article-v1"],
  { revalidate: 3600, tags: [TAGS.publications, TAGS.journals] },
);
