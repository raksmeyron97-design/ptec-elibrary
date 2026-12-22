import { describe, expect, it } from "vitest";
import type { ArticleType } from "@/lib/publications";
import { groupByArticleType } from "./toc";

const a = (id: string, article_type: ArticleType) => ({ id, article_type });

describe("groupByArticleType", () => {
  it("keeps the printed order of groups and of articles inside them", () => {
    const groups = groupByArticleType([a("1", "editorial"), a("2", "article"), a("3", "review"), a("4", "article")]);
    expect(groups.map((g) => [g.type, g.articles.map((x) => x.id)])).toEqual([
      ["editorial", ["1"]],
      ["article", ["2", "4"]],
      ["review", ["3"]],
    ]);
  });
  it("an empty issue has no groups", () => {
    expect(groupByArticleType([])).toEqual([]);
  });
});
