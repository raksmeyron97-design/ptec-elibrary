import { describe, expect, it } from "vitest";
import { isMissingColumn } from "./missing-column";

describe("isMissingColumn", () => {
  it("is true only for an undefined column (Postgres or PostgREST)", () => {
    expect(isMissingColumn({ code: "42703" })).toBe(true);
    expect(isMissingColumn({ code: "PGRST204" })).toBe(true);
  });

  it("is false for every other error, and for no error", () => {
    for (const code of ["57014", "08006", "PGRST116", "42P01", "XX000", undefined]) {
      expect(isMissingColumn({ code }), String(code)).toBe(false);
    }
    expect(isMissingColumn(null)).toBe(false);
    expect(isMissingColumn(undefined)).toBe(false);
  });
});
