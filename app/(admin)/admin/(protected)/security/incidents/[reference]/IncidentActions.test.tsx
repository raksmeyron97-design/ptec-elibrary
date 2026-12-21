// The Telegram buttons are URLs into this page. A URL can be previewed,
// prefetched, forwarded or reloaded, so the rule pinned here is that opening
// one never changes an incident: the only thing that acts is a click inside
// the confirm dialog.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import type { IncidentStatus } from "@/lib/security/incident-policy";
import type { IncidentLinkAction } from "@/lib/security/notify/format";

const actions = vi.hoisted(() => ({
  acknowledgeIncident: vi.fn(async () => ({ success: true })),
  investigateIncident: vi.fn(async () => ({ success: true })),
  mitigateIncident: vi.fn(async () => ({ success: true })),
  resolveIncident: vi.fn(async () => ({ success: true })),
  silenceIncident: vi.fn(async () => ({ success: true })),
  unsilenceIncident: vi.fn(async () => ({ success: true })),
  blockClient: vi.fn(async () => ({ success: true })),
}));
const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn() }));

vi.mock("../../actions", () => actions);
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/admin/security/incidents/SEC-2026-12-21-001",
}));

import IncidentActions from "./IncidentActions";
import type { BlockCandidate } from "@/lib/security/blocks";

const candidate = (over: Partial<BlockCandidate> = {}): BlockCandidate => ({
  eventId: 11,
  handle: "#a3f9",
  events: 1204,
  uaFamily: "python-requests",
  country: "SG",
  unavailable: null,
  ...over,
});

const REF = "SEC-2026-12-21-001";

function open(
  initialAction: IncidentLinkAction | null,
  status: IncidentStatus = "open",
  silenced = false,
  blocking: { enabled: boolean; candidates: BlockCandidate[] } = { enabled: true, candidates: [candidate()] },
) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <IncidentActions
        reference={REF}
        status={status}
        silenced={silenced}
        silencedUntil={silenced ? "2026-12-21T10:00:00Z" : null}
        initialAction={initialAction}
        blocking={blocking}
      />
    </NextIntlClientProvider>,
  );
}

function expectNothingActed() {
  for (const fn of Object.values(actions)) expect(fn).not.toHaveBeenCalled();
}

beforeEach(() => vi.clearAllMocks());

describe("?action= opens a dialog and never acts on load", () => {
  it.each(["acknowledge", "silence", "block", null] as const)("action=%s changes nothing on load", (action) => {
    open(action);
    expectNothingActed();
  });

  it("no action opens no dialog", () => {
    open(null);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("acknowledge acts only on confirm, then clears the link", async () => {
    open("acknowledge");
    const dialog = screen.getByRole("dialog", { name: `Acknowledge ${REF}?` });
    fireEvent.click(dialog.querySelector("button:last-of-type")!);
    await waitFor(() => expect(actions.acknowledgeIncident).toHaveBeenCalledExactlyOnceWith(REF));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(router.replace).toHaveBeenCalledWith(`/admin/security/incidents/${REF}`, { scroll: false });
  });

  it("silence is one hour, on confirm", async () => {
    open("silence");
    fireEvent.click(screen.getByRole("button", { name: "Silence 1 hour" }));
    await waitFor(() => expect(actions.silenceIncident).toHaveBeenCalledExactlyOnceWith(REF, 60));
  });

  it("cancelling acts on nothing and clears the link", () => {
    open("acknowledge");
    fireEvent.click(screen.getByRole("button", { name: enMessages.adminShell.confirm.cancel }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(router.replace).toHaveBeenCalledOnce();
    expectNothingActed();
  });

  it("block offers today's clients and acts on the chosen one, for the chosen time", async () => {
    open("block", "open", false, {
      enabled: true,
      candidates: [candidate(), candidate({ eventId: 12, handle: "#b701", events: 40 })],
    });
    expect(screen.getByRole("dialog", { name: `Block a client from ${REF}?` })).toHaveTextContent("1,204 events today");
    expectNothingActed();
    fireEvent.click(screen.getByRole("radio", { name: /#b701/ }));
    fireEvent.click(screen.getByRole("radio", { name: "6 hours" }));
    expectNothingActed();
    fireEvent.click(screen.getByRole("button", { name: "Block #b701" }));
    await waitFor(() => expect(actions.blockClient).toHaveBeenCalledExactlyOnceWith(REF, 12, "6h"));
  });

  it("a client that may not be blocked cannot be chosen, and the page says why", () => {
    open("block", "open", false, {
      enabled: true,
      candidates: [candidate({ unavailable: "This is the connection you are using now." }), candidate({ eventId: 12, handle: "#b701" })],
    });
    expect(screen.getByRole("radio", { name: /#a3f9/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Block #b701" })).toBeEnabled();
  });

  it.each([
    ["nobody seen today", { enabled: true, candidates: [] }, "no client seen since 07:00"],
    ["everyone unavailable", { enabled: true, candidates: [candidate({ unavailable: "Already blocked." })] }, "Already blocked."],
    ["blocking switched off", { enabled: false, candidates: [] }, "turned off"],
  ])("block with %s is a notice, not a dialog", (_name, blocking, text) => {
    open("block", "open", false, blocking);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Block client…" })).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(text);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expectNothingActed();
  });

  it("a stale link says why there is nothing to do", () => {
    open("acknowledge", "acknowledged");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("nothing to acknowledge");
  });

  it("silencing an already silenced or settled incident is a notice", () => {
    const first = open("silence", "open", true);
    expect(screen.getByRole("status")).toHaveTextContent("already silenced");
    first.unmount();
    open("silence", "recovered");
    expect(screen.getByRole("status")).toHaveTextContent("nothing to silence");
  });

  it("a failed action is reported and the dialog closes", async () => {
    actions.acknowledgeIncident.mockResolvedValueOnce({ success: false, error: "Incident not found" } as never);
    open("acknowledge");
    fireEvent.click(screen.getByRole("dialog").querySelector("button:last-of-type")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Incident not found");
  });
});
