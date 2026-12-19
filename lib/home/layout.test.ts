import { describe, expect, it } from "vitest";
import { isKhmer, ordinal } from "./layout";

describe("ordinal", () => {
  it("pads to two digits in Latin for English", () => {
    expect(ordinal(1, "en")).toBe("01");
    expect(ordinal(12, "en")).toBe("12");
  });

  it("uses Khmer digits on a Khmer page", () => {
    expect(ordinal(1, "km")).toBe("០១");
    expect(ordinal(10, "km")).toBe("១០");
  });
});

describe("isKhmer", () => {
  it("recognises Khmer script and nothing else", () => {
    expect(isKhmer("ការស្រាវជ្រាវ")).toBe(true);
    expect(isKhmer("Action research")).toBe(false);
    expect(isKhmer(null)).toBe(false);
  });
});
