import { describe, expect, it } from "vitest";
import type { TeamMemberRow } from "../actions";
import { initialState, toPayload, validate } from "./member-form";
import { missingTexts } from "./member-filters";

const row = (patch: Partial<TeamMemberRow> = {}) =>
  ({ name_km: "សុភា កែវ", name_en: "Sophea Keo", position_km: null, position_en: null, ...patch }) as TeamMemberRow;

describe("member form", () => {
  it("lets a draft go without a position, but not a public profile", () => {
    const form = initialState(row());
    expect(validate(form, false)).toEqual({});
    expect(validate(form, true)).toEqual({ position_en: "position" });
    expect(validate(initialState(row({ position_km: "បណ្ណារក្ស" })), true)).toEqual({});
  });

  it("needs both names and a sensible number", () => {
    const form = { ...initialState(), display_order: "-1" };
    expect(validate(form, false)).toEqual({ name_km: "nameKm", name_en: "nameEn", display_order: "order" });
  });

  it("keeps the phone private and the email public unless told otherwise", () => {
    const sent = toPayload(initialState(row()), "", false);
    expect(sent.get("show_phone_publicly")).toBe("false");
    expect(sent.get("show_email_publicly")).toBe("true");
    expect(sent.get("is_published")).toBe("false");
  });

  it("sends every field the action reads, one responsibility per line", () => {
    const sent = toPayload(initialState(row({ responsibilities_en: ["Desk", "Lending"] })), "https://files.example.com/a.webp", true);
    expect(sent.get("responsibilities_en")).toBe("Desk\nLending");
    expect([...sent.keys()].sort()).toEqual([
      "bio_en", "bio_km", "display_order", "education", "is_featured", "is_published", "languages",
      "name_en", "name_km", "phone", "photo_alt", "photo_url", "position_en", "position_km",
      "responsibilities_en", "responsibilities_km", "section_id", "short_bio_en", "short_bio_km",
      "show_email_publicly", "show_phone_publicly", "user_id", "working_hours", "years_experience",
    ]);
  });
});

describe("missingTexts", () => {
  it("names the language that lacks a position or a biography", () => {
    expect(missingTexts(row({ position_km: "ក", position_en: "A", bio_km: "ក" }))).toEqual(["no-en"]);
    expect(missingTexts(row({ position_km: "ក", position_en: "A", bio_km: "ក", bio_en: "A" }))).toEqual([]);
  });
});
