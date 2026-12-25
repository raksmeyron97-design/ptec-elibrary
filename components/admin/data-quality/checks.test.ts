import { describe, expect, it } from "vitest";
import { nothingLost, notSearchable, totalsMatch } from "./checks";

const index = { failed: 1, neverAttempted: 2, unfetchable: 3, stale: 4, noTextLayer: 5 };

describe("data quality checks", () => {
  it("counts every file whose text cannot be searched, scans included", () => {
    expect(notSearchable({ fullTextIndex: [index, index] } as never)).toBe(30);
  });
  it("never reads an answer it could not get as healthy", () => {
    expect(notSearchable({ fullTextIndex: null } as never)).toBeNull();
    expect(nothingLost({ rows: [] } as never)).toBe(false);
    expect(totalsMatch({ actual: null, drift: [] } as never)).toBe(false);
  });
  it("is healthy when nothing differs", () => {
    expect(nothingLost({ rows: [{ gap: 0 }, { gap: 0 }] } as never)).toBe(true);
    expect(totalsMatch({ actual: {}, drift: [] } as never)).toBe(true);
  });
});
