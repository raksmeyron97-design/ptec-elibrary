// The book covers shown beside each learning path, read once for a whole list.

import "server-only";

import { createServiceClient } from "@/lib/supabase/server";
import type { LearningPathSummary } from "@/app/actions/learning-paths";

const TABLES = { book: "books", research: "research_reports", catalog: "catalog_books", publication: "publications" } as const;

/** Path id → up to three cover URLs in curriculum order; a path whose books have no cover gets []. */
export async function getPathCovers(paths: readonly LearningPathSummary[]): Promise<Record<string, string[]>> {
  const db = createServiceClient();
  const keys = [...new Set(paths.flatMap((p) => p.coverKeys ?? []))];
  const covers = new Map<string, string>();

  await Promise.all(
    Object.entries(TABLES).map(async ([type, table]) => {
      const ids = keys.filter((k) => k.startsWith(`${type}:`)).map((k) => k.slice(type.length + 1));
      if (ids.length === 0) return;
      const { data, error } = await db.from(table).select("id, cover_url").in("id", ids);
      // A missing cover is drawn as a generated one, so a failed read costs a picture, not the page.
      if (error) console.error("[getPathCovers]", table, error.message);
      for (const row of data ?? []) if (row.cover_url) covers.set(`${type}:${row.id}`, row.cover_url);
    }),
  );

  return Object.fromEntries(
    paths.map((p) => [p.id, (p.coverKeys ?? []).map((k) => covers.get(k)).filter((url): url is string => !!url)]),
  );
}
