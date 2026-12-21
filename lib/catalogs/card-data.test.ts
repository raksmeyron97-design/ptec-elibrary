import { describe, expect, it } from "vitest";
import { khmerLang, tileSpan, toPhysicalCardData } from "./card-data";

const base = {
  id: "11111111-1111-1111-1111-111111111111",
  slug: "network-power",
  title: "Network power: Japan and Asia",
  author: "",
  year: 1997,
  cover_url: null,
  category: "300 វិទ្យាសាស្ត្រសង្គម",
  department: "PTEC",
  ddc: "303.48 KAT",
  shelf_location: null,
  copies_total: 3,
  copies_available: 3,
};

describe("toPhysicalCardData", () => {
  it("draws the Dewey tag, the collection and the call number as stored", () => {
    const card = toPhysicalCardData(base);
    expect(card.subject).toBe("300 · វិទ្យាសាស្ត្រសង្គម");
    expect(card.collection).toBe("PTEC");
    expect(card.callNumber).toBe("303.48 KAT");
    expect(card.callNumberKind).toBe("callNo");
    expect(card.seed).toBe(base.id);
  });

  it("reads availability from the copy rows when they were embedded", () => {
    const onLoan = toPhysicalCardData({
      ...base,
      catalog_copies: [{ status: "on_loan" }, { status: "on_loan" }] as never,
    });
    expect(onLoan.availability).toBe("ask");
    expect(onLoan.copies).toEqual({ available: 0, total: 2 });

    const shelf = toPhysicalCardData({
      ...base,
      catalog_copies: [{ status: "available" }, { status: "on_loan" }] as never,
    });
    expect(shelf.availability).toBe("available");
    expect(shelf.copies).toEqual({ available: 1, total: 2 });
  });

  it("falls back to the row's counters, and a record with no copies is ask-at-desk", () => {
    expect(toPhysicalCardData({ ...base, copies_total: 0, copies_available: 0 }).availability).toBe("ask");
    expect(toPhysicalCardData(base).copies).toEqual({ available: 3, total: 3 });
  });

  it("lets a shelf mark stand in for a missing call number, labelled as a shelf", () => {
    const card = toPhysicalCardData({ ...base, ddc: "  ", shelf_location: "Shelf B2" });
    expect(card.callNumber).toBe("Shelf B2");
    expect(card.callNumberKind).toBe("shelf");
    expect(toPhysicalCardData({ ...base, ddc: null }).callNumber).toBeNull();
  });

  it("never invents a subject or a collection", () => {
    const card = toPhysicalCardData({ ...base, category: "", department: " " });
    expect(card.subject).toBeNull();
    expect(card.collection).toBeNull();
  });
});

describe("khmerLang", () => {
  it("marks Khmer strings only", () => {
    expect(khmerLang("វិទ្យាសាស្ត្រ")).toBe("km");
    expect(khmerLang("Science")).toBeUndefined();
    expect(khmerLang(null)).toBeUndefined();
  });
});

describe("tileSpan", () => {
  it("fills what a non-full last row leaves empty, and nothing when it is full", () => {
    expect(tileSpan(18, 5)).toBe(2);
    expect(tileSpan(18, 4)).toBe(2);
    expect(tileSpan(18, 3)).toBe(0);
    expect(tileSpan(20, 5)).toBe(0);
    expect(tileSpan(7, 4)).toBe(1);
    expect(tileSpan(0, 4)).toBe(0);
  });
});
