import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
import type { ContentMetrics, SharedMetrics } from "@/lib/metrics/types";
import MetricsSections from "./MetricsSections";

vi.mock("./ViewsChart", () => ({ default: () => null }));
vi.mock("./ReachChart", () => ({ default: () => null }));
vi.mock("./CountryMap", () => ({ default: () => null }));

const base: ContentMetrics = {
  since: "2026-03-01",
  today: "2026-03-31",
  days: [],
  totals: { views: 200, opens: 80, downloads: 10 },
  entry: { parts: [{ key: "search", count: 199 }, { key: "direct", count: 1 }], recorded: 200 },
  device: { parts: [{ key: "phone", count: 6 }], recorded: 6 },
  locale: { parts: [{ key: "km", count: 3 }], recorded: 3 },
  countries: { parts: [], recorded: 0, since: null },
  reading: null,
  busiestHour: null,
  related: [{ kind: "book" as const, id: "b2", slug: "second-book", title: "Second book", author: null, coverUrl: null, readers: 4 }],
};
const show = (more: Partial<SharedMetrics> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <MetricsSections metrics={{ ...base, ...more }} relatedHref={(book) => `/somewhere/${book.id}`} />
    </NextIntlClientProvider>,
  );

describe("MetricsSections", () => {
  it("scales the last two steps from signed-in readers, and says they are estimates", () => {
    const reach = Array.from({ length: 11 }, (_, i) => ({ percent: i * 10, share: i <= 5 ? 50 : 25 }));
    show({ reading: { readers: 8, reach } });
    expect(screen.getByText("about 40")).toBeInTheDocument();
    expect(screen.getByText("about 20")).toBeInTheDocument();
    expect(screen.getByText(/estimated from 8 signed-in readers/)).toBeInTheDocument();
  });

  it("gives no number of readers when it was not sent one", () => {
    show({ reading: { reach: [{ percent: 50, share: 50 }, { percent: 100, share: 30 }] } });
    expect(screen.getByText("about 24")).toBeInTheDocument();
    expect(screen.getByText(/estimated from signed-in readers/)).toBeInTheDocument();
  });

  it("leaves those steps out when there are too few readers", () => {
    show();
    expect(screen.queryByText("Reached half of the book")).toBeNull();
    expect(screen.getByText(/Not enough signed-in readers yet/)).toBeInTheDocument();
  });

  it("says what was not recorded, and never rounds a part to 0%", () => {
    show();
    const part = (title: string) => within(screen.getByRole("heading", { name: title }).parentElement!);
    expect(part("What they read on").getByText("194 views have no device recorded.")).toBeInTheDocument();
    expect(part("Language of the site").getByText("Khmer")).toBeInTheDocument();
    expect(part("How they found it").getByText("<1%")).toBeInTheDocument();
  });

  it("hides small groups on a public page", () => {
    show({ locale: { parts: [], recorded: 0, other: 3 }, countries: { parts: [], recorded: 0, since: null, other: 3 } });
    expect(screen.getByText(/Not enough recorded yet/)).toBeInTheDocument();
    expect(screen.getByText(/No country has 5 views yet/)).toBeInTheDocument();
  });

  it("links a related book through the address the page gives", () => {
    show();
    expect(screen.getByRole("link", { name: /Second book/ })).toHaveAttribute("href", "/somewhere/b2");
  });
});
