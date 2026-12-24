import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BookRequest } from "@/app/actions/book-requests";
import { AdminCapabilitiesProvider } from "@/components/admin/access/AdminCapabilities";
import { ToastProvider } from "@/components/admin/kit";
import en from "@/messages/en.json";
import BookRequestsClient from "./BookRequestsClient";

const { update, remove } = vi.hoisted(() => ({ update: vi.fn(), remove: vi.fn() }));
vi.mock("@/app/actions/book-requests", () => ({
  adminUpdateBookRequest: update,
  adminDeleteBookRequest: remove,
}));

const row = (over: Partial<BookRequest>): BookRequest => ({
  id: "a",
  user_id: null,
  kind: "acquisition",
  title: "English Grammar",
  author: null,
  isbn: null,
  source_url: null,
  reason: "For the Year 2 class.",
  status: "pending",
  admin_note: null,
  created_at: "2026-12-19T03:00:00Z",
  updated_at: "2026-12-19T03:00:00Z",
  ...over,
});

const ROWS = [
  row({ admin_note: "Ask Dara" }),
  row({ id: "b", title: "My thesis", kind: "deposit" }),
  row({ id: "c", title: "Old atlas", status: "rejected" }),
];

function show(level: "read" | "write" = "write") {
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Phnom_Penh">
      <ToastProvider>
        <AdminCapabilitiesProvider role="librarian" isSuperAdmin={false} perms={{ books: level }}>
          <BookRequestsClient requests={ROWS} />
        </AdminCapabilitiesProvider>
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}
/** jsdom draws both layouts; the table is enough. */
const table = () => within(screen.getByRole("table"));
const openPanel = (title: string) => {
  fireEvent.click(table().getByRole("button", { name: `Details and note for ${title}` }));
  return within(screen.getByRole("dialog"));
};

beforeEach(() => {
  update.mockResolvedValue({ success: true });
  remove.mockResolvedValue({ success: true });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("BookRequestsClient", () => {
  it("approves from the row, keeps the saved note and updates the counts", async () => {
    show();
    expect(screen.getByText("2 pending")).toBeTruthy();
    fireEvent.click(table().getByRole("button", { name: "Approve English Grammar" }));
    await waitFor(() => expect(screen.getByText("1 pending")).toBeTruthy());
    expect(update).toHaveBeenCalledWith("a", "approved", "Ask Dara");
    expect(screen.getByRole("button", { name: /^Approved\s*1$/ })).toBeTruthy();
    expect(table().queryByRole("button", { name: "Approve English Grammar" })).toBeNull();
  });

  it("saves a note without changing the status", async () => {
    show();
    const panel = openPanel("Old atlas");
    fireEvent.change(panel.getByLabelText("Admin note"), { target: { value: " Out of scope " } });
    fireEvent.click(panel.getByRole("button", { name: "Save note" }));
    await waitFor(() => expect(screen.getByText("Note saved.")).toBeTruthy());
    expect(update).toHaveBeenCalledWith("c", "rejected", "Out of scope");
  });

  it("keeps the panel and the typed note when saving fails", async () => {
    update.mockRejectedValue(new Error("offline"));
    show();
    const panel = openPanel("My thesis");
    fireEvent.change(panel.getByLabelText("Admin note"), { target: { value: "Call back" } });
    fireEvent.click(panel.getByRole("button", { name: "Reject" }));
    await waitFor(() => expect(screen.getByText(/Could not update/)).toBeTruthy());
    expect(panel.getByLabelText<HTMLTextAreaElement>("Admin note").value).toBe("Call back");
    expect(screen.getByText("2 pending")).toBeTruthy();
  });

  it("filters by kind and search, and clears both", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Type: Requests and deposits" }));
    fireEvent.click(screen.getByRole("option", { name: "Deposits only" }));
    expect(table().getAllByRole("row")).toHaveLength(2);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "atlas" } });
    expect(screen.getByText("No matching requests")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(table().getAllByRole("row")).toHaveLength(4);
  });

  it("deletes only after the confirmation", async () => {
    show();
    fireEvent.click(table().getByRole("button", { name: "Delete Old atlas" }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete request" }));
    await waitFor(() => expect(table().queryByText("Old atlas")).toBeNull());
    expect(remove).toHaveBeenCalledWith("c");
  });

  it("lets a reader of the queue read, not change", () => {
    show("read");
    expect(table().queryByRole("button", { name: /^(Approve|Delete) / })).toBeNull();
    const panel = openPanel("English Grammar");
    expect(panel.getByText("Ask Dara")).toBeTruthy();
    expect(panel.queryByRole("textbox")).toBeNull();
    expect(panel.getAllByRole("button")).toHaveLength(1); // Close
  });
});
