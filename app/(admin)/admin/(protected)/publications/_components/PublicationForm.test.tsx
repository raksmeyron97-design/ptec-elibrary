// What is typed in the article form reaches the save. The scalar fields
// (volume, DOI, dates…) are uncontrolled and are read from the <form> element;
// a refactor once stopped handing FormShell the form's ref and change handler,
// and every one of them was silently saved with the value it opened with.

import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, configure, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import { ToastProvider } from "@/components/admin/kit";
import type { Publication } from "@/lib/publications";
import en from "@/messages/en.json";
import km from "@/messages/km.json";

const save = vi.hoisted(() => vi.fn());
const saveDraft = vi.hoisted(() => vi.fn());
const loadDraft = vi.hoisted(() => vi.fn());
const dropDraft = vi.hoisted(() => vi.fn());
const publish = vi.hoisted(() => vi.fn());
const loadMedia = vi.hoisted(() => vi.fn());
const saveFigures = vi.hoisted(() => vi.fn());
const saveTables = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/publications",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/actions/publication-workspace", () => ({
  savePublicationWorkspace: save,
  savePublicationDraft: saveDraft,
  loadPublicationDraft: loadDraft,
  discardPublicationDraft: dropDraft,
  publishPublicationValidated: publish,
}));
vi.mock("@/app/actions/publications", () => ({
  togglePublicationPublishStatus: vi.fn(),
  checkPublicationSlugAvailable: vi.fn(async () => true),
  searchPublicationAuthors: vi.fn(async () => ({ data: [] })),
  getPublicationAffiliations: vi.fn(async () => ({ data: [] })),
  loadPublicationMedia: loadMedia,
  savePublicationFigures: saveFigures,
  savePublicationTables: saveTables,
  deletePublication: vi.fn(),
  upsertPublicationAuthor: vi.fn(),
  upsertPublicationAffiliation: vi.fn(),
}));
vi.mock("@/app/actions/article-doi", () => ({
  lookupArticleDoi: vi.fn(),
  prepareDoiAuthorships: vi.fn(),
  getPtecStaffFlags: vi.fn(async () => ({})),
  setAuthorPtecStaff: vi.fn(),
}));

import PublicationForm from "./PublicationForm";

const ARTICLE = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "an-article",
  title: "An article",
  article_type: "article",
  language: "en",
  volume: "1",
  content_revision: 1,
  is_published: false,
} as unknown as Publication;

const FULL = {
  ...ARTICLE,
  title: "A full article",
  title_km: "ចំណងជើង",
  slug: "a-full-article",
  article_type: "account",
  language: "km",
  journal_name: "A Journal",
  volume: "12",
  issue_no: "3",
  page_start: "101",
  page_end: "118",
  article_no: "e0123",
  publication_date: "2024-05-06",
  doi: "10.5555/full.1",
  license: "CC BY 4.0",
  copyright: "© 2024 The Authors",
  publisher: "A Press",
  isbn: "9789924000000",
  keywords: ["reading", "teacher education"],
  subjects: ["Education", "Science"],
  table_of_contents: [{ title: "Introduction", page: "1" }, { title: "Method", page: null }],
  learning_outcomes: ["Explain it", "Use it"],
  faqs: [{ question: "Who is it for?", answer: "Teachers." }],
  abstract: "Read this [cite:ref-abcd1234].",
  abstract_km: "អានអត្ថបទនេះ",
  references: [{ id: "ref-abcd1234", index: 1, text: "Author, A. (2019). Title." }],
  authorships: [{ author: { id: "a1", full_name: "Sok Dara" }, author_order: 1, is_corresponding: true, affiliation_ids: ["i1"] }],
  files: [{ id: "f1", label: "Survey", file_url: "https://files.test/s.pdf", file_type: "pdf", size_bytes: 9, sort_order: 0 }],
  pdf_url: "https://files.test/a.pdf",
  cover_url: "https://files.test/c.jpg",
  source_url: "https://publisher.test/a",
  allow_download: false,
  download_disabled_reason: "Ask the library.",
  content_revision: 3,
} as unknown as Publication;

/** What the form reads out of its plain fields. */
const FULL_SCALARS = {
  title_km: "ចំណងជើង",
  article_type: "account",
  language: "km",
  journal_name: "A Journal",
  volume: "12",
  issue_no: "3",
  page_start: "101",
  page_end: "118",
  article_no: "e0123",
  publication_date: "2024-05-06",
  doi: "10.5555/full.1",
  license: "CC BY 4.0",
  copyright: "© 2024 The Authors",
  publisher: "A Press",
  isbn: "9789924000000",
  keywords: "reading, teacher education",
  subjects: "Education, Science",
  table_of_contents: "Introduction :: 1\nMethod",
  learning_outcomes: "Explain it\nUse it",
  faqs: "Q: Who is it for?\nA: Teachers.",
};

/** What a save of FULL must send: every field, as it was stored. */
const FULL_DATA = Object.fromEntries(
  (
    [
      "slug", "title", "title_km", "article_type", "language", "journal_name", "volume", "issue_no", "page_start", "page_end",
      "article_no", "publication_date", "doi", "license", "copyright", "publisher", "isbn", "keywords", "subjects",
      "table_of_contents", "learning_outcomes", "faqs", "abstract", "abstract_km", "references", "pdf_url", "cover_url",
      "source_url", "allow_download", "download_disabled_reason",
    ] as (keyof Publication)[]
  ).map((key) => [key, FULL[key]]),
);

const typed: Record<string, string> = {
  title_km: "ចំណងជើង",
  volume: "42",
  issue_no: "7",
  page_start: "11",
  page_end: "22",
  article_no: "e9",
  publication_date: "2026-03-04",
  doi: "10.5555/zz.1",
  license: "CC BY 4.0",
  copyright: "© 2026",
  publisher: "A Press",
  isbn: "9789924000001",
};

const field = (name: string) => document.querySelector<HTMLInputElement>(`[name="${name}"]`)!;

function open(initial?: Publication) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ToastProvider>
        <PublicationForm initial={initial} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

// jsdom has no layout, so nothing to scroll.
Element.prototype.scrollIntoView = () => {};
// A busy machine needs more than the default second to run a whole save.
configure({ asyncUtilTimeout: 10_000 });

describe("<PublicationForm>", () => {
  beforeEach(() => {
    save.mockReset();
    save.mockResolvedValue({ success: true, id: ARTICLE.id, revision: 2 });
    saveDraft.mockReset();
    saveDraft.mockResolvedValue({ status: "saved" });
    loadDraft.mockReset();
    loadDraft.mockResolvedValue({ status: "none" });
    dropDraft.mockReset();
    dropDraft.mockResolvedValue({ success: true });
    publish.mockReset();
    loadMedia.mockReset();
    loadMedia.mockResolvedValue({ figures: [], tables: [] });
    saveFigures.mockReset();
    saveFigures.mockResolvedValue({ success: true });
    saveTables.mockReset();
    saveTables.mockResolvedValue({ success: true });
  });

  it("opening and saving an article changes nothing in it", async () => {
    open(FULL);
    fireEvent.keyDown(window, { key: "s", metaKey: true });
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0]).toEqual({
      publicationId: ARTICLE.id,
      expectedRevision: 3,
      data: FULL_DATA,
      authorships: [{ author_id: "a1", author_order: 1, is_corresponding: true, affiliation_ids: ["i1"] }],
      files: [{ label: "Survey", file_url: "https://files.test/s.pdf", file_type: "pdf", size_bytes: 9, sort_order: 0 }],
    });
    // Figures and tables nobody touched are not written again.
    await screen.findByText("Article saved.");
    expect(saveFigures).not.toHaveBeenCalled();
    expect(saveTables).not.toHaveBeenCalled();
  });

  it("autosaves every field, and restoring that copy brings every field back", async () => {
    vi.useFakeTimers();
    try {
      open(FULL);
      fireEvent.change(field("volume"), { target: { value: "13" } });
      await vi.advanceTimersByTimeAsync(3_100);
    } finally {
      vi.useRealTimers();
    }
    expect(saveDraft).toHaveBeenCalledTimes(1);
    const [target, payload] = saveDraft.mock.calls[0];
    expect(target).toEqual({ publicationId: ARTICLE.id });
    const spaced = (list: string) => list.split(",").map((s) => s.trim()).join(", ");
    expect({ ...payload.scalars, keywords: spaced(payload.scalars.keywords), subjects: spaced(payload.scalars.subjects) }).toEqual({
      ...FULL_SCALARS,
      volume: "13",
    });
    cleanup();

    // The same copy, restored over an article that holds almost nothing.
    loadDraft.mockResolvedValue({ status: "found", payload: JSON.parse(JSON.stringify(payload)), baseRevision: 1, updatedAt: "2026-12-01T03:00:00Z" });
    open({ ...ARTICLE, pdf_url: "https://files.test/a.pdf", cover_url: "https://files.test/c.jpg" } as Publication);
    fireEvent.click(await screen.findByRole("button", { name: "Continue with it" }));
    fireEvent.keyDown(window, { key: "s", metaKey: true });
    await waitFor(() => expect(save).toHaveBeenCalled());
    const saved = save.mock.calls[0][0];
    expect(saved.data).toEqual({ ...FULL_DATA, volume: "13" });
    expect(saved.authorships).toHaveLength(1);
    expect(saved.files).toHaveLength(1);
  });

  it("saves every plain field as typed", async () => {
    open(ARTICLE);
    for (const [name, value] of Object.entries(typed)) fireEvent.change(field(name), { target: { value } });
    fireEvent.keyDown(window, { key: "s", metaKey: true });
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(JSON.stringify(save.mock.calls[0])).toContain('"volume":"42"');
    for (const [name, value] of Object.entries(typed)) {
      expect(JSON.stringify(save.mock.calls[0]), name).toContain(`"${name}":${JSON.stringify(value)}`);
    }
  });

  it("counts typing in a plain field as an unsaved change", () => {
    open(ARTICLE);
    const leave = () => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(leave()).toBe(false);
    fireEvent.change(field("volume"), { target: { value: "42" } });
    expect(leave()).toBe(true);
  });

  it("opens a new article on the DOI page, and keeps the form's fields behind it", () => {
    open();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("New journal article");
    expect(field("volume").closest("[hidden]")).not.toBeNull();
    // ⌘S has no article in view to save.
    fireEvent.keyDown(window, { key: "s", metaKey: true });
    expect(save).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "The article has no DOI" }));
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    fireEvent.change(field("volume"), { target: { value: "42" } });
    fireEvent.click(screen.getByRole("button", { name: "Fill from a DOI instead" }));
    fireEvent.click(screen.getByRole("button", { name: "The article has no DOI" }));
    expect(field("volume").value).toBe("42");
  });

  it("saves a type picked from the list, and the pick alone counts as a change", async () => {
    open(ARTICLE);
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /^Type/ }));
    fireEvent.click(await screen.findByRole("option", { name: "Review" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0].data.article_type).toBe("review");
  });

  it("keeps the very last change in the copy of unsaved work", async () => {
    vi.useFakeTimers();
    try {
      open(ARTICLE);
      fireEvent.change(field("title"), { target: { value: "One" } });
      fireEvent.change(field("title"), { target: { value: "One two" } });
      await vi.advanceTimersByTimeAsync(3_100);
    } finally {
      vi.useRealTimers();
    }
    expect(saveDraft.mock.calls.at(-1)![1].title).toBe("One two");
  });

  it("stays unsaved when something was typed while the save was on its way", async () => {
    let finish = (_: unknown) => {};
    save.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    open(ARTICLE);
    fireEvent.change(field("volume"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    fireEvent.change(field("volume"), { target: { value: "3" } });
    finish({ success: true, id: ARTICLE.id, revision: 2 });
    await screen.findByText("Article saved.");
    expect(save.mock.calls[0][0].data.volume).toBe("2");
    expect(field("volume").value).toBe("3");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
  });

  it("keeps everything on screen when the save is refused, and says why", async () => {
    save.mockResolvedValue({ success: false, conflict: true, error: "x" });
    open(ARTICLE);
    fireEvent.change(field("volume"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText(/Someone saved this article while you were editing/)).toBeInTheDocument();
    expect(field("volume").value).toBe("2");
    expect(dropDraft).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
  });

  it("does not save an article without a title, and goes to the field", async () => {
    open(ARTICLE);
    fireEvent.change(field("title"), { target: { value: " " } });
    fireEvent.click(screen.getByRole("tab", { name: "Full text and files" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(save).not.toHaveBeenCalled();
    await waitFor(() => expect(field("title")).toHaveFocus());
    expect(field("title")).toHaveAccessibleDescription("Add the title");
  });

  describe("figures and tables", () => {
    const TABLE = { id: "t1", caption: "Hours", caption_km: null, notes: null, credit: "CC BY", header: ["Group", "Students"], rows: [["A", "42"]], sort_order: 0 };
    const FIGURE = { id: "g1", image_url: "https://files.test/f.png", caption: "Old", caption_km: null, alt_text: null, credit: null, sort_order: 0 };
    const cell = (row: number, col: number) => document.querySelector<HTMLTextAreaElement>(`[data-row="${row}"][data-col="${col}"]`)!;
    const openMedia = () => fireEvent.click(screen.getByRole("tab", { name: "Figures and tables" }));

    it("saves a table that was filled by pasting cells from Excel", async () => {
      open(ARTICLE);
      openMedia();
      await screen.findByText("No tables yet.");
      fireEvent.click(screen.getByRole("button", { name: "Add table" }));
      const data: Record<string, string> = { "text/plain": "Group\tStudents\nA\t42\nB\t45\nC\t41\n" };
      fireEvent.paste(cell(0, 0), { clipboardData: { getData: (type: string) => data[type] ?? "" } });
      expect(cell(3, 1).value).toBe("41");
      expect(screen.getByText("Pasted 4 rows and 2 columns.")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      await waitFor(() => expect(saveTables).toHaveBeenCalled());
      expect(saveTables.mock.calls[0]).toEqual([
        ARTICLE.id,
        [{ caption: "", caption_km: "", notes: "", credit: "", header: ["Group", "Students"], rows: [["A", "42"], ["B", "45"], ["C", "41"]] }],
      ]);
      expect(saveFigures).not.toHaveBeenCalled();
    });

    it("refuses a table with nothing in it before the article is saved", async () => {
      open(ARTICLE);
      openMedia();
      await screen.findByText("No tables yet.");
      fireEvent.click(screen.getByRole("button", { name: "Add table" }));
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      expect(await screen.findByText(/^Table 1: Fill in a column name/)).toBeInTheDocument();
      expect(save).not.toHaveBeenCalled();
    });

    it("keeps changed figures and tables in the copy of unsaved work, and restores them", async () => {
      loadMedia.mockResolvedValue({ figures: [FIGURE], tables: [TABLE] });
      open(ARTICLE);
      openMedia();
      await waitFor(() => expect(cell(1, 1)).not.toBeNull());
      vi.useFakeTimers();
      try {
        fireEvent.change(cell(1, 1), { target: { value: "43" } });
        fireEvent.change(screen.getByDisplayValue("Old"), { target: { value: "New" } });
        await vi.advanceTimersByTimeAsync(3_100);
      } finally {
        vi.useRealTimers();
      }
      const payload = JSON.parse(JSON.stringify(saveDraft.mock.calls[0][1]));
      cleanup();

      loadDraft.mockResolvedValue({ status: "found", payload, baseRevision: 1, updatedAt: "2026-12-01T03:00:00Z" });
      open(ARTICLE);
      fireEvent.click(await screen.findByRole("button", { name: "Continue with it" }));
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      await waitFor(() => expect(saveTables).toHaveBeenCalled());
      expect(saveTables.mock.calls[0][1][0]).toMatchObject({ caption: "Hours", credit: "CC BY", header: ["Group", "Students"], rows: [["A", "43"]] });
      expect(saveFigures.mock.calls[0][1]).toEqual([{ image_url: FIGURE.image_url, caption: "New", caption_km: "", alt_text: "", credit: "" }]);
    });

    it("never writes over figures and tables it could not read", async () => {
      loadMedia.mockResolvedValue({ figures: null, tables: null });
      open(ARTICLE);
      openMedia();
      expect(await screen.findAllByText(/could not be loaded, so they cannot be changed now/)).toHaveLength(2);
      expect(screen.getByRole("button", { name: "Add table" })).toBeDisabled();
      fireEvent.change(field("volume"), { target: { value: "2" } });
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      await screen.findByText("Article saved.");
      expect(saveFigures).not.toHaveBeenCalled();
      expect(saveTables).not.toHaveBeenCalled();
    });

    it("says so, and stays unsaved, when the article was stored but its tables were not", async () => {
      loadMedia.mockResolvedValue({ figures: [], tables: [TABLE] });
      saveTables.mockResolvedValue({ success: false, error: "no room" });
      open(ARTICLE);
      openMedia();
      await waitFor(() => expect(cell(1, 1)).not.toBeNull());
      fireEvent.change(cell(1, 1), { target: { value: "43" } });
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      expect(await screen.findByText(/its figures or tables were not. Save again. \(no room\)/)).toBeInTheDocument();
      expect(screen.queryByText("Article saved.")).toBeNull();
      await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled());
    });
  });

  describe("publishing", () => {
    const READY = { ...FULL, id: ARTICLE.id } as Publication;
    const publishSwitch = () => screen.getByRole("switch", { name: "Published" });

    it("waits for the save, because the server publishes what is saved", () => {
      open(READY);
      expect(publishSwitch()).toBeEnabled();
      fireEvent.change(field("volume"), { target: { value: "2" } });
      expect(publishSwitch()).toBeDisabled();
      expect(publishSwitch()).toHaveAccessibleDescription(/Save your changes first/);
    });

    it("is held back by what blocks it, and each item leads to its field", async () => {
      open(ARTICLE);
      expect(publishSwitch()).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: "Add the PDF, a DOI or a link to the publisher" }));
      await waitFor(() => expect(document.getElementById("pf-field-pdf")).toHaveFocus());
      expect(screen.getByRole("tab", { name: "Full text and files" })).toHaveAttribute("aria-selected", "true");
    });

    it("publishes through the checked action", async () => {
      publish.mockResolvedValue({ success: true });
      open(READY);
      fireEvent.click(publishSwitch());
      await waitFor(() => expect(publishSwitch()).toBeChecked());
      expect(publish).toHaveBeenCalledWith(ARTICLE.id);
      expect(screen.getByRole("link", { name: /^View page/ })).toBeInTheDocument();
    });
  });

  it("has words for every check, in both languages", () => {
    const source = readFileSync("lib/publications/review.ts", "utf8") + readFileSync("lib/publications/citations.ts", "utf8");
    const codes = new Set([...source.matchAll(/^\s+\| "([a-z_]+)"/gm)].map((m) => m[1]));
    expect(codes.size).toBeGreaterThan(30);
    for (const catalogue of [en, km]) {
      const words = catalogue.adminArticles.form.check as Record<string, string>;
      expect([...codes].filter((code) => !words[code])).toEqual([]);
    }
  });
});
