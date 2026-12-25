import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import enMessages from "@/messages/en.json";
import ConfirmDialog from "./ConfirmDialog";

function Page({ onConfirm }: { onConfirm?: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <button onClick={() => setOpen(true)}>Delete</button>
      <button onClick={() => setBusy((v) => !v)}>Toggle busy</button>
      <button id="next">Next row</button>
      <ConfirmDialog
        open={open}
        busy={busy}
        title="Delete it?"
        confirmLabel="Yes, delete"
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          onConfirm?.();
          setOpen(false);
        }}
      />
    </NextIntlClientProvider>
  );
}

async function openIt() {
  const opener = screen.getByRole("button", { name: "Delete" });
  opener.focus();
  fireEvent.click(opener);
  await waitFor(() => expect(screen.getByRole("button", { name: "Yes, delete" })).toHaveFocus());
  return opener;
}

describe("ConfirmDialog returns focus", () => {
  it.each([
    ["Escape", () => fireEvent.keyDown(document, { key: "Escape" })],
    ["Cancel", () => fireEvent.click(screen.getByRole("button", { name: enMessages.adminShell.confirm.cancel }))],
    ["confirm", () => fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }))],
  ])("to its opener after %s", async (_name, close) => {
    render(<Page />);
    const opener = await openIt();
    close();
    expect(opener).toHaveFocus();
  });

  it("does not leave the dialog when it turns busy", async () => {
    render(<Page />);
    const opener = await openIt();
    fireEvent.click(screen.getByRole("button", { name: "Toggle busy" }));
    expect(opener).not.toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Toggle busy" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(opener).toHaveFocus();
  });

  it("leaves focus where the caller put it", async () => {
    const moved = vi.fn(() => document.getElementById("next")!.focus());
    render(<Page onConfirm={moved} />);
    await openIt();
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(screen.getByRole("button", { name: "Next row" })).toHaveFocus();
  });
});
