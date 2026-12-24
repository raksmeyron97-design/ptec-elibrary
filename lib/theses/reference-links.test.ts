import { describe, expect, it } from "vitest";
import { referenceDoi, referenceDoiHref, referenceParts, referenceScholarHref } from "./reference-links";

describe("referenceParts", () => {
  it("links an address without the full stop or bracket after it, and loses no text", () => {
    const text = "Smith, J. (2020). Play (see https://example.org/a). https://doi.org/10.1000/abc.";
    const parts = referenceParts(text);
    expect(parts.filter((p) => p.href).map((p) => p.href)).toEqual(["https://example.org/a", "https://doi.org/10.1000/abc"]);
    expect(parts.map((p) => p.text).join("")).toBe(text);
  });

  it("keeps a bracket that belongs to the address", () => {
    expect(referenceParts("https://example.org/Play_(theory)")[0].href).toBe("https://example.org/Play_(theory)");
  });

  it("returns plain text whole", () => {
    expect(referenceParts("Lee, K. (2019). Counting.")).toEqual([{ text: "Lee, K. (2019). Counting." }]);
  });
});

describe("a reference's DOI", () => {
  it("becomes a full address when the text only names it", () => {
    expect(referenceDoiHref("Smith, J. (2020). Play. doi:10.1016/S0140-6736(05)67890-1.")).toBe(
      "https://doi.org/10.1016/S0140-6736(05)67890-1",
    );
  });

  it("is not repeated when the text already links it", () => {
    const text = "Smith, J. (2020). Play. https://doi.org/10.1000/abc";
    expect(referenceDoi(text)).toBe("10.1000/abc");
    expect(referenceDoiHref(text)).toBeNull();
  });

  it("is linked when the text has no https, or only another site's address holds it", () => {
    expect(referenceDoiHref("Smith, J. (2020). Play. doi.org/10.1000/abc")).toBe("https://doi.org/10.1000/abc");
    expect(referenceDoiHref("Smith, J. (2020). Play. https://notdoi.org/10.1000/abc")).toBe("https://doi.org/10.1000/abc");
    expect(referenceDoiHref("Smith, J. (2020). Play. http://dx.doi.org/10.1000/abc")).toBeNull();
  });

  it("is never invented", () => {
    expect(referenceDoiHref("Lee, K. (2019). Counting. Vol. 10, p. 12.")).toBeNull();
  });
});

describe("referenceScholarHref", () => {
  it("searches the DOI when there is one, else the words without the address", () => {
    expect(referenceScholarHref("Play. doi:10.1000/abc")).toBe("https://scholar.google.com/scholar?q=10.1000%2Fabc");
    expect(referenceScholarHref("Lee, K. (2019). Counting in class. https://example.org/x")).toBe(
      `https://scholar.google.com/scholar?q=${encodeURIComponent("Lee, K. (2019). Counting in class.")}`,
    );
  });

  it("offers nothing for a Khmer entry, a heading or a bare address", () => {
    expect(referenceScholarHref("ក្រសួងអប់រំ យុវជន និងកីឡា (២០១៨)។ គោលនយោបាយគ្រូបង្រៀន។")).toBeNull();
    expect(referenceScholarHref("Websites")).toBeNull();
    expect(referenceScholarHref("https://example.org/a/very/long/address/indeed")).toBeNull();
  });
});
