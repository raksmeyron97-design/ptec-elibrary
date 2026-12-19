import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import PopularTabs from "./PopularTabs";

// The tab contract the homepage shelf carried over from BookShowcaseTabs
// (WAI-ARIA APG Tabs pattern): one tab in the tab order, Arrow/Home/End
// keys, every tab paired with its own panel, exactly one panel showing.

const TABS = [
  { id: "popular", label: "Popular", panel: <p>Popular shelf</p> },
  { id: "week", label: "New this week", panel: <p>This week shelf</p> },
  { id: "recent", label: "Recently added", panel: <p>Recent shelf</p> },
  { id: "downloads", label: "Most downloaded", panel: <p>Downloads shelf</p> },
];

const tabs = () => screen.getAllByRole("tab");
const selected = () => tabs().filter((t) => t.getAttribute("aria-selected") === "true");
const visiblePanels = () => screen.getAllByRole("tabpanel");

describe("PopularTabs", () => {
  it("labels the tablist and selects the first tab before any interaction", () => {
    render(<PopularTabs label="Book shelves" tabs={TABS} />);
    expect(screen.getByRole("tablist")).toHaveAccessibleName("Book shelves");
    expect(selected()).toHaveLength(1);
    expect(selected()[0]).toHaveTextContent("Popular");
    // Only the selected panel is exposed; the others are `hidden`.
    expect(visiblePanels()).toHaveLength(1);
    expect(visiblePanels()[0]).toHaveTextContent("Popular shelf");
  });

  it("pairs every tab with its own panel and keeps one tab in the tab order", () => {
    const { container } = render(<PopularTabs label="Book shelves" tabs={TABS} />);
    const panels = container.querySelectorAll('[role="tabpanel"]');
    expect(panels).toHaveLength(TABS.length);
    tabs().forEach((tab, i) => {
      const panel = panels[i];
      expect(tab.getAttribute("aria-controls")).toBe(panel.id);
      expect(panel.getAttribute("aria-labelledby")).toBe(tab.id);
    });
    expect(tabs().filter((t) => t.tabIndex === 0)).toHaveLength(1);
  });

  it("moves selection and focus with Arrow, Home and End keys, wrapping at the ends", () => {
    render(<PopularTabs label="Book shelves" tabs={TABS} />);
    fireEvent.keyDown(tabs()[0], { key: "ArrowRight" });
    expect(selected()[0]).toHaveTextContent("New this week");
    expect(document.activeElement).toBe(tabs()[1]);

    fireEvent.keyDown(tabs()[1], { key: "End" });
    expect(selected()[0]).toHaveTextContent("Most downloaded");

    fireEvent.keyDown(tabs()[3], { key: "ArrowRight" });
    expect(selected()[0]).toHaveTextContent("Popular");

    fireEvent.keyDown(tabs()[0], { key: "ArrowLeft" });
    expect(selected()[0]).toHaveTextContent("Most downloaded");

    fireEvent.keyDown(tabs()[3], { key: "Home" });
    expect(selected()[0]).toHaveTextContent("Popular");
    expect(tabs().filter((t) => t.tabIndex === 0)).toEqual([tabs()[0]]);
  });

  it("shows the clicked tab's panel and only that one", () => {
    render(<PopularTabs label="Book shelves" tabs={TABS} />);
    fireEvent.click(screen.getByRole("tab", { name: "Recently added" }));
    expect(selected()).toHaveLength(1);
    expect(visiblePanels()).toHaveLength(1);
    expect(visiblePanels()[0]).toHaveTextContent("Recent shelf");
  });
});
