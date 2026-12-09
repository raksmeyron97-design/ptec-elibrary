import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import enMessages from "@/messages/en.json";
import kmMessages from "@/messages/km.json";
import ContentsList from "./ContentsList";
import type { ContentsEntry } from "@/lib/theses/contents";
import { contentsKind, localizeDigits, splitContentsLabel } from "./display";

const ENTRIES = [
  { level: 1 as const, label: "ABSTRACT", page: "iii" },
  { level: 1 as const, number: "1", label: "INTRODUCTION", page: "1" },
  { level: 2 as const, number: "1.1", label: "Background", page: "1" },
  { level: 1 as const, number: "២", label: "ការសិក្សាឯកសារ", page: "៩" },
  { level: 1 as const, label: "APPENDICES" },
];

// A collected volume, as production stores one: "Title — FAMILY Given, …".
const VOLUME = [
  { level: 1 as const, number: "១", label: "Using the Flipped Classroom Model in Grade 8 — PING Sopheaktra, SRIENG Kimsron", page: "៣" },
  { level: 1 as const, number: "២", label: "The Effect of Problem-Based Learning — SENG Outdom, OL Say", page: "១៩" },
];

function renderContents(entries: ContentsEntry[] = ENTRIES, locale: "en" | "km" = "en") {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "km" ? kmMessages : enMessages}>
      <ContentsList entries={entries} />
    </NextIntlClientProvider>,
  );
}

/** Each row's visible text, with the phone-only copy of the page number removed. */
function rowText(li: HTMLElement): string {
  const clone = li.cloneNode(true) as HTMLElement;
  clone.querySelectorAll(".lg\\:hidden").forEach((el) => el.remove());
  return clone.textContent ?? "";
}

describe("ContentsList", () => {
  it("lists every entry in order, with its printed page", () => {
    renderContents();
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(5);
    expect(rowText(rows[0])).toBe("ABSTRACTp. iii");
    expect(rowText(rows[2])).toBe("1.1Backgroundp. 1");
  });

  it("indents sections under their chapter", () => {
    renderContents();
    const rows = screen.getAllByRole("listitem");
    expect(rows[2].className).toContain("pl-6");
    expect(rows[1].className).not.toContain("pl-6");
  });

  it("marks Khmer labels as Khmer and prints no page it does not have", () => {
    renderContents();
    expect(screen.getByText("ការសិក្សាឯកសារ")).toHaveAttribute("lang", "km");
    expect(screen.getByText("INTRODUCTION")).not.toHaveAttribute("lang");
    expect(rowText(screen.getAllByRole("listitem")[4])).toBe("APPENDICES");
  });

  it("sets numbers in the page's digits: Latin on /theses, Khmer on /km", () => {
    renderContents();
    // The English page used to print "p. ៩" for a Khmer contents page.
    expect(rowText(screen.getAllByRole("listitem")[3])).toBe("2ការសិក្សាឯកសារp. 9");
    renderContents(ENTRIES, "km");
    const km = screen.getAllByRole("listitem").slice(5);
    expect(rowText(km[1])).toContain("១");
    expect(rowText(km[1])).not.toMatch(/[0-9]/);
  });

  it("says the numbers are printed pages, and never links them", () => {
    renderContents(ENTRIES, "km");
    expect(screen.getByText(new RegExp(kmMessages.thesisDetail.contentsPrinted))).toBeTruthy();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("sets a report's authors under its title, and counts reports", () => {
    renderContents(VOLUME);
    expect(screen.getByText("Using the Flipped Classroom Model in Grade 8")).toBeTruthy();
    expect(screen.getByText(/^PING Sopheaktra, SRIENG Kimsron/)).toBeTruthy();
    expect(screen.getByText(/2 reports · page numbers as printed/)).toBeTruthy();
  });

  it("hides entries past the fourth on a phone until Show all", () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ level: 1 as const, number: String(i + 1), label: `Chapter ${i + 1}` }));
    renderContents(many);
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(6); // every entry is in the HTML
    expect(rows[3].className).not.toContain("max-lg:hidden");
    expect(rows[4].className).toContain("max-lg:hidden");
    fireEvent.click(screen.getByRole("button", { name: "Show all 6 entries" }));
    expect(screen.getAllByRole("listitem")[4].className).not.toContain("max-lg:hidden");
  });
});

describe("contents display helpers", () => {
  it("localizes digits both ways and leaves everything else as printed", () => {
    expect(localizeDigits("១២៣", "en")).toBe("123");
    expect(localizeDigits("123", "km")).toBe("១២៣");
    expect(localizeDigits("iv", "km")).toBe("iv");
    expect(localizeDigits("2.3", "km")).toBe("២.៣");
  });

  it("splits only a tail written as PTEC writes names", () => {
    expect(splitContentsLabel("A study — PING Sopheaktra")).toEqual({ title: "A study", authors: "PING Sopheaktra" });
    expect(splitContentsLabel("Chapter 1 — Introduction")).toEqual({ title: "Chapter 1 — Introduction", authors: null });
    expect(splitContentsLabel("INTRODUCTION — BACKGROUND")).toEqual({ title: "INTRODUCTION — BACKGROUND", authors: null });
    expect(contentsKind(VOLUME)).toBe("reports");
    expect(contentsKind(ENTRIES)).toBe("entries");
  });
});
