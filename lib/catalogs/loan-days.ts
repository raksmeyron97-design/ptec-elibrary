// lib/catalogs/loan-days.ts
//
// How long a book may be kept, from the Library Rules' own figures
// (lib/about/content.ts), so the record page and /about/rules cannot disagree.
// The rules give student teachers one period for Khmer books and one for
// English; for any other language they give none, and neither does this. Pure.

import { BORROWING_ALLOWANCES } from "@/lib/about/content";
import type { RuleAudience } from "@/lib/about/types";

const daysFor = (audience: RuleAudience, key: string) =>
  BORROWING_ALLOWANCES.find((a) => a.audience === audience)?.loanDays.find((d) => d.key === key)?.days ?? null;

export function loanDays(language: string | null | undefined): { students: number; staff: number } | null {
  const key = { km: "khmer", en: "english" }[language?.trim().toLowerCase() ?? ""];
  const students = key ? daysFor("students", key) : null;
  const staff = daysFor("staff", "default");
  return students && staff ? { students, staff } : null;
}
