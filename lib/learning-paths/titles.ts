// Shorter forms of the librarians' own titles, for places where the page has
// already said the rest. Pure. Nothing here invents words: each function only
// drops a part the surrounding layout repeats, and returns the text unchanged
// when it does not recognise its shape.

import { deriveGradeBand, type PathGradeBand } from "./taxonomy";

const COLON = /\s*[:៖]\s*/;
const TRAILING_PARENS = /\s*\([^()]*\)\s*$/;

/** "Early Grade Learning: MoEYS … (Grades 1–3)" → its name and the rest. */
export function splitPathTitle(title: string): { lead: string; sep: string; rest: string | null } {
  const m = COLON.exec(title);
  if (!m || m.index === 0 || m.index + m[0].length >= title.length) return { lead: title, sep: "", rest: null };
  return { lead: title.slice(0, m.index), sep: m[0], rest: title.slice(m.index + m[0].length) };
}

/**
 * A path's title inside its own grade row and subject column:
 * "Early Grade Reading: Grade 1 Literacy & Phonics Curriculum" → "Literacy &
 * Phonics Curriculum".
 */
export function cellTitle(title: string): string {
  const { lead, rest } = splitPathTitle(title);
  const short = (rest ?? lead).replace(TRAILING_PARENS, "").replace(/^Grade\s*\d+\s+/i, "").trim();
  return short || title;
}

export interface ModuleTitle {
  /** The one grade the module covers, when its title says so. */
  grade: PathGradeBand | null;
  /** The title without its "Part 2:" ordinal and leading grade. */
  text: string;
  /** True when the grade was taken out of `text` and has to be printed beside it. */
  gradeRemoved: boolean;
}

/** "Part 1: Grade 1 Early Reading & Writing" → g1 + "Early Reading & Writing". */
export function parseModuleTitle(title: string): ModuleTitle {
  const grade = deriveGradeBand({ slug: "", title, title_km: title });
  const noOrdinal = title.replace(/^(?:(?:part|module)\s*\d+|(?:ផ្នែកទី|ម៉ូឌុលទី)\s*[\d០-៩]+)\s*[:៖.–-]\s*/i, "").trim() || title;
  const text = noOrdinal.replace(/^Grade\s*\d+\s*[:–-]?\s*/i, "").trim();
  const gradeRemoved = !!grade && text !== "" && text !== noOrdinal;
  return { grade, text: gradeRemoved ? text : noOrdinal, gradeRemoved };
}

/**
 * A step's note without the book title it opens with. Khmer notes are written
 * as "<title> (semester 1, 236 pages)", under a heading that is that title.
 */
export function stepNote(note: string | null | undefined, title: string | null | undefined): string | null {
  const text = note?.trim();
  if (!text) return null;
  const name = title?.trim();
  if (!name || !text.startsWith(name)) return text;
  const rest = text.slice(name.length).trim();
  const inner = /^\((.*)\)$/.exec(rest);
  return (inner ? inner[1].trim() : rest) || null;
}
