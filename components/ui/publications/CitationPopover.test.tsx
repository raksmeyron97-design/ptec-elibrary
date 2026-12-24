import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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

describe("CitationPopover under a mouse", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const over = (el: Element, pointerType = "mouse") => fireEvent(el, pointer("pointerover", pointerType));
  const out = (el: Element) => fireEvent(el, pointer("pointerout", "mouse"));
  // jsdom has no PointerEvent.
  const pointer = (type: string, pointerType: string) =>
    Object.assign(new MouseEvent(type, { bubbles: true }), { pointerType }) as unknown as PointerEvent;
  const number = (n: number) => screen.getByRole("link", { name: `[${n}]` });

  it("opens once the mouse has rested on a number, and leaves focus alone", () => {
    setup();
    screen.getByRole("button", { name: "outside" }).focus();
    over(number(1));
    wait(100);
    expect(screen.queryByRole("dialog")).toBeNull();
    wait(30);
    expect(screen.getByRole("dialog", { name: "Reference 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "outside" })).toHaveFocus();
  });

  it("does not open for a mouse that only passes, nor for a finger", () => {
    setup();
    over(number(1));
    wait(60);
    out(number(1));
    wait(500);
    expect(screen.queryByRole("dialog")).toBeNull();
    over(number(1), "touch");
    wait(500);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays while the mouse crosses into the box, and closes 250 ms after it leaves both", () => {
    setup();
    over(number(1));
    wait(120);
    const box = screen.getByRole("dialog");
    out(number(1));
    wait(200);
    over(box);
    wait(1000);
    expect(box).toBeInTheDocument();
    out(box);
    wait(200);
    expect(box).toBeInTheDocument();
    wait(60);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("moves to another number", () => {
    setup();
    over(number(1));
    wait(120);
    out(number(1));
    over(number(2));
    wait(120);
    expect(screen.getByRole("dialog", { name: "Reference 2" })).toBeInTheDocument();
  });

  it("closes on Escape without moving focus to the number", () => {
    setup();
    over(number(1));
    wait(120);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(number(1)).not.toHaveFocus();
  });

  it("keeps a box opened by click, whatever the mouse does next", () => {
    setup();
    over(number(1));
    wait(120);
    fireEvent.click(number(1));
    expect(screen.getByRole("dialog", { name: "Reference 1" })).toHaveFocus();
    out(number(1));
    over(number(2));
    wait(1000);
    expect(screen.getByRole("dialog", { name: "Reference 1" })).toBeInTheDocument();
  });

  it("is not closed by the mouse once the keyboard is inside it", () => {
    setup();
    over(number(1));
    wait(120);
    act(() => screen.getByRole("link", { name: "Show in the list" }).focus());
    out(number(1));
    wait(1000);
    expect(screen.getByRole("dialog", { name: "Reference 1" })).toBeInTheDocument();
  });
});
