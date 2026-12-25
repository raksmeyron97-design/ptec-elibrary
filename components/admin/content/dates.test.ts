import { describe, expect, it } from "vitest";
import { fromTimeInput, toTimeInput } from "./dates";

describe("date-and-time boxes", () => {
  it("hold Phnom Penh time and give the stored time back", () => {
    expect(toTimeInput("2026-12-30T19:52:00.000Z")).toBe("2026-12-31T02:52");
    expect(fromTimeInput("2026-12-31T02:52")).toBe("2026-12-30T19:52:00.000Z");
  });
  it("are empty for a missing or broken time", () => {
    expect(toTimeInput(null)).toBe("");
    expect(toTimeInput("soon")).toBe("");
    expect(fromTimeInput("")).toBeNull();
  });
});
