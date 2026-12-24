import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { cleanup as cleanupRender, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import enMessages from "@/messages/en.json";
import kmMessages from "@/messages/km.json";
import AbstractBlock from "./AbstractBlock";

// Keyword links go through next-intl navigation; render a plain anchor in tests.
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) =>
    createElement("a", { href, ...rest }, children),
}));

const englishAbstract =
  "This thesis studies teacher education in Cambodia.\n\nA second paragraph keeps the reading sample realistic.";
const khmerAbstract =
  "សារណានេះសិក្សាអំពីការបណ្ដុះបណ្ដាលគរុកោសល្យនៅកម្ពុជា។\n\nកថាខណ្ឌទីពីរធ្វើឱ្យគំរូអានមានលក្ខណៈជាក់ស្តែង។";

afterEach(() => {
  cleanupRender();
  vi.clearAllMocks();
});

function renderAbstract(locale: "en" | "km" = "en", props: Partial<Parameters<typeof AbstractBlock>[0]> = {}) {
  const messages = locale === "km" ? kmMessages : enMessages;
  return render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <AbstractBlock abstract={englishAbstract} keywords={["Pedagogy", "Assessment"]} locale={locale} {...props} />
    </NextIntlClientProvider>,
  );
}

const body = () => document.getElementById("abstract-body")!;

describe("AbstractBlock", () => {
  it("is a heading and the text: paragraphs on blank lines, no reading toolbar", () => {
    renderAbstract();
    expect(screen.getByRole("heading", { level: 2, name: "Abstract" })).toBeInTheDocument();
    expect(body().querySelectorAll("p")).toHaveLength(2);
    // The word count, read time and A−/A+ controls are gone from the page.
    expect(screen.queryByRole("button", { name: "Increase text size" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Open abstract reader" })).toBeNull();
    expect(screen.queryByText(/min read/)).toBeNull();
  });

  it("shows the empty state and detects Khmer-dominant abstracts", () => {
    const { rerender } = renderAbstract("en", { abstract: "" });
    expect(screen.getByText("No abstract provided.")).toBeInTheDocument();

    rerender(
      <NextIntlClientProvider locale="km" messages={kmMessages}>
        <AbstractBlock abstract={khmerAbstract} keywords={[]} locale="km" />
      </NextIntlClientProvider>,
    );
    expect(body()).toHaveAttribute("lang", "km");
    expect(body()).toHaveClass("leading-[1.85]");
  });

  it("clamps only on a phone, and the clamp is undone by its own button", () => {
    renderAbstract();
    expect(body().className).toContain("max-lg:line-clamp-6");
    // jsdom has no layout, so the overflow measurement finds nothing to hide
    // and no button is drawn — a short abstract gets none either.
    expect(screen.queryByRole("button", { name: "Read full abstract" })).toBeNull();
  });
});

describe("AbstractBlock — keywords", () => {
  it("each keyword searches the theses listing", () => {
    renderAbstract();
    expect(screen.getByRole("link", { name: "Pedagogy" })).toHaveAttribute("href", "/theses?keyword=Pedagogy");
    expect(screen.queryByRole("button", { name: /more/ })).toBeNull();
  });

  it("shows eight, then +N more reveals the rest — every keyword is in the markup once expanded", () => {
    const keywords = Array.from({ length: 11 }, (_, i) => `Keyword ${i + 1}`);
    renderAbstract("en", { keywords });
    expect(screen.getAllByRole("link")).toHaveLength(8);
    const more = screen.getByRole("button", { name: "+3 more" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(screen.getAllByRole("link")).toHaveLength(11);
    expect(screen.getByRole("button", { name: "Show fewer" })).toHaveAttribute("aria-expanded", "true");
  });
});

describe("AbstractBlock — the Khmer abstract (0160)", () => {
  it("offers both languages, each named in its own, and switches the text", () => {
    renderAbstract("en", { abstractKm: khmerAbstract });
    const group = screen.getByRole("group", { name: "Abstract language" });
    const english = within(group).getByRole("button", { name: "English" });
    const khmer = within(group).getByRole("button", { name: "ខ្មែរ" });
    expect(english).toHaveAttribute("aria-pressed", "true");
    expect(body()).toHaveAttribute("lang", "en");

    fireEvent.click(khmer);
    expect(khmer).toHaveAttribute("aria-pressed", "true");
    expect(body()).toHaveAttribute("lang", "km");
    expect(body().textContent).toContain("សារណានេះសិក្សា");
  });

  it("starts on the Khmer abstract for a reader on /km", () => {
    renderAbstract("km", { abstractKm: khmerAbstract });
    expect(body()).toHaveAttribute("lang", "km");
  });

  it("offers no switch when there is no second language to switch to", () => {
    renderAbstract("en");
    expect(screen.queryByRole("group", { name: "Abstract language" })).toBeNull();
    cleanupRender();
    // A Khmer abstract stored in both fields is one abstract, not two.
    renderAbstract("en", { abstract: khmerAbstract, abstractKm: khmerAbstract });
    expect(screen.queryByRole("group", { name: "Abstract language" })).toBeNull();
  });
});
