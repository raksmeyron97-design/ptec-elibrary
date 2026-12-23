// What is typed in the article form reaches the save. The scalar fields
// (volume, DOI, dates…) are uncontrolled and are read from the <form> element;
// a refactor once stopped handing FormShell the form's ref and change handler,
// and every one of them was silently saved with the value it opened with.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import type { Publication } from "@/lib/publications";
import en from "@/messages/en.json";

const save = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/publications",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/actions/publication-workspace", () => ({
  savePublicationWorkspace: save,
  savePublicationDraft: vi.fn(async () => ({ status: "saved" })),
  loadPublicationDraft: vi.fn(async () => ({ status: "none" })),
  discardPublicationDraft: vi.fn(async () => undefined),
  publishPublicationValidated: vi.fn(),
}));
vi.mock("@/app/actions/publications", () => ({
  togglePublicationPublishStatus: vi.fn(),
  checkPublicationSlugAvailable: vi.fn(async () => true),
  searchPublicationAuthors: vi.fn(async () => ({ data: [] })),
  getPublicationAffiliations: vi.fn(async () => ({ data: [] })),
  getPublicationFigures: vi.fn(async () => []),
  savePublicationFigures: vi.fn(),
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
  article_type: "review",
};

const field = (name: string) => document.querySelector<HTMLInputElement>(`[name="${name}"]`)!;

function open(initial?: Publication) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <PublicationForm initial={initial} pageTitle="Edit article" pageDescription="" />
    </NextIntlClientProvider>,
  );
}

describe("<PublicationForm>", () => {
  beforeEach(() => {
    save.mockReset();
    save.mockResolvedValue({ success: true, id: ARTICLE.id, revision: 2 });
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
});
