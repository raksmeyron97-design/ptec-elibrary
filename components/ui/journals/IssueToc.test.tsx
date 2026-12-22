import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import en from "@/messages/en.json";
import { mapRowToPublication } from "@/lib/publications";
import IssueToc from "./IssueToc";

vi.mock("next-intl/server", () => ({
  getTranslations: async ({ namespace }: { namespace: "journals" }) =>
    createTranslator({ locale: "en", messages: en, namespace }),
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const article = (id: string, article_type: string, page_start: string | null = null) =>
  mapRowToPublication({ id, slug: id, title: `Title ${id}`, article_type, page_start, created_at: "2026-01-01" });

async function toc(articles: ReturnType<typeof article>[], limit?: number) {
  const tree = await IssueToc({ articles, locale: "en", limit });
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      {tree}
    </NextIntlClientProvider>,
  );
}

describe("<IssueToc>", () => {
  it("groups by type under a heading, titles one level below", async () => {
    const { container } = await toc([article("a", "editorial", "4"), article("b", "article", "9"), article("c", "article")]);
    expect([...container.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Editorial", "Articles"]);
    expect(container.querySelectorAll("h4")).toHaveLength(3);
    expect(container.querySelector("li")!.textContent).toContain("pp. 4");
  });

  it("an issue of plain articles has no redundant heading and skips no level", async () => {
    const { container } = await toc([article("a", "article"), article("b", "article")]);
    expect([...container.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Title a", "Title b"]);
    expect(container.querySelectorAll("h4")).toHaveLength(0);
  });

  it("limit keeps the first articles in printed order", async () => {
    const { container } = await toc([article("a", "editorial"), article("b", "article"), article("c", "article")], 2);
    expect(container.querySelectorAll("li")).toHaveLength(2);
  });
});
