import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import enMessages from "@/messages/en.json";
import { ToastProvider } from "@/components/admin/kit";
import { evaluateQuality } from "@/lib/metadata-quality";
import type { ReviewItem } from "@/app/actions/review";
import ReviewQueueClient, { type QueueView } from "./ReviewQueueClient";
import type { Viewer } from "./record-info";

const transitionContent = vi.hoisted(() => vi.fn());
const verifyReviewItem = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/app/actions/review", () => ({
  transitionContent,
  verifyReviewItem,
  assignReviewer: vi.fn(),
  claimReviewItem: vi.fn(),
}));
vi.mock("@/app/actions/content-versions", () => ({ getContentVersions: vi.fn(), restoreContentVersion: vi.fn() }));

const ME = "me";
const row = { title: "x", authors: { name: "Dara Kim" }, language: "km", published_at: "2024-01-01" };

function item(id: string, over: Partial<ReviewItem> = {}): ReviewItem {
  return {
    id,
    type: "book",
    title: `Book ${id}`,
    author: "Dara Kim",
    coverUrl: null,
    status: "in_review",
    createdAt: "2026-12-19T03:00:00Z",
    submittedAt: null,
    verifiedAt: null,
    verifiedBy: null,
    reviewNote: null,
    createdBy: { id: "other", name: "Sokha" },
    assignedReviewer: { id: ME, name: "Me" },
    license: "unknown",
    facts: { language: "km", year: "2024", category: null, department: null, isbn: null, pages: null, advisor: null, doi: null, fileSizeKb: null },
    quality: evaluateQuality("book", row),
    citationPreview: "",
    editUrl: `/admin/edit/${id}`,
    previewUrl: null,
    fileHref: `/api/books/${id}/file`,
    ...over,
  };
}

const VIEWER: Viewer = {
  id: ME,
  role: "librarian",
  canRestore: false,
  can: { book: { write: true, assign: true }, research: { write: false, assign: false } },
};

function show(items: ReviewItem[], view: Partial<QueueView> = {}, viewer: Partial<Viewer> = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Phnom_Penh">
      <ToastProvider>
        <ReviewQueueClient
          items={items}
          view={{ tab: "mine", status: "all", page: 1, totalPages: 1, pageSize: 10, total: items.length, ...view }}
          statusCounts={[{ value: "all", count: items.length }]}
          reviewers={[{ id: ME, name: "Me" }]}
          viewer={{ ...VIEWER, ...viewer }}
        />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

const button = (name: string | RegExp) => screen.queryByRole("button", { name });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const heading = () => screen.getByRole("heading", { level: 2 });

beforeEach(() => {
  transitionContent.mockReset().mockResolvedValue({ success: true });
  verifyReviewItem.mockReset().mockResolvedValue({ success: true });
});

describe("the review queue", () => {
  it("opens the next record after an approval, and a second click does not approve that one", async () => {
    show([item("a"), item("b")]);
    expect(heading()).toHaveTextContent("Book a");
    press("Approve & publish");
    await waitFor(() => expect(heading()).toHaveTextContent("Book b"));
    // The focus follows in an effect of its own, after the text.
    await waitFor(() => expect(document.activeElement).toBe(heading()));
    expect(screen.getByText("1 record left in this view.")).toBeInTheDocument();
    press("Approve & publish");
    expect(transitionContent).toHaveBeenCalledTimes(1);
    expect(transitionContent).toHaveBeenCalledWith("book", "a", "published", undefined);
  });

  it("keeps the record when the server refuses to publish it", async () => {
    transitionContent.mockResolvedValue({ error: "Attach the book PDF" });
    show([item("a"), item("b")]);
    press("Approve & publish");
    expect(await screen.findByText("Attach the book PDF")).toBeInTheDocument();
    expect(heading()).toHaveTextContent("Book a");
  });

  it("does not let an editor verify their own record, and says why", () => {
    show([item("a", { createdBy: { id: ME, name: "Me" } })]);
    expect(button("Approve & publish")).toBeDisabled();
    expect(button("Verify only")).toHaveAccessibleDescription(/another reviewer must verify it/);
    expect(button("Request changes")).toBeEnabled();
  });

  it("sends a record back only with a reason or a note", async () => {
    show([item("a")], { tab: "pending" });
    press("Request changes");
    const dialog = within(screen.getByRole("dialog"));
    const send = dialog.getByRole("button", { name: "Send back with note" });
    expect(send).toBeDisabled();
    fireEvent.click(dialog.getByLabelText("Cover problem"));
    fireEvent.click(send);
    await waitFor(() =>
      expect(transitionContent).toHaveBeenCalledWith("book", "a", "changes_requested", { note: "", reasons: ["cover"] }),
    );
    // Still in "All submitted", now waiting for its editor.
    expect(await screen.findByRole("button", { name: "Resubmit for review" })).toBeInTheDocument();
  });

  it("gives the buttons per collection: a books-only reviewer gets none on a thesis", () => {
    show([item("a", { type: "research" })]);
    for (const name of ["Approve & publish", "Verify only", "Request changes"]) expect(button(name)).toBeNull();
    expect(screen.queryByRole("link", { name: "Edit" })).toBeNull();
    expect(button(/Assigned reviewer/)).toBeNull();
  });

  it("cannot verify a published record that lacks a required field", () => {
    const quality = evaluateQuality("book", { ...row, language: null });
    show([item("a", { status: "published", quality })], { tab: "unverifiedLive" });
    expect(button("Verify metadata")).toBeDisabled();
    expect(button("Verify metadata")).toHaveAccessibleDescription(/Language/);
  });

  it("searches the rows by title or author", () => {
    show([item("a"), item("b", { author: "Bopha Lim" })]);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "bopha" } });
    expect(heading()).toHaveTextContent("Book b");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });
    expect(screen.getByText("No records match")).toBeInTheDocument();
  });
});
