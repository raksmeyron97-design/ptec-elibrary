// Pins what the membership queue SHOWS, against the real message catalogues:
// the controls come from the planner's table and the registry, your own row
// has none, a decision sends only what the librarian chose, and a staleness
// refusal reloads rather than overwriting. Missing translation keys fail here
// too — next-intl reports them through onError.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import kmMessages from "@/messages/km.json";
import ToastProvider from "@/components/admin/kit/ToastProvider";
import { AdminCapabilitiesProvider } from "@/components/admin/access/AdminCapabilities";
import { DEFAULT_PERMISSIONS } from "@/lib/permissions";
import { tabCounts, type QueueMembership } from "@/lib/institutional/queue";
import type { AppRole } from "@/lib/types/roles";
import MembershipsClient from "./MembershipsClient";
import { decideMembership } from "../actions";

vi.mock("../actions", () => ({ decideMembership: vi.fn() }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));
const decide = vi.mocked(decideMembership);

const NOW = "2026-12-05T03:00:00.000Z";
const ME = "00000000-0000-4000-8000-00000000000a";
const days = (n: number) => new Date(Date.parse(NOW) + n * 86_400_000).toISOString();

const row = (over: Partial<QueueMembership>): QueueMembership => ({
  userId: "00000000-0000-4000-8000-00000000000b",
  name: "Sok Dara",
  institutionalEmail: "sok.dara@ptec.edu.kh",
  status: "pending",
  source: "manual",
  requestedType: "student",
  membershipType: null,
  validFrom: null,
  validUntil: null,
  identityVerifiedAt: days(-1),
  decidedBy: null,
  decidedByName: null,
  decidedAt: null,
  internalNote: null,
  version: 2,
  createdAt: days(-3),
  updatedAt: days(-3),
  ...over,
});

const ROWS = [
  row({}),
  row({ userId: ME, name: "Me Myself", institutionalEmail: "me@ptec.edu.kh", createdAt: days(-1) }),
  row({ userId: "00000000-0000-4000-8000-00000000000c", name: "Chan Vanna", status: "active", membershipType: "staff", validUntil: null }),
];

const missing: string[] = [];

function renderQueue(role: AppRole = "librarian", locale: "en" | "km" = "en", rows = ROWS) {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={locale === "en" ? enMessages : kmMessages}
      timeZone="Asia/Phnom_Penh"
      onError={(e) => missing.push(e.message)}
    >
      <AdminCapabilitiesProvider role={role} isSuperAdmin={false} perms={DEFAULT_PERMISSIONS[role]}>
        <ToastProvider>
          <MembershipsClient
            rows={rows}
            counts={tabCounts(rows, new Date(NOW))}
            initialTab="pending"
            initialQuery=""
            viewerId={ME}
            nowIso={NOW}
            canOpenProfile={false}
          />
        </ToastProvider>
      </AdminCapabilitiesProvider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  missing.length = 0;
  decide.mockReset();
  refresh.mockReset();
});

const item = (name: string) => screen.getByText(name).closest("tr") as HTMLElement;

describe("the membership queue", () => {
  it.each(["en", "km"] as const)("renders every string in %s", (locale) => {
    renderQueue("librarian", locale);
    expect(missing).toEqual([]);
  });

  it("offers Approve and Decline on a waiting request, and nothing on your own", () => {
    renderQueue();
    expect(within(item("Sok Dara")).getByRole("button", { name: "Approve" })).toBeTruthy();
    expect(within(item("Sok Dara")).getByRole("button", { name: "Decline" })).toBeTruthy();
    expect(within(item("Me Myself")).queryAllByRole("button")).toHaveLength(0);
    expect(within(item("Me Myself")).getByText(/another librarian must decide it/)).toBeTruthy();
  });

  it("staff (memberships: none) see no decision controls at all", () => {
    renderQueue("staff");
    expect(within(item("Sok Dara")).queryAllByRole("button")).toHaveLength(0);
  });

  it("approve sends the type and the full student year by default — and the version shown", async () => {
    decide.mockResolvedValue({ ok: true, status: "active", version: 3 });
    renderQueue();
    fireEvent.click(within(item("Sok Dara")).getByRole("button", { name: "Approve" }));
    const dialog = screen.getByRole("dialog");
    expect((within(dialog).getByLabelText(/Valid until/) as HTMLInputElement).value).toBe("2027-12-05");
    fireEvent.click(within(dialog).getAllByRole("button", { name: "Approve" }).at(-1)!);
    await waitFor(() => expect(decide).toHaveBeenCalledTimes(1));
    expect(decide).toHaveBeenCalledWith({
      userId: "00000000-0000-4000-8000-00000000000b",
      action: "approve",
      expectedVersion: 2,
      type: "student",
      validUntil: "2027-12-05",
    });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("switching to staff clears the date, so the default is open-ended", () => {
    renderQueue();
    fireEvent.click(within(item("Sok Dara")).getByRole("button", { name: "Approve" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /Membership type/ }));
    fireEvent.click(within(dialog).getByRole("option", { name: "College staff" }));
    expect((within(dialog).getByLabelText(/Valid until/) as HTMLInputElement).value).toBe("");
  });

  it("a refusal the librarian can fix stays in the dialog", async () => {
    decide.mockResolvedValue({ ok: false, error: "student_term_too_long" });
    renderQueue();
    fireEvent.click(within(item("Sok Dara")).getByRole("button", { name: "Approve" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getAllByRole("button", { name: "Approve" }).at(-1)!);
    expect(await within(dialog).findByText(/at most one year/)).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("a stale page closes the dialog and reloads rather than retrying", async () => {
    decide.mockResolvedValue({ ok: false, error: "stale", version: 5 });
    renderQueue();
    fireEvent.click(within(item("Sok Dara")).getByRole("button", { name: "Decline" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(decide).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("an untouched staff note is not sent, so the stored one is kept", async () => {
    decide.mockResolvedValue({ ok: true, status: "rejected", version: 3 });
    renderQueue("librarian", "en", [row({ internalNote: "Checked with registry" })]);
    fireEvent.click(within(item("Sok Dara")).getByRole("button", { name: "Decline" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(decide).toHaveBeenCalled());
    expect(decide.mock.calls[0][0]).not.toHaveProperty("note");
  });
});
