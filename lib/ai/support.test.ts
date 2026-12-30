import { describe, expect, it } from "vitest";
import { findSupport } from "./support";

const PAGE =
  "Reliability is a different question. Validity is the degree to which an instrument measures what it claims to measure. " +
  "A thermometer reads heat. Reliability is the consistency of scores when the same test is repeated.";
const marked = (page: string, claim: string) => {
  const s = findSupport(page, claim);
  return s && page.slice(s.start, s.end);
};

describe("findSupport", () => {
  it("marks the sentence that carries the claim", () => {
    expect(marked(PAGE, "Validity means an instrument measures what it claims to measure (Methods, p. 4).")).toBe(
      "Validity is the degree to which an instrument measures what it claims to measure.",
    );
  });

  it("marks nothing when the page shares too little with the claim", () => {
    expect(findSupport(PAGE, "Classroom seating affects motivation in rural schools.")).toBeNull();
    expect(findSupport(PAGE, "Instrument tuning matters to orchestras everywhere today.")).toBeNull();
    expect(findSupport("", "Validity measures instruments")).toBeNull();
  });

  it("never marks an English page for a Khmer claim", () => {
    expect(findSupport(PAGE, "សុពលភាពគឺជាកម្រិតដែលឧបករណ៍វាស់អ្វីដែលវាអះអាងថាវាស់")).toBeNull();
  });

  it("does not let the cited title stand as evidence", () => {
    expect(findSupport("Foundations of Education Research. Chapter opening.", "It grew (Foundations of Education Research, p. 1)")).toBeNull();
  });

  it("matches Khmer, which has no spaces, by its letters", () => {
    const said = "ការស្រាវជ្រាវបែបសកម្មភាពជួយគ្រូបង្រៀនកែលម្អការបង្រៀនរបស់ខ្លួន";
    expect(marked(`សៀវភៅនេះមានប្រាំជំពូកសម្រាប់និស្សិត។ ${said}។`, said)).toBe(`${said}។`);
  });

  it("marks neighbouring sentences together when each carries part of the claim", () => {
    const page = "Intro words here. Teachers plan a lesson change carefully. They then observe pupils during the lesson. An unrelated remark follows.";
    expect(marked(page, "Teachers plan a lesson change. They observe pupils during the lesson.")).toBe(
      "Teachers plan a lesson change carefully. They then observe pupils during the lesson.",
    );
  });
});
