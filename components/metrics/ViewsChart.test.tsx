import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import km from "@/messages/km.json";
import { addDays } from "@/lib/metrics/series";
import ReachChart from "./ReachChart";
import ViewsChart from "./ViewsChart";
import { hourText, weekdayText } from "./chart-text";

const TODAY = "2026-12-24";
const draw = (life: number, rows: number, locale: "en" | "km" = "en") => {
  const days = Array.from({ length: rows }, (_, index) => ({ date: addDays(TODAY, -index), views: 2, opens: 1, downloads: 0 }));
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : km}>
      <ViewsChart locale={locale} metrics={{ since: addDays(TODAY, 1 - life), today: TODAY, days, totals: { views: 0, opens: 0, downloads: 0 }, busiestHour: 23 }} />
    </NextIntlClientProvider>,
  );
};
const graph = () => screen.getByRole("slider");
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("ViewsChart", () => {
  it("offers no period longer than the record's life", () => {
    draw(60, 60);
    expect(screen.getByRole("group", { name: "Period" }).textContent).toBe("30 daysTotal");
    fireEvent.click(button("30 days"));
    expect(screen.getByText("Nov 25 to Dec 24, 2026")).toBeTruthy();
    expect(button(/^Views/).textContent).toBe("Views60");
  });

  it("reads points with the arrow keys and lets go on Escape", () => {
    draw(30, 30);
    fireEvent.keyDown(graph(), { key: "ArrowLeft" });
    expect(graph().getAttribute("aria-valuetext")).toBe("Dec 24, 2026. Views 2, Opened to read 1, Downloads 0. Not finished yet");
    fireEvent.keyDown(graph(), { key: "ArrowLeft" });
    expect(graph().getAttribute("aria-valuenow")).toBe("29");
    expect(document.querySelector(".cmc-card")).toBeTruthy();
    fireEvent.keyDown(graph(), { key: "Escape" });
    expect(document.querySelector(".cmc-card")).toBeNull();
  });

  it("keeps the day being read in view while zooming, and walks on past the edge", () => {
    draw(400, 400);
    fireEvent.keyDown(graph(), { key: "End" });
    for (let index = 0; index < 8; index++) fireEvent.keyDown(graph(), { key: "+" });
    expect(screen.getByText("Dec 18 to Dec 24, 2026")).toBeTruthy();
    for (let index = 0; index < 7; index++) fireEvent.keyDown(graph(), { key: "ArrowLeft" });
    expect(screen.getByText("Dec 17 to Dec 23, 2026")).toBeTruthy();
    fireEvent.click(button("Whole period"));
    expect(screen.queryByRole("button", { name: "Whole period" })).toBeNull();
  });

  it("never hides the last line", () => {
    draw(30, 30);
    for (const name of [/^Views/, /^Opened/, /^Downloads/]) fireEvent.click(button(name));
    expect(button(/^Downloads/).getAttribute("aria-pressed")).toBe("true");
    expect(button(/^Views/).getAttribute("aria-pressed")).toBe("false");
  });

  it("shows the same numbers as a table", () => {
    draw(30, 30);
    fireEvent.click(button("Show as table"));
    expect(screen.getAllByRole("row")).toHaveLength(31);
    expect(screen.queryByRole("slider")).toBeNull();
  });

  it("says a quiet sentence when nothing is recorded", () => {
    draw(30, 0, "km");
    expect(screen.getByText(km.contentMetrics.chart.empty)).toBeTruthy();
    expect(screen.queryByRole("slider")).toBeNull();
  });
});

it("sums up how far readers get", () => {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ReachChart locale="en" reading={{ readers: 10, finished: 2, reach: [{ percent: 50, share: 48 }, { percent: 100, share: 20 }] }} />
    </NextIntlClientProvider>,
  );
  expect(screen.getByText("Half of the readers get to 48%.")).toBeTruthy();
  expect(screen.getAllByRole("row")).toHaveLength(4);
});

it("names every weekday and the last hour of the day", () => {
  expect([0, 6].map((day) => weekdayText("en", day))).toEqual(["Sunday", "Saturday"]);
  expect([0, 6].map((day) => weekdayText("km", day))).toEqual(["អាទិត្យ", "សៅរ៍"]);
  expect([hourText("en", 23), hourText("en", 24)]).toEqual(["11 PM", "12 AM"]);
});
