// lib/ai/grade.ts — a school grade named in English or Khmer is ONE fact.
// Pure — no I/O, no `server-only`.
//
// Most of this collection is MoEYS textbooks and teacher's guides, and their
// titles carry the grade in Khmer: "ថ្នាក់ទី៥", rarely "ថ្នាក់ទី 5" or a mix of
// both digit sets. A reader who asks in English ("books for teaching in grade
// 5") shared no searchable string with any of them: the catalogue lookup's
// tokens were "teaching" and "grade" (a lone "5" is too short to be a token),
// so the grade was never searched at all. The reverse holds for the English
// "Grade 5" titles asked about in Khmer.
//
// Two rules, and the second is the one substring search cannot express:
//
//   1. A grade the reader names is searched in BOTH spellings.
//   2. A title that names a DIFFERENT grade is not an answer. Khmer has no
//      word boundaries, so `%ថ្នាក់ទី១%` (grade 1) also matches ថ្នាក់ទី១០,
//      ១១ and ១២, and "grade 1" matches "Grade 10". The grade a title names
//      is therefore read back and compared as a NUMBER after the rows arrive.
//      A title that names no grade is neither confirmed nor refuted and stays.

const KHMER_DIGITS = "០១២៣៤៥៦៧៨៩";
const MIN_GRADE = 1;
const MAX_GRADE = 12;
/** A wider range ("grades 1-12") names the whole school, not a grade to search for. */
const MAX_SEARCHED_GRADES = 3;

const WORD_NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
const ORDINAL_WORDS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6,
  seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12,
};

/** Arabic, Khmer or mixed digits ("១0") to a number. */
function digitsToNumber(digits: string): number {
  let out = "";
  for (const ch of digits) {
    const k = KHMER_DIGITS.indexOf(ch);
    out += k >= 0 ? String(k) : ch;
  }
  return Number(out);
}

export function toKhmerDigits(n: number): string {
  return String(n).replace(/[0-9]/g, (d) => KHMER_DIGITS[Number(d)]);
}

const RANGE_JOIN = String.raw`\s*(?:-|–|—|to|and|&)\s*`;
const EN_NUMBERED = new RegExp(String.raw`\bgrades?\s*(\d{1,2})(?:${RANGE_JOIN}(\d{1,2}))?\b`, "gi");
const EN_WORD = new RegExp(String.raw`\bgrades?\s+(${Object.keys(WORD_NUMBERS).join("|")})\b`, "gi");
const EN_ORDINAL_NUM = /\b(\d{1,2})(?:st|nd|rd|th)[\s-]+grade\b/gi;
const EN_ORDINAL_WORD = new RegExp(String.raw`\b(${Object.keys(ORDINAL_WORDS).join("|")})[\s-]+grade\b`, "gi");
// No \b: it is defined over ASCII and never matches before a Khmer letter.
const KM_NUMBERED = /ថ្នាក់ទី\s*([0-9០-៩]+)(?:\s*(?:-|–|ដល់)\s*(?:ថ្នាក់ទី\s*)?([0-9០-៩]+))?/gu;

function addRange(into: Set<number>, from: number, to = from): void {
  if (!Number.isInteger(from) || !Number.isInteger(to)) return;
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  if (lo < MIN_GRADE || hi > MAX_GRADE) return;
  for (let g = lo; g <= hi; g++) into.add(g);
}

/** Every school grade (1–12) the text names, ascending. Empty when it names none. */
export function gradesIn(text: string): number[] {
  if (!text) return [];
  const found = new Set<number>();
  for (const m of text.matchAll(EN_NUMBERED)) addRange(found, Number(m[1]), m[2] ? Number(m[2]) : undefined);
  for (const m of text.matchAll(EN_WORD)) addRange(found, WORD_NUMBERS[m[1].toLowerCase()]);
  for (const m of text.matchAll(EN_ORDINAL_NUM)) addRange(found, Number(m[1]));
  for (const m of text.matchAll(EN_ORDINAL_WORD)) addRange(found, ORDINAL_WORDS[m[1].toLowerCase()]);
  for (const m of text.matchAll(KM_NUMBERED)) {
    addRange(found, digitsToNumber(m[1]), m[2] ? digitsToNumber(m[2]) : undefined);
  }
  return [...found].sort((a, b) => a - b);
}

/**
 * The literal spellings to look for in a title, for each grade asked about.
 * Substrings, so they over-match (grade 1 finds grade 10); `byGrade` removes
 * what they over-match. Empty for a range too wide to be a search.
 */
export function gradeSearchTerms(grades: readonly number[]): string[] {
  if (grades.length === 0 || grades.length > MAX_SEARCHED_GRADES) return [];
  return grades.flatMap((n) => {
    const km = toKhmerDigits(n);
    return [`ថ្នាក់ទី${km}`, `ថ្នាក់ទី ${km}`, `ថ្នាក់ទី${n}`, `grade ${n}`];
  });
}

export type GradeAgreement = "match" | "conflict" | "none";

/** Whether a title names one of the asked grades, only others, or none at all. */
export function gradeAgreement(title: string, asked: readonly number[]): GradeAgreement {
  const named = gradesIn(title);
  if (named.length === 0) return "none";
  return named.some((g) => asked.includes(g)) ? "match" : "conflict";
}

/**
 * A ranked pool with the asked grade applied: titles naming it first, titles
 * naming no grade after them, titles naming only another grade removed. The
 * order within each group is the ranker's. A no-op when no grade was asked.
 */
export function byGrade<T extends { title: string }>(ranked: readonly T[], asked: readonly number[]): T[] {
  if (asked.length === 0) return [...ranked];
  const match: T[] = [];
  const none: T[] = [];
  for (const item of ranked) {
    const agreement = gradeAgreement(item.title, asked);
    if (agreement === "match") match.push(item);
    else if (agreement === "none") none.push(item);
  }
  return [...match, ...none];
}
