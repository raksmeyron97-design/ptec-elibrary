// Publishing from the list goes through the same checks as the article's own
// page, and says what to fix in each article that was held back.

import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import { ToastProvider } from "@/components/admin/kit";
import en from "@/messages/en.json";

const publish = vi.hoisted(() => vi.fn());
const toggle = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/components/admin/access/AdminCapabilities", () => ({ useCan: () => true }));
vi.mock("@/app/actions/publication-workspace", () => ({ publishPublicationValidated: publish }));
vi.mock("@/app/actions/publications", () => ({ togglePublicationPublishStatus: toggle, deletePublication: vi.fn() }));

import ArticleList, { type ArticleRow } from "./ArticleList";

const row = (id: string): ArticleRow => ({
  id, slug: id, title: `Article ${id}`, articleType: "article", journalId: null, journalName: null, issueLine: "", volume: null,
  issueNo: null, doi: null, authorNames: null, byline: "", isPublished: false, dateLine: "", publishedAt: null, createdAt: "",
  viewCount: 0, downloadCount: 0,
});

it("publishes the ticked articles through the checks, and names what is missing", async () => {
  publish.mockImplementation(async (id: string) =>
    id === "a"
      ? { success: true }
      : id === "b"
        ? { success: false, error: "blocked", review: { errors: [{ code: "missing_full_text_link" }] } }
        : { success: false, error: "database error 42" },
  );
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ToastProvider>
        <ArticleList
          rows={["a", "b", "c"].map(row)}
          filters={{ q: "", status: "", type: "" }}
          sort={{ column: "created", dir: "desc" }}
          counts={{ all: 3, live: 0 }}
          paging={{ page: 1, totalPages: 1, totalItems: 3, pageSize: 20 }}
        />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getAllByRole("checkbox", { name: "Select all articles on this page" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "Publish" }));
  const list = (await screen.findByText("2 articles were not published")).closest("section")!;
  expect(toggle).not.toHaveBeenCalled();
  expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "Article b: Add the PDF, a DOI or a link to the publisher",
    "Article c: It could not be published. Try again.",
  ]);
  expect(within(list).getByRole("link", { name: "Article b" })).toHaveAttribute("href", "/admin/publications/edit/b");
  fireEvent.click(within(list).getByRole("button", { name: "Close this list" }));
  await waitFor(() => expect(screen.queryByText("2 articles were not published")).toBeNull());
});
