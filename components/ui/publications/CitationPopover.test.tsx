import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "@/messages/en.json";
import type { PublicationReference } from "@/lib/publications";
import { getReferenceTargetId } from "@/lib/publications/citations";
import CitationPopover from "./CitationPopover";

const references = [
  { id: "r1", text: "Hattie, J. (2009). Visible Learning." },
  { id: "r2", text: "Ingersoll, R. (2011). The impact of induction.", doi: "10.3102/0034654311403323" },
] as PublicationReference[];

function setup() {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <CitationPopover references={references}>
        <p>
          Text
          {references.map((r, i) => (
            <a key={r.id} href={`#${getReferenceTargetId(r.id)}`} data-reference={r.id}>{`[${i + 1}]`}</a>
          ))}
        </p>
      </CitationPopover>
      <button type="button">outside</button>
    </NextIntlClientProvider>,
  );
}
afterEach(() => cleanup());

describe("CitationPopover", () => {
  it("opens the full reference with its DOI, a Scholar search and the way to the list", () => {
    setup();
    fireEvent.click(screen.getByRole("link", { name: "[2]" }));
    const box = screen.getByRole("dialog", { name: "Reference 2" });
    expect(box).toHaveFocus();
    expect(box).toHaveTextContent("The impact of induction");
    expect(within(box).getByRole("link", { name: /Open DOI/ })).toHaveAttribute("href", "https://doi.org/10.3102/0034654311403323");
    expect(within(box).getByRole("link", { name: /Google Scholar/ }).getAttribute("href")).toContain("scholar.google.com");
    expect(within(box).getByRole("link", { name: "Show in the list" })).toHaveAttribute("href", `#${getReferenceTargetId("r2")}`);
  });

  it("offers no DOI link for a reference without one", () => {
    setup();
    fireEvent.click(screen.getByRole("link", { name: "[1]" }));
    expect(screen.queryByRole("link", { name: /Open DOI/ })).toBeNull();
  });

  it("closes on Escape and on Close, and gives focus back to the number", () => {
    setup();
    const number = screen.getByRole("link", { name: "[1]" });
    fireEvent.click(number);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(number).toHaveFocus();
    fireEvent.click(number);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(number).toHaveFocus();
  });

  it("closes on a press outside without stealing focus, and leaves a modified click to the browser", () => {
    setup();
    const number = screen.getByRole("link", { name: "[1]" });
    fireEvent.click(number);
    fireEvent.pointerDown(screen.getByRole("button", { name: "outside" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(number).not.toHaveFocus();
    expect(fireEvent.click(number, { metaKey: true })).toBe(true); // not prevented
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
