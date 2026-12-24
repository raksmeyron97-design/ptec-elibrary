import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
import CountryMap from "./CountryMap";

const part = (key: string, name: string, count: number) => ({ key, name, count });
const SEVEN = [
  part("KH", "Cambodia", 300), part("US", "United States", 40), part("FR", "France", 20), part("VN", "Vietnam", 15),
  part("TH", "Thailand", 14), part("SG", "Singapore", 10), part("MT", "Malta", 1),
];

let comeNear: () => void = () => {};

function show(parts: typeof SEVEN, total: number, since: string | null = "2026-10-25") {
  const recorded = parts.reduce((sum, p) => sum + p.count, 0);
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <CountryMap countries={{ parts, recorded, since }} total={total} locale="en" />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", class {
    constructor(seen: (entries: { isIntersecting: boolean }[]) => void) {
      comeNear = () => seen([{ isIntersecting: true }]);
    }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  // jsdom does not lay out text.
  (SVGElement.prototype as unknown as { getComputedTextLength: () => number }).getComputedTextLength = () => 40;
});
afterEach(() => vi.unstubAllGlobals());

describe("CountryMap", () => {
  it("says how many views have no country, and since when", () => {
    show(SEVEN, 412);
    expect(screen.getByText(/12 views have no country\. Countries have been recorded since Oct 25, 2026\./)).toBeTruthy();
    expect(screen.getByText("11 views from 2 other countries")).toBeTruthy();
    expect(screen.getAllByTitle("Show on the map")).toHaveLength(5);
  });

  it("shows a sentence and names no country below five recorded views", () => {
    const { container } = show([part("KH", "Cambodia", 3), part("FR", "France", 1)], 30, null);
    expect(screen.getByText(/after 5 views with a country\. So far there are 4\./)).toBeTruthy();
    expect(screen.getByText("26 views have no country.")).toBeTruthy();
    expect(container.textContent).not.toMatch(/Cambodia|France/);
  });

  it("draws the map once it is near, and names what is chosen on it", async () => {
    const { container } = show(SEVEN, 400);
    expect(container.querySelector("path[data-c]")).toBeNull();
    await act(async () => comeNear());
    await vi.waitFor(() => expect(container.querySelector("path[data-c]")).not.toBeNull());
    const live = container.querySelector(".cmm-live")!;
    fireEvent.click(container.querySelector('[data-c="SG"]')!);
    expect(live.textContent).toBe("Singapore 10 views, 3%");
    fireEvent.click(container.querySelector('[data-c="BR"]')!);
    expect(live.textContent).toBe("Brazil No views yet");
  });
});
