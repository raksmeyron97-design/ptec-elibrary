import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import enMessages from "@/messages/en.json";
import type { Publication, PublicationAffiliation, PublicationAuthorship } from "@/lib/publications";
import { articleAccess, articleAccessNote } from "@/lib/publications/article-access";
import { affiliationMarkers } from "@/lib/publications/article-layout";
import ArticleHeader from "./ArticleHeader";
import ArticleSectionNav from "./ArticleSectionNav";
import ArticleAccessPanel from "./ArticleAccessPanel";
import ArticleScholarship from "./ArticleScholarship";
import ArticlePrevNext from "./ArticlePrevNext";
import { resolveServerTree } from "./test-utils";

// Server components read their strings through next-intl/server. Serve them
// from the real English catalogue, so these tests fail on a missing key.
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const messages = (await import("@/messages/en.json")).default;
  return {
    getLocale: async () => "en",
    getTranslations: async (arg?: string | { namespace?: string }) =>
      createTranslator({
        locale: "en",
        messages,
        namespace: (typeof arg === "string" ? arg : arg?.namespace) as never,
      }),
  };
});
// Locale-aware links need the app's routing context; a plain anchor keeps the
// href assertions honest about what the page links to.
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
// The collections menu talks to server actions; its contract here is only
// that it is offered, with the localised label.
vi.mock("@/components/ui/books/ReadingListButton", () => ({
  default: ({ label }: { label?: { add: string } }) => <button type="button">{label?.add ?? "Add to List"}</button>,
}));
vi.mock("@/components/ui/books/ShareButton", () => ({
  default: ({ label }: { label?: string }) => <button type="button">{label}</button>,
}));

afterEach(() => cleanup());

const aff = (id: string, name: string): PublicationAffiliation => ({ id, name, name_km: null, city: "Phnom Penh", country: "Cambodia" });
const person = (n: number, affiliation_ids: string[], is_corresponding = false): PublicationAuthorship => ({
  author: {
    id: `a${n}`,
    full_name: `Author Number${n}`,
    full_name_km: null,
    orcid: null,
    email: null,
    bio: null,
    bio_km: null,
    photo_url: null,
    slug: `author-number${n}`,
  },
  author_order: n,
  is_corresponding,
  affiliation_ids,
});

function pub(over: Partial<Publication> = {}): Publication {
  return {
    id: "p1",
    slug: "handmade-conductivity",
    title: "Development of a Handmade Conductivity Measurement Device",
    title_km: "ការអភិវឌ្ឍឧបករណ៍វាស់ចរន្តអគ្គិសនី",
    article_type: "article",
    journal_name: "Journal of Chemical Education",
    volume: "91",
    issue_no: "11",
    page_start: "1971",
    page_end: "1975",
    article_no: null,
    doi: "10.1021/ed500287q",
    issn: "0021-9584",
    publication_date: "2014-11-11",
    abstract: "An abstract.",
    abstract_km: null,
    keywords: ["polypyrrole"],
    publisher: "American Chemical Society",
    isbn: null,
    subjects: ["Chemistry"],
    table_of_contents: [],
    learning_outcomes: [],
    faqs: [],
    license: "CC BY 4.0",
    copyright: null,
    language: "en",
    cover_url: null,
    has_pdf: true,
    pdf_url: null,
    seo_title: null,
    seo_description: null,
    og_image: null,
    references: [],
    is_published: true,
    published_at: "2014-11-11",
    view_count: 0,
    download_count: 0,
    created_at: "2026-01-01",
    author_names: null,
    authorships: [],
    ...over,
  };
}

async function renderHeader(
  p: Publication,
  opts: { affiliations?: PublicationAffiliation[]; doiHref?: string | null } = {},
) {
  const authorships = p.authorships ?? [];
  const { markerFor, ordered } = affiliationMarkers(authorships, opts.affiliations ?? []);
  const tree = await resolveServerTree(
    <ArticleHeader
      pub={p}
      typeLabel="Article"
      authorships={authorships}
      markerFor={markerFor}
      affiliations={ordered}
      fallbackNames={[]}
      citationLine="Journal of Chemical Education 2014, 91 (11), 1971–1975"
      doiHref={opts.doiHref === undefined ? "https://doi.org/10.1021/ed500287q" : opts.doiHref}
    />,
  );
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      {tree}
    </NextIntlClientProvider>,
  );
}

function renderPanel(p: Publication) {
  const note = articleAccessNote(p);
  const strings = enMessages.publicationDetail as Record<string, string>;
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ArticleAccessPanel
        id={p.id}
        title={p.title}
        fileHref="/api/publications/handmade-conductivity/file"
        shareUrl="https://library.example/journals/articles/handmade-conductivity"
        access={articleAccess(p)}
        note={"text" in note ? note.text : strings[note.key].replace("{license}", note.license ?? "")}
        askHref="/contact?subject=x"
      />
    </NextIntlClientProvider>,
  );
}

/** a precedes b in document order */
const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("ArticleHeader — hierarchy", () => {
  it("answers what / who / where / DOI, in that order — and nothing before the type", async () => {
    const affs = [aff("x", "Phnom Penh Teacher Education College")];
    const { container } = await renderHeader(pub({ authorships: [person(1, ["x"], true), person(2, ["x"])] }), { affiliations: affs });

    const type = screen.getByText("Article");
    const title = screen.getByRole("heading", { level: 1 });
    const authors = screen.getByRole("list", { name: "Authors" });
    const cite = container.querySelector("cite")!;
    expect(cite).toHaveTextContent("Journal of Chemical Education 2014, 91 (11), 1971–1975");
    const doi = screen.getByRole("link", { name: /10\.1021\/ed500287q/ });

    for (const [a, b] of [[type, title], [title, authors], [authors, cite], [cite, doi]] as const) {
      expect(before(a, b)).toBe(true);
    }
    // The journal and issue are links in the left column and the breadcrumb;
    // the masthead names them only in the citation line.
    expect(screen.queryByRole("link", { name: /Journal of Chemical Education/ })).toBeNull();
    expect(container.querySelector("header")?.firstElementChild).toBe(type);
  });

  it("has exactly one h1 — the title, whole — and marks a translated title's language", async () => {
    const long = "A".repeat(60) + " " + "B".repeat(60) + " Poly(3,4-ethylenedioxythiophene)–polystyrenesulfonate and a very long end";
    await renderHeader(pub({ title: long }));
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveTextContent(long); // never truncated
    expect(screen.getByText("ការអភិវឌ្ឍឧបករណ៍វាស់ចរន្តអគ្គិសនី")).toHaveAttribute("lang", "km");
  });

  it("shows the DOI as its full address", async () => {
    await renderHeader(pub());
    expect(screen.getByRole("link", { name: /10\.1021\/ed500287q/ })).toHaveAttribute("href", "https://doi.org/10.1021/ed500287q");
    expect(screen.getByRole("link", { name: /10\.1021\/ed500287q/ })).toHaveTextContent("https://doi.org/10.1021/ed500287q");
  });
});

describe("ArticleHeader — authors", () => {
  it("renders one author as one entity, linked to the profile, markers outside the link", async () => {
    await renderHeader(pub({ authorships: [person(1, ["x"], true)] }), { affiliations: [aff("x", "PTEC")] });
    const list = screen.getByRole("list", { name: "Authors" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    const link = within(list).getByRole("link", { name: "Author Number1" });
    expect(link).toHaveAttribute("href", "/authors/author-number1");
    // The marker and the corresponding mark are read as words, not glyphs.
    expect(list).toHaveTextContent("(Affiliations 1)");
    expect(list).toHaveTextContent("Corresponding author");
    expect(screen.getByRole("list", { name: "Affiliations" })).toHaveTextContent("PTEC");
  });

  it("shows every author when there are many — no et al. on the work's own page", async () => {
    const twelve = Array.from({ length: 12 }, (_, i) => person(i + 1, []));
    await renderHeader(pub({ authorships: twelve }));
    expect(within(screen.getByRole("list", { name: "Authors" })).getAllByRole("listitem")).toHaveLength(12);
    expect(screen.queryByText(/et al/)).toBeNull();
  });

  it("shows every affiliation openly, and renders none when there are none", async () => {
    const affs = Array.from({ length: 6 }, (_, i) => aff(`f${i}`, `Institution ${i}`));
    const { container } = await renderHeader(pub({ authorships: [person(1, affs.map((a) => a.id))] }), { affiliations: affs });
    expect(within(screen.getByRole("list", { name: "Affiliations" })).getAllByRole("listitem")).toHaveLength(6);
    expect(container.querySelector("details")).toBeNull();
    cleanup();
    await renderHeader(pub({ authorships: [person(1, [])] }));
    expect(screen.queryByRole("list", { name: "Affiliations" })).toBeNull();
  });
});

describe("ArticleHeader — never fabricates metadata", () => {
  it("drops a missing journal, issue, DOI and date rather than filling them in", async () => {
    const { container } = await renderHeader(pub({ journal_name: null, volume: null, issue_no: null, doi: null }), { doiHref: null });
    expect(container.querySelector('a[href^="https://doi.org/"]')).toBeNull();
    expect(screen.queryByText(/Vol\./)).toBeNull();
    expect(screen.queryByText(/Issue date/)).toBeNull();
  });
});

describe("ArticleAccessPanel — actions follow the access decision", () => {
  it("offers Read and PDF when the file may be downloaded, and never links the storage path", () => {
    const { container } = renderPanel(pub());
    expect(screen.getByRole("link", { name: "Read article" })).toHaveAttribute("href", "#fulltext");
    expect(screen.getByRole("link", { name: "Download PDF" })).toHaveAttribute(
      "href",
      "/api/publications/handmade-conductivity/file?download=1",
    );
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href") ?? "");
    expect(hrefs.some((h) => h.includes("publications/x/handmade.pdf"))).toBe(false);
  });

  it("says in one sentence what an open licence allows", () => {
    renderPanel(pub());
    expect(screen.getByRole("note")).toHaveTextContent("CC BY 4.0. You may read, download and share it.");
  });

  it("carries each of the article's utilities once", () => {
    renderPanel(pub());
    for (const name of ["Save", "Add to list", "Share"]) expect(screen.getAllByRole("button", { name })).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: "Cite" })).toHaveLength(1);
  });

  it("reading only: no PDF button, and the librarian's own reason is shown", () => {
    renderPanel(pub({ allow_download: false, download_disabled_reason: "Embargoed until print." }));
    expect(screen.getByRole("link", { name: "Read article" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Download PDF" })).toBeNull();
    expect(screen.getByRole("note")).toHaveTextContent("Embargoed until print.");
  });

  it("third-party rights: readable online, not downloadable", () => {
    renderPanel(pub({ license: "© 2014 American Chemical Society. All rights reserved.", publisher: "American Chemical Society" }));
    expect(screen.getByRole("link", { name: "Read article" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Download PDF" })).toBeNull();
  });

  it("citation-only: the primary action is the publisher, and the page says where the text is", () => {
    renderPanel(pub({ has_pdf: false }));
    const read = screen.getByRole("link", { name: /Read at the publisher/ });
    expect(read).toHaveAttribute("href", "https://doi.org/10.1021/ed500287q");
    expect(read).toHaveAttribute("target", "_blank");
    expect(screen.queryByRole("link", { name: "Read article" })).toBeNull();
    expect(screen.getByRole("note")).toHaveTextContent("full text is on the publisher's site");
  });

  it("no file and no publisher address: neither Read nor PDF, the page says so and offers the library", () => {
    renderPanel(pub({ has_pdf: false, doi: null }));
    expect(screen.getByRole("link", { name: "Ask a librarian" })).toHaveAttribute("href", "/contact?subject=x");
    expect(screen.queryByRole("link", { name: "Read article" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Download PDF" })).toBeNull();
    expect(screen.getByRole("note")).toHaveTextContent(enMessages.publicationDetail.noFileBody);
    // Secondary actions stay: a bibliographic record can still be cited and saved.
    expect(screen.getByRole("link", { name: "Cite" })).toHaveAttribute("href", "#cite");
  });
});

describe("ArticlePrevNext — at the end of the article", () => {
  it("links only the neighbours that exist", async () => {
    const tree = await resolveServerTree(
      <ArticlePrevNext previous={null} next={{ slug: "later", title: "Later", title_km: null }} locale="en" />,
    );
    render(<NextIntlClientProvider locale="en" messages={enMessages}>{tree}</NextIntlClientProvider>);
    expect(screen.queryByRole("link", { name: /Previous article/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Next article/ })).toHaveAttribute("href", "/journals/articles/later");
  });
});

describe("ArticleSectionNav", () => {
  const sections = [
    { id: "abstract" as const, label: "Abstract" },
    { id: "references" as const, label: "References" },
  ];
  const wrap = (ui: ReactNode) => render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);

  it("lists only the sections it is given, as in-page anchors", () => {
    wrap(<ArticleSectionNav sections={sections} variant="rail" />);
    const nav = screen.getByRole("navigation", { name: "On this page" });
    expect(within(nav).getByRole("link", { name: "Abstract" })).toHaveAttribute("href", "#abstract");
    expect(within(nav).getByRole("link", { name: "References" })).toHaveAttribute("href", "#references");
    expect(within(nav).queryByRole("link", { name: "Figures" })).toBeNull();
  });

  it("keeps only the control that belongs to navigation — the tools moved above it", () => {
    wrap(<ArticleSectionNav sections={sections} variant="rail" />);
    expect(screen.getByRole("link", { name: "Back to top" })).toHaveAttribute("href", "#publication-masthead");
    expect(screen.queryByRole("link", { name: "Download PDF" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cite this article" })).toBeNull();
  });

  it("renders nothing when there is no section", () => {
    const { container } = wrap(<ArticleSectionNav sections={[]} variant="inline" />);
    expect(container.querySelector("nav")).toBeNull();
  });
});

describe("ArticleScholarship — related, strongest relationship first", () => {
  const item = (id: string, title: string) => ({ id, slug: id, title, titleKm: null, authors: ["A. Author"], journal: "J", date: "2020-01-01" });

  it("orders journal → author → related and omits empty blocks", async () => {
    const tree = await resolveServerTree(
      <ArticleScholarship
        locale="en"
        journal={{ name: "J", href: "/journals/j", items: [item("j1", "Journal sibling")] }}
        author={{ name: "Set Seng", scholarUrl: "https://scholar.google.com/scholar?q=Set%20Seng", items: [item("a1", "Author work")] }}
        related={[{ ...item("r1", "Related work"), reason: "keywords" }]}
        books={null}
      />,
    );
    render(tree);
    const [journal, author, related] = ["More from this journal", "More by Set Seng", "Related articles"].map((name) =>
      screen.getByRole("heading", { level: 3, name }),
    );
    expect(before(journal, author) && before(author, related)).toBe(true);
    expect(screen.getByRole("link", { name: "Related work" })).toHaveAttribute("href", "/journals/articles/r1");
    cleanup();
    render(await resolveServerTree(<ArticleScholarship locale="en" journal={{ name: null, href: null, items: [] }} author={null} related={[]} books={null} />));
    expect(screen.queryByRole("heading")).toBeNull();
  });
});
