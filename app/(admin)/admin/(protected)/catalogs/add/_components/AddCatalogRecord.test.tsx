// Adding a book: the ISBN lookup fills the form and saves nothing, a refused
// save keeps what was typed, and typed work is never dropped without asking.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import AddCatalogRecord from "./AddCatalogRecord";
import { addCatalogBook } from "../../actions";
import { lookupCatalogIsbn } from "../../isbn-actions";

vi.mock("../../isbn-actions", () => ({ lookupCatalogIsbn: vi.fn() }));
vi.mock("../../actions", () => ({ addCatalogBook: vi.fn(), checkCatalogSlugAvailable: vi.fn().mockResolvedValue(true) }));
vi.mock("../../publisher-actions", () => ({ fetchPublisherDescription: vi.fn() }));
vi.mock("../../_components/CopiesPanel", () => ({ default: () => <p>copies panel</p> }));
vi.mock("@/app/actions/tags", () => ({ getAllTags: vi.fn().mockResolvedValue([]) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

// jsdom has no layout, so it cannot scroll to the first bad field.
Element.prototype.scrollIntoView = vi.fn();

const add = vi.mocked(addCatalogBook);

function renderPage() {
  const view = render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <AddCatalogRecord categories={[]} />
    </NextIntlClientProvider>,
  );
  return (name: string) => view.container.querySelector(`[name="${name}"]`) as HTMLInputElement;
}

async function toForm() {
  fireEvent.change(screen.getByLabelText("Scan or type the ISBN"), { target: { value: "9780134757599" } });
  fireEvent.click(screen.getByRole("button", { name: "Find" }));
  fireEvent.click(await screen.findByRole("button", { name: "Use this record" }));
}
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save book & add copies" }));

beforeEach(() => {
  add.mockReset();
  vi.mocked(lookupCatalogIsbn).mockResolvedValue({
    status: "ok", isbn13: "9780134757599", isbn10: null, local: [], koha: { status: "not_connected" }, lookedUp: true,
    outcomes: [{ provider: "open_library", status: "found", count: 1, cached: false }],
    candidates: [{
      provider: "open_library", providerRecordId: "1", title: "Refactoring", subtitle: null, authors: ["Martin Fowler"], publisher: "Addison-Wesley",
      year: 2018, language: "eng", pageCount: null, edition: null, subjects: [], description: null, coverSource: null, isbn13: "9780134757599", isbn10: null,
    }],
  });
});

describe("Add a catalog record", () => {
  it("fills the form from the chosen record and saves only on Save", async () => {
    const input = renderPage();
    await toForm();
    expect(input("title").value).toBe("Refactoring");
    expect(input("language").value).toBe("en");
    expect(add).not.toHaveBeenCalled();

    add.mockResolvedValue({ success: true, book: { id: "b1", slug: "refactoring", shelf_location: null, accession_number: null } });
    save();
    expect(await screen.findByText("copies panel")).toBeInTheDocument();
    expect(add.mock.calls[0][0].get("isbn")).toBe("9780134757599");
    fireEvent.click(screen.getByRole("button", { name: "Add another book" }));
    expect(screen.getByLabelText("Scan or type the ISBN")).toHaveValue("");
  });

  it("asks for the title before it troubles the server", async () => {
    const input = renderPage();
    await toForm();
    fireEvent.change(input("title"), { target: { value: " " } });
    save();
    expect(await screen.findByText("Enter the title.")).toBeInTheDocument();
    expect(add).not.toHaveBeenCalled();
  });

  it("keeps the fields when Koha finds a duplicate, and sends the librarian's decision", async () => {
    const input = renderPage();
    await toForm();
    add.mockResolvedValue({
      success: false, error: "Koha already has it.",
      kohaDuplicate: { biblioId: 77, title: "Refactoring", author: null, recordUrl: null, existingBookId: null, possiblyOurs: false },
    } as Awaited<ReturnType<typeof addCatalogBook>>);
    save();
    fireEvent.click(await screen.findByRole("button", { name: "Create a new record anyway" }));
    await waitFor(() => expect(add).toHaveBeenCalledTimes(2));
    expect(add.mock.calls[1][0].get("koha_confirm_not_duplicate")).toBe("1");
    expect(input("title").value).toBe("Refactoring");
  });

  it("asks before leaving typed work for the ISBN results", async () => {
    const input = renderPage();
    await toForm();
    fireEvent.change(input("publisher"), { target: { value: "Pearson" } });
    fireEvent.click(screen.getByRole("button", { name: "Back to ISBN results" }));
    expect(await screen.findByText("Discard unsaved changes?")).toBeInTheDocument();
    expect(input("publisher").value).toBe("Pearson");
  });
});
