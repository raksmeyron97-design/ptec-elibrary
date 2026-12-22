import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "@/messages/en.json";
import km from "@/messages/km.json";
import { mapRowToPublication } from "@/lib/publications";
import PublicationListItem from "./PublicationListItem";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, prefetch: _prefetch, ...rest }: { href: string; children: React.ReactNode; prefetch?: boolean }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const full = {
  id: "1",
  slug: "a",
  title: "A Handmade Conductivity Device",
  article_type: "article",
  author_names: "Set Seng, Masakazu Kita",
  journal_name: "Journal of Chemical Education",
  volume: "91",
  issue_no: "11",
  page_start: "1971",
  page_end: "1975",
  publication_date: "2014-11-11",
  created_at: "2026-01-01",
  doi: "10.1021/ed500287q",
  license: "CC BY 4.0",
  has_pdf: true,
};

function row(over: Record<string, unknown> = {}, locale: "en" | "km" = "en", ptecAuthor = false) {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "km" ? km : en}>
      <ol>
        <PublicationListItem publication={mapRowToPublication({ ...full, ...over })} ptecAuthor={ptecAuthor} />
      </ol>
    </NextIntlClientProvider>,
  );
}

describe("<PublicationListItem>", () => {
  it("shows type, access, title, authors, citation and the full DOI link", () => {
    const { container, getByRole } = row({}, "en", true);
    const text = container.textContent!;
    expect(text).toContain("Article · PTEC author");
    expect(text).toContain("Open access");
    expect(text).toContain("Set Seng, Masakazu Kita");
    expect(text).toContain("Journal of Chemical Education, 91(11), 1971–1975, 2014");
    expect(getByRole("link", { name: full.title }).getAttribute("href")).toBe("/journals/articles/a");
    expect(getByRole("link", { name: "https://doi.org/10.1021/ed500287q" })).toBeTruthy();
  });

  it("a sparse record leaves nothing empty and never prints the import year", () => {
    const { container } = row({
      author_names: null, journal_name: null, volume: null, issue_no: null,
      page_start: null, page_end: null, publication_date: null, doi: null, has_pdf: false,
    });
    expect(container.querySelectorAll("p")).toHaveLength(0);
    expect(container.textContent).not.toContain("2026");
    expect(container.textContent).toContain("Record only");
  });

  it("marks the language of a title that differs from the page's", () => {
    expect(row({}, "km").container.querySelector("h3")!.lang).toBe("en");
    expect(row({ title: "ការបង្រៀនអំណាន" }).container.querySelector("h3")!.lang).toBe("km");
  });
});
