// lib/journals/toc.ts — an issue's table of contents, grouped by article type.
// Pure; unit-tested.

import type { ArticleType } from "@/lib/publications";

export type TocGroup<T> = { type: ArticleType; articles: T[] };

/**
 * Group articles by type. The input order is the printed one
 * (compareArticlesInIssue) and is kept: a group stands where its first article
 * does, and articles keep their order inside it.
 */
export function groupByArticleType<T extends { article_type: ArticleType }>(articles: readonly T[]): TocGroup<T>[] {
  const groups = new Map<ArticleType, T[]>();
  for (const a of articles) {
    const group = groups.get(a.article_type);
    if (group) group.push(a);
    else groups.set(a.article_type, [a]);
  }
  return [...groups].map(([type, list]) => ({ type, articles: list }));
}
