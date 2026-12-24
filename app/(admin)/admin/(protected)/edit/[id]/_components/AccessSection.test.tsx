import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "@/messages/en.json";
import AccessSection from "./AccessSection";

const show = (props: Partial<React.ComponentProps<typeof AccessSection>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <AccessSection
        fileAccess="public"
        onFileAccess={vi.fn()}
        audience="public"
        onAudience={vi.fn()}
        storedAudience="public"
        institutionalAccess={false}
        reason=""
        onReason={vi.fn()}
        disabled={false}
        {...props}
      />
    </NextIntlClientProvider>,
  );

const words = messages.adminEbooks.edit.access;

describe("<AccessSection>", () => {
  it("hides the audience while the switch is off and nothing is stored", () => {
    show();
    expect(screen.queryByRole("button", { name: new RegExp(words.audience) })).toBeNull();
  });

  it("lets a stored restriction be lifted, and offers no other, while the switch is off", () => {
    const onAudience = vi.fn();
    show({ audience: "ptec_staff", storedAudience: "ptec_staff", onAudience });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(words.audience) }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([words.audPublic, words.audStaff]);
    fireEvent.click(screen.getByRole("option", { name: words.audPublic }));
    expect(onAudience).toHaveBeenCalledWith("public");
  });

  it("asks for a message to readers only when the file is restricted", () => {
    const { unmount } = show();
    expect(screen.queryByLabelText(words.message)).toBeNull();
    unmount();
    show({ fileAccess: "read_online" });
    expect(screen.getByLabelText(words.message)).toBeInTheDocument();
  });
});
