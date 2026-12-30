// lib/ai/support.ts
// Which sentence of a page supports a claim. Pure.
//
// The source reader opens the cited page beside the answer, and a page is a
// lot of text to check a one-line claim against. This finds the sentence that
// shares the most distinct words with the claim, so it can be marked.
//
// It marks NOTHING when the overlap is thin. An answer in Khmer about an
// English page shares no words with it, and a mark on the wrong sentence tells
// a reader "this is the proof" about text that is not.

import { hasKhmer } from "@/lib/search/normalize";
import { queryTerms } from "./evidence";

export interface TextSpan {
  start: number;
  end: number;
}

/** Share of the claim's distinct terms a sentence must carry to be marked. */
export const SUPPORT_FLOOR = 0.4;
/** And at least this many of them: one shared word is a coincidence. */
export const SUPPORT_MIN_TERMS = 2;
const MAX_CLAIM_TERMS = 24;

const SENTENCE = /[^.!?។៕\n]+(?:[.!?។៕]+|\n|$)/gu;

/** The sentences of a page as spans of it, joined when a break fell mid-abbreviation. */
export function sentenceSpans(text: string): TextSpan[] {
  const spans: TextSpan[] = [];
  for (const m of text.matchAll(SENTENCE)) {
    const raw = m[0];
    const lead = raw.length - raw.trimStart().length;
    const body = raw.trim();
    if (!body) continue;
    const start = m.index + lead;
    const previous = spans[spans.length - 1];
    // "e.g.", "p. 12", "Dr. Sok": too short to be a sentence of its own.
    if (previous && previous.end - previous.start < 12) previous.end = start + body.length;
    else spans.push({ start, end: start + body.length });
  }
  return spans;
}

/** The claim without its citation, whose title would match every page header. */
function withoutCitations(claim: string): string {
  return claim.replace(/\([^()]*(?:\bpp?\.?\s*\d|ទំព័រ)[^()]*\)/giu, " ");
}

function countTerms(haystack: string, terms: readonly string[]): number {
  return terms.reduce((n, term) => {
    if (hasKhmer(term)) return n + (haystack.includes(term) ? 1 : 0);
    // A Latin term must begin a word ("art" is not in "start").
    const at = haystack.search(new RegExp(`(?<![\\p{L}\\p{N}])${term.replace(/[^\p{L}\p{N}]/gu, "\\$&")}`, "u"));
    return n + (at >= 0 ? 1 : 0);
  }, 0);
}

/** Khmer has no spaces to split on, so overlap is measured in 4-letter pieces. */
const KHMER_GRAM = 4;
const KHMER_FLOOR = 0.35;
const KHMER_MIN_GRAMS = 12;

function khmerGrams(text: string): Set<string> {
  const letters = (text.match(/[\u1780-\u17D3]+/gu) ?? []).join("");
  const grams = new Set<string>();
  for (let i = 0; i + KHMER_GRAM <= letters.length; i++) grams.add(letters.slice(i, i + KHMER_GRAM));
  return grams;
}

type Support = TextSpan & { score: number };

function khmerSupport(sentence: string, claim: Set<string>): number {
  const grams = khmerGrams(sentence);
  if (grams.size < KHMER_MIN_GRAMS) return 0;
  let shared = 0;
  for (const g of claim) if (grams.has(g)) shared++;
  // Of the SHORTER side: a claim often condenses a long sentence, or joins two.
  const score = shared / Math.min(claim.size, grams.size);
  return score >= KHMER_FLOOR ? score : 0;
}

/** How well a page sentence carries one sentence of the claim, 0 when too little. */
function scorer(claim: string): ((sentence: string) => number) | null {
  const grams = khmerGrams(claim);
  if (grams.size >= KHMER_MIN_GRAMS) return (sentence) => khmerSupport(sentence, grams);
  const terms = queryTerms(claim, MAX_CLAIM_TERMS);
  if (terms.length < SUPPORT_MIN_TERMS) return null;
  return (sentence) => {
    const matched = countTerms(sentence.toLowerCase(), terms);
    const score = matched / terms.length;
    return matched >= SUPPORT_MIN_TERMS && score >= SUPPORT_FLOOR ? score : 0;
  };
}

/**
 * The best-supported stretch of the page, or null when none is close enough
 * to mark. One citation often stands behind two or three sentences of an
 * answer, so each is matched on its own, and neighbours on the page that each
 * carry one of them are marked together.
 */
export function findSupport(pageText: string, claim: string): Support | null {
  const said = withoutCitations(claim);
  const page = sentenceSpans(pageText);
  const scores = page.map(() => 0);
  for (const part of sentenceSpans(said)) {
    const score = scorer(said.slice(part.start, part.end));
    if (!score) continue;
    let best = -1;
    let top = 0;
    page.forEach((span, i) => {
      const value = score(pageText.slice(span.start, span.end));
      if (value > top) [best, top] = [i, value];
    });
    if (best >= 0) scores[best] = Math.max(scores[best], top);
  }
  const score = Math.max(0, ...scores);
  if (!score) return null;
  let from = scores.indexOf(score);
  let to = from;
  while (scores[from - 1]) from--;
  while (scores[to + 1]) to++;
  return { start: page[from].start, end: page[to].end, score };
}
