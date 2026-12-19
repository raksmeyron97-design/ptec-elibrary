import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import enMessages from "@/messages/en.json";

vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/",
  // next-intl's Link, minus the router: `prefetch` is not an <a> attribute.
  Link: ({ children, ...props }: { children: ReactNode; prefetch?: boolean }) => {
    const anchorProps: Record<string, unknown> = { ...props };
    delete anchorProps.prefetch;
    return <a {...anchorProps}>{children}</a>;
  },
}));

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

import DigitalLibraryDropdown from "./DigitalLibraryDropdown";
import AboutDropdown from "./AboutDropdown";
import { NavMenuProvider } from "./nav-menu";
import { CLOSE_DELAY, OPEN_DELAY } from "./nav-menu-core";

function renderMenus(resourceCount: { value: number; display: string } | null = null) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <NavMenuProvider>
        <DigitalLibraryDropdown resourceCount={resourceCount} />
        <AboutDropdown />
      </NavMenuProvider>
    </NextIntlClientProvider>,
  );
}

const libraryTrigger = () => screen.getByRole("button", { name: /Digital Library/ });
const aboutTrigger = () => screen.getByRole("button", { name: /^About$/ });
const panelOf = (trigger: HTMLElement) =>
  document.getElementById(trigger.getAttribute("aria-controls")!)!;

describe("the Digital Library menu's live count", () => {
  it("shows the figure it was given, with its label", () => {
    renderMenus({ value: 1967, display: "1,967" });
    const panel = panelOf(libraryTrigger());
    expect(panel.textContent).toContain("1,967");
    expect(panel.textContent).toContain("digital resources");
  });

  it("is singular for one", () => {
    renderMenus({ value: 1, display: "1" });
    expect(panelOf(libraryTrigger()).textContent).toContain("digital resource");
    expect(panelOf(libraryTrigger()).textContent).not.toContain("digital resources");
  });

  it("is omitted, never a zero, when the database did not answer", () => {
    renderMenus(null);
    const panel = panelOf(libraryTrigger());
    expect(panel.textContent).not.toMatch(/digital resources?/);
    expect(panel.textContent).not.toMatch(/\b0\b/);
  });
});

describe("opening and closing", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("a click toggles; Escape closes and gives focus back to the trigger", () => {
    renderMenus();
    const trigger = libraryTrigger();
    const panel = panelOf(trigger);
    expect(panel.dataset.state).toBe("closed");
    expect(panel.hasAttribute("inert")).toBe(true);

    fireEvent.click(trigger, { detail: 1 });
    expect(panel.dataset.state).toBe("open");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(panel.hasAttribute("inert")).toBe(false);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(panel.dataset.state).toBe("closed");
    expect(document.activeElement).toBe(trigger);
  });

  it("a mouse opens it after the hover delay, and leaving closes it after the close delay", () => {
    renderMenus();
    const trigger = libraryTrigger();
    const panel = panelOf(trigger);

    fireEvent.pointerEnter(trigger, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(OPEN_DELAY - 1));
    expect(panel.dataset.state).toBe("closed");
    act(() => vi.advanceTimersByTime(1));
    expect(panel.dataset.state).toBe("open");

    fireEvent.pointerLeave(trigger.parentElement!, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(CLOSE_DELAY - 1));
    expect(panel.dataset.state).toBe("open");
    act(() => vi.advanceTimersByTime(1));
    expect(panel.dataset.state).toBe("closed");
  });

  it("once one menu is open, the other opens with no delay", () => {
    renderMenus();
    fireEvent.click(libraryTrigger(), { detail: 1 });
    fireEvent.pointerEnter(aboutTrigger(), { pointerType: "mouse" });
    expect(panelOf(aboutTrigger()).dataset.state).toBe("open");
    expect(panelOf(libraryTrigger()).dataset.state).toBe("closed");
  });

  it("a touch never opens it by hovering", () => {
    renderMenus();
    const trigger = libraryTrigger();
    fireEvent.pointerEnter(trigger, { pointerType: "touch" });
    act(() => vi.advanceTimersByTime(OPEN_DELAY * 4));
    expect(panelOf(trigger).dataset.state).toBe("closed");
  });

  it("a click on a menu the mouse opened keeps it open", () => {
    renderMenus();
    const trigger = libraryTrigger();
    fireEvent.pointerEnter(trigger, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(OPEN_DELAY));
    fireEvent.click(trigger, { detail: 1 });
    expect(panelOf(trigger).dataset.state).toBe("open");
    fireEvent.click(trigger, { detail: 1 });
    expect(panelOf(trigger).dataset.state).toBe("closed");
  });
});

describe("the rows", () => {
  it("name each page by its title alone and describe it by its line", () => {
    renderMenus();
    const rules = screen.getByRole("link", { name: "Library Rules", hidden: true });
    expect(rules.getAttribute("href")).toBe("/about/rules");
    const described = document.getElementById(rules.getAttribute("aria-describedby")!);
    expect(described?.textContent).toMatch(/borrowing/i);
  });

  it("mark an external collection as opening in a new tab", () => {
    renderMenus();
    const sva = screen.getByRole("link", { name: /^SVA Library/, hidden: true });
    expect(sva.getAttribute("target")).toBe("_blank");
    expect(sva.getAttribute("rel")).toContain("noopener");
    expect(sva.textContent).toContain("(Opens in a new tab)");
  });
});
