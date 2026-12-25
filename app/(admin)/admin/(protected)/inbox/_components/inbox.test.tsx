import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import type { ContactDetail, ContactMessage } from "@/app/actions/contact-messages";

const actions = vi.hoisted(() => ({
  adminListContactMessages: vi.fn(),
  adminGetContactMessage: vi.fn(),
  adminReplyToContactMessage: vi.fn(),
  adminSaveContactReplyDraft: vi.fn(),
  adminAddContactNote: vi.fn(),
  adminRetryContactEmail: vi.fn(),
  adminUpdateContactMessageStatus: vi.fn(),
  adminUpdateContactMessagePriority: vi.fn(),
  adminDeleteContactMessage: vi.fn(),
}));
const viewer = vi.hoisted(() => ({ writes: true }));
vi.mock("@/app/actions/contact-messages", () => actions);
vi.mock("@/components/admin/access/AdminCapabilities", () => ({ useCan: () => viewer.writes }));

import { ToastProvider } from "@/components/admin/kit";
import InboxClient from "./InboxClient";
import { dayGroup, initials, replyFault, tabOf } from "./inbox-data";
import { withTemplate } from "./reply-templates";

const NOW = "2026-12-24T05:00:00Z"; // noon in Phnom Penh

const message = (id: string, over: Partial<ContactMessage> = {}): ContactMessage => ({
  id, name: `Reader ${id}`, email: `${id}@example.com`, phone: null, subject: `Subject ${id}`, message: `Body ${id}`,
  category: "general", status: "read", priority: "normal", source: "contact", ip_address: null, user_agent: null,
  confirmation_sent: true, admin_notification_status: "sent", user_confirmation_status: "sent",
  last_reply_status: null, last_email_error: null, last_email_attempt_at: null, last_reply_at: null,
  created_at: "2026-12-24T03:00:00Z", updated_at: "2026-12-24T03:00:00Z", ...over,
});
const detailOf = (m: ContactMessage): ContactDetail => ({ message: m, replies: [], notes: [], draft: null });
const counts = { all: 2, new: 0, read: 2, pending_reply: 0, replied: 0, email_failed: 0, closed: 0, spam: 0, needs_attention: 2 };
const listOf = (messages: ContactMessage[], total = messages.length, page = 1) => ({ messages, total, page, pageSize: 20, counts });

function show(messages: ContactMessage[], total?: number) {
  actions.adminListContactMessages.mockResolvedValue(listOf(messages, total));
  actions.adminGetContactMessage.mockImplementation(async (id: string) => detailOf(messages.find((m) => m.id === id) ?? message(id)));
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Asia/Phnom_Penh">
      <ToastProvider>
        <InboxClient initial={listOf(messages, total)} openedAt={NOW} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}
const openRow = async (id: string) => {
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`Subject ${id}`) }));
  await screen.findByRole("heading", { name: `Subject ${id}` });
};

beforeEach(() => {
  viewer.writes = true;
  Object.values(actions).forEach((fn) => fn.mockReset());
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
});

describe("inbox helpers", () => {
  it("groups by the library's day, not the UTC one", () => {
    const now = new Date(NOW).getTime();
    expect(dayGroup("2026-12-23T17:30:00Z", now)).toBe("today"); // 00:30 on the 24th
    expect(dayGroup("2026-12-23T16:30:00Z", now)).toBe("yesterday");
    expect(dayGroup("2026-12-22T16:30:00Z", now)).toBe("earlier");
  });
  it("makes initials from Latin and Khmer names", () => {
    expect(initials("Bopha Lim")).toBe("BL");
    expect(initials("លឹម បុប្ផា")).toBe("ល");
    expect(initials("  ")).toBe("?");
  });
  it("keeps the narrower statuses under Needs attention", () => {
    expect(tabOf("pending_reply")).toBe("needs_attention");
    expect(tabOf("spam")).toBe("spam");
  });
  it("finds what stops a reply from being sent", () => {
    const form = { subject: "Re", body: "Hi", cc: "", bcc: "" };
    expect(replyFault(form, "a@b.co")).toBeNull();
    expect(replyFault({ ...form, cc: "a@b.co; nope" }, "a@b.co")).toBe("badCc");
    expect(replyFault({ ...form, subject: " " }, "a@b.co")).toBe("noSubject");
    expect(replyFault(form, "nope")).toBe("badRecipient");
  });
  it("adds a template under what is already written", () => {
    expect(withTemplate("Mine", "general", "$& Dara")).toMatch(/^Mine\n\nHello \$& Dara,/);
  });
});

describe("InboxClient", () => {
  it("keeps the message open after a reply takes it off the list", async () => {
    show([message("a"), message("b")]);
    await openRow("a");
    const replied = message("a", { status: "replied", last_reply_status: "sent" });
    actions.adminReplyToContactMessage.mockResolvedValue({ success: true, message: replied, detail: detailOf(replied) });
    actions.adminListContactMessages.mockResolvedValue(listOf([message("b")]));

    fireEvent.click(screen.getByRole("button", { name: /Write a reply to Reader a/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Reply" }), { target: { value: "Thanks" } });
    fireEvent.click(screen.getByRole("button", { name: "Send and close" }));

    await waitFor(() => expect(screen.queryByRole("button", { name: /Subject a/ })).toBeNull());
    expect(actions.adminReplyToContactMessage).toHaveBeenCalledWith("a", {
      subject: "Re: Subject a", replyBody: "Thanks", cc: undefined, bcc: undefined, sendAndClose: true,
    });
    expect(screen.getByRole("heading", { name: "Subject a" })).toBeTruthy();

    // The one that moved up into its place is next.
    fireEvent.click(screen.getByRole("button", { name: "Next message" }));
    expect(await screen.findByRole("heading", { name: "Subject b" })).toBeTruthy();
  });

  it("keeps unsent text while another message is read", async () => {
    show([message("a"), message("b")]);
    await openRow("a");
    fireEvent.click(screen.getByRole("button", { name: /Write a reply/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Reply" }), { target: { value: "Half a reply" } });
    await openRow("b");
    expect(screen.getByRole("button", { name: /Write a reply to Reader b/ })).toBeTruthy();
    await openRow("a");
    fireEvent.click(screen.getByRole("button", { name: "Continue draft" }));
    expect(screen.getByRole("textbox", { name: "Reply" })).toHaveProperty("value", "Half a reply");
  });

  it("goes on to the next page after the last message of this one", async () => {
    show([message("a")], 21);
    await openRow("a");
    actions.adminListContactMessages.mockResolvedValue(listOf([message("z")], 21, 2));
    fireEvent.click(screen.getByRole("button", { name: "Next message" }));
    expect(await screen.findByRole("heading", { name: "Subject z" })).toBeTruthy();
    expect(actions.adminListContactMessages).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
    expect(screen.getByText("21 of 21")).toBeTruthy();
  });

  it("asks before deleting", async () => {
    show([message("a")]);
    await openRow("a");
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete message" }));
    expect(actions.adminDeleteContactMessage).not.toHaveBeenCalled();
    actions.adminDeleteContactMessage.mockResolvedValue({ success: true });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete message" }));
    await waitFor(() => expect(actions.adminDeleteContactMessage).toHaveBeenCalledWith("a"));
    expect(await screen.findByText("No message selected")).toBeTruthy();
  });

  it("shows a read-only viewer the message and nothing that changes it", async () => {
    viewer.writes = false;
    show([message("a", { user_confirmation_status: "failed" })]);
    await openRow("a");
    expect(screen.getByText("The confirmation email was not delivered.")).toBeTruthy();
    for (const name of [/Write a reply/, "Add note", "Try again", "Close conversation", "Mark as unread", /^Status:/]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("button", { name: "Copy email" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mark as spam" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete message" })).toBeNull();
  });
});
