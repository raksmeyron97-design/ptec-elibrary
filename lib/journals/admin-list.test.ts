import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { groupMappingProblems, missingFacts } from "./admin-list";
import type { JournalMappingStatus } from "./mapping";
import type { ReadinessCheckId } from "./readiness";
import { journalSlugFromTitle } from "./slug";
import { JOURNAL_SELECT, mapRowToJournal } from "./types";

const checks = (missing: ReadinessCheckId[]) => ({
  checks: (["identity", "issn", "publisher", "about", "access", "peerReview", "indexing", "cover"] as const).map((id) => ({
    id,
    ok: !missing.includes(id),
    weight: 1,
  })),
});

describe("missingFacts", () => {
  it("names up to three, then two and a count", () => {
    expect(missingFacts(checks([]))).toEqual({ named: [], more: 0 });
    expect(missingFacts(checks(["peerReview", "indexing", "cover"]))).toEqual({ named: ["peerReview", "indexing", "cover"], more: 0 });
    expect(missingFacts(checks(["about", "access", "peerReview", "indexing", "cover"]))).toEqual({ named: ["about", "access"], more: 3 });
  });
});

describe("groupMappingProblems", () => {
  const row = (slug: string, journal_name: string | null, mapping_status: JournalMappingStatus) => ({ slug, journal_name, mapping_status });

  it("splits by the fix each problem needs, and loses none", () => {
    const { names, articles } = groupMappingProblems([
      row("a", "J. Chem. Educ.", "unmapped"),
      row("b", "Cambodia Journal", "unmapped"),
      row("c", " Cambodia Journal ", "unmapped"),
      row("d", "Insight", "partial"),
      row("e", "Old name", "invalid"),
      row("f", "Shared name", "ambiguous"),
      row("g", "Insight", "mapped"),
      row("h", null, "no_journal"),
    ]);
    expect(names.map((n) => [n.name, n.articles.length, n.ambiguous])).toEqual([
      ["Cambodia Journal", 2, false],
      ["J. Chem. Educ.", 1, false],
      ["Shared name", 1, true],
    ]);
    expect(articles.map((a) => a.slug)).toEqual(["d", "e"]);
  });
});

describe("journalSlugFromTitle", () => {
  it("folds accents, keeps Khmer, never ends in a hyphen, and avoids the reserved address", () => {
    expect(journalSlugFromTitle("Insight: Cambodia Journal, of Éducation!")).toBe("insight-cambodia-journal-of-education");
    expect(journalSlugFromTitle("ទស្សនាវដ្ដី គរុកោសល្យ")).toBe("ទស្សនាវដ្ដី-គរុកោសល្យ");
    expect(journalSlugFromTitle("Articles")).toBe("articles-journal");
    expect(journalSlugFromTitle(`${"a".repeat(119)} b`)).toBe("a".repeat(119));
    expect(journalSlugFromTitle("???")).toBe("");
  });
});

describe("Share with the national website changes nothing for readers (0190)", () => {
  it("is not in the select the public pages use, nor on the Journal they are handed", () => {
    expect(JOURNAL_SELECT).not.toContain("share_national");
    expect(mapRowToJournal({ id: "1", slug: "s", title: "t", share_national: true })).not.toHaveProperty("share_national");
  });

  it("is read on its own, so a database without it keeps the 0166 profile", () => {
    const src = readFileSync("app/actions/journals.ts", "utf8");
    expect(src).toContain('.select("share_national")');
    // Unknown is null, never false: a save must not turn off what it could not read.
    expect(src).toMatch(/typeof share\.data\?\.share_national === "boolean" \? share\.data\.share_national : null/);
  });

  it("starts off for every journal, and the migration only adds", () => {
    const sql = readFileSync("supabase/migrations/0190_journals_share_national.sql", "utf8").replace(/--.*$/gm, "");
    expect(sql).toMatch(/add column if not exists share_national boolean not null default false/);
    expect(sql).not.toMatch(/\b(drop|rename|update|begin|commit)\b/i);
  });
});
