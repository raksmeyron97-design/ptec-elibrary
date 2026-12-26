import { act, render } from "@testing-library/react";
import { Profiler } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/i18n/navigation", () => ({ usePathname: () => "/books" }));

import NavbarStickyWrapper from "./NavbarStickyWrapper";

// The phone top bar's decisions, driven by scroll positions jsdom cannot
// produce by itself — above all the ones PAST the end of the page, which only
// iOS's rubber band reports and no Chromium e2e can reach.
const PAGE = 3000;
const VIEW = 800;
const END = PAGE - VIEW;

let y = 0;
let desktop = false;
const bar = () => document.documentElement.dataset.topbar;
const scrollTo = (next: number) =>
  act(async () => {
    y = next;
    window.dispatchEvent(new Event("scroll"));
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
  });

beforeEach(() => {
  y = 0;
  desktop = false;
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => y);
  vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(PAGE);
  vi.stubGlobal("innerHeight", VIEW);
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query,
    get matches() {
      return desktop;
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the phone top bar", () => {
  it("steps aside on the way down and returns on the way up", async () => {
    render(<NavbarStickyWrapper>bar</NavbarStickyWrapper>);
    await scrollTo(600);
    expect(bar()).toBe("hidden");
    await scrollTo(560);
    expect(bar()).toBe("shown");
  });

  it("stays away through the bounce at the end of the page", async () => {
    render(<NavbarStickyWrapper>bar</NavbarStickyWrapper>);
    await scrollTo(END);
    expect(bar()).toBe("hidden");
    // iOS overshoots, then springs back: a fall in scrollY that is no scroll up.
    for (const overshoot of [40, 90, 50, 12, 0]) {
      await scrollTo(END + overshoot);
      expect(bar(), `${overshoot}px past the end`).toBe("hidden");
    }
    await scrollTo(END - 40); // a real scroll up still brings it back
    expect(bar()).toBe("shown");
  });

  it("re-renders nothing while a phone scrolls; the desktop pill still forms", async () => {
    const commits = vi.fn();
    const tree = (
      <Profiler id="bar" onRender={commits}>
        <NavbarStickyWrapper>bar</NavbarStickyWrapper>
      </Profiler>
    );
    const phone = render(tree);
    commits.mockClear();
    for (const next of [40, 600, 400, 900, 0]) await scrollTo(next);
    expect(commits).not.toHaveBeenCalled();
    phone.unmount();

    desktop = true;
    const wide = render(tree);
    await scrollTo(600);
    expect(wide.container.querySelector(".is-pill")).not.toBeNull();
  });
});
