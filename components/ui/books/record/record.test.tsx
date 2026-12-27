// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import CopyCallNumber from "./CopyCallNumber";
import Fold from "./Fold";
import ShelfRow, { type Spine } from "./ShelfRow";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

const spine = (slug: string, current = false): Spine => ({ slug, title: `Title ${slug}`, number: "154.2", letters: "MUR", meta: "1 copy", current });

describe("ShelfRow", () => {
  const labels = { thisBook: "This book", view: "View book", row: "Neighbours" };

  it("starts on this book, with no link to the page the reader is on", () => {
    render(<ShelfRow spines={[spine("a"), spine("b", true), spine("c")]} labels={labels} />);
    expect(screen.getByRole("button", { pressed: true }).getAttribute("aria-label")).toContain("Title b");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("names a selected neighbour and links to its record", () => {
    render(<ShelfRow spines={[spine("a"), spine("b", true)]} labels={labels} />);
    fireEvent.click(screen.getByRole("button", { name: /Title a/ }));
    expect(screen.getByRole("link").getAttribute("href")).toBe("/catalogs/a");
  });
});

describe("Fold", () => {
  it("keeps the whole list in the document and opens on request", () => {
    render(
      <Fold active moreLabel="Show all" lessLabel="Show fewer">
        <p className="cr-extra">Last chapter</p>
      </Fold>,
    );
    expect(screen.getByText("Last chapter")).toBeTruthy();
    const button = screen.getByRole("button", { name: "Show all", expanded: false });
    fireEvent.click(button);
    expect(screen.getByRole("button", { name: "Show fewer", expanded: true })).toBeTruthy();
  });

  it("draws no button for a short list", () => {
    render(<Fold active={false} moreLabel="Show all" lessLabel="Show fewer">x</Fold>);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("CopyCallNumber", () => {
  const writeText = vi.fn();
  beforeEach(() => Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true }));
  afterEach(() => writeText.mockReset());

  it("copies the number and says so", async () => {
    writeText.mockResolvedValue(undefined);
    render(<CopyCallNumber value="154.2 MUR" label="Copy call number" copiedLabel="Copied" />);
    fireEvent.click(screen.getByRole("button"));
    expect(await screen.findByText("Copied")).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith("154.2 MUR");
  });

  it("never says Copied when the browser refused", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    render(<CopyCallNumber value="154.2 MUR" label="Copy call number" copiedLabel="Copied" />);
    fireEvent.click(screen.getByRole("button"));
    await Promise.resolve();
    expect(screen.queryByText("Copied")).toBeNull();
  });
});
