// lib/journals/issn.ts — the ISSNs a journal page may show. Pure; unit-tested.

import { normalizeIssn } from "@/lib/seo/identifiers";
import type { Journal } from "@/lib/journals/types";

export type JournalIssn = { key: "eIssn" | "printIssn" | "issn"; value: string };

/**
 * Only identifiers that pass their check digit, each under the field that held
 * it (print and online are different numbers), and no number twice.
 */
export function journalIssns(journal: Pick<Journal, "issn" | "e_issn" | "print_issn">): JournalIssn[] {
  return (
    [
      ["eIssn", journal.e_issn],
      ["printIssn", journal.print_issn],
      ["issn", journal.issn],
    ] as const
  )
    .map(([key, raw]) => ({ key, value: normalizeIssn(raw) }))
    .filter((r): r is JournalIssn => !!r.value)
    .filter((r, i, all) => all.findIndex((x) => x.value === r.value) === i);
}
