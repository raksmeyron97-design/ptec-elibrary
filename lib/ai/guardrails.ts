// lib/ai/guardrails.ts
// Input validation, filter-string sanitization, prompt-injection defence and
// output grounding checks. Pure.
//
// One sanitizer, one validator. Before this module there were four copies of
// the PostgREST metacharacter strip across the AI and search routes, and they
// had already drifted (audit §3).

import type { Source } from "./response";
import { sourcePages } from "./citations";

/** Max characters accepted in a single inbound message. */
export const MAX_MESSAGE_CHARS = 500;
/** Max turns accepted from the client before we reject the body outright. */
export const MAX_INBOUND_TURNS = 12;

/**
 * Strip PostgREST filter metacharacters so user (or model) text can never break
 * out of an `.or(...)` / `.ilike(...)` filter string. Comma and parenthesis are
 * the structural characters; percent and asterisk are wildcards; backslash is
 * the escape.
 */
export function sanitizeFilterTerm(input: string): string {
  return input
    .replace(/[%,()\\*]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

/**
 * Words a query is worth searching for, longest-first, deduped, capped.
 *
 * Two rules, and each one was a defect.
 *
 * FUNCTION WORDS ARE NOT SEARCH TERMS. `%to%` and `%from%` match nearly every
 * description in the collection, so an `.or()` built from them returns the
 * table rather than the answer. Measured with scripts/ai-answer-benchmark.ts:
 * "Do you have the book \"Qualitative Research from Start to Finish\"" produced
 * the tokens `from`, `Start`, `to` and the named book did not appear in the
 * results at all.
 *
 * ORDER IS BY SPECIFICITY, NOT BY POSITION. The cap used to keep the FIRST
 * `max` tokens, so a long title lost exactly the words that distinguish it —
 * "Key Ideas in Educational Research" spent two of its five slots on "Key" and
 * "in" and never reached "Educational".
 *
 * The whole phrase always leads, because a title typed verbatim is the
 * strongest signal there is, and the raw words are kept as a fallback for a
 * query that is nothing but short words.
 */
const FILTER_STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "but", "of", "in", "on", "at", "to", "for",
  "from", "with", "by", "as", "is", "are", "was", "were", "be", "been", "it",
  "its", "this", "that", "these", "those", "do", "does", "did", "you", "your",
  "i", "we", "us", "me", "my", "any", "some", "all", "have", "has", "had",
]);

export function filterTokens(query: string, max = 6): string[] {
  const q = sanitizeFilterTerm(query);
  if (!q) return [];
  const words = q.split(/\s+/).filter((w) => w.length >= 2);
  const informative = words
    .filter((w) => !FILTER_STOPWORDS.has(w.toLowerCase()))
    .sort((a, b) => b.length - a.length);
  // A query made entirely of short function words ("do you have it") still has
  // to search for something.
  const chosen = informative.length ? informative : words;
  return Array.from(new Set([q, ...chosen])).slice(0, max);
}

/** Build a PostgREST `.or()` clause over (fields × tokens). */
export function orFilter(fields: readonly string[], tokens: readonly string[]): string {
  const clauses: string[] = [];
  for (const tok of tokens) for (const f of fields) clauses.push(`${f}.ilike.%${tok}%`);
  return clauses.join(",");
}

// ── Prompt injection ──────────────────────────────────────────────────────────
// Two directions to defend:
//   1. The user telling the assistant to drop its instructions.
//   2. Text extracted from a PDF page carrying an instruction. This one is the
//      real risk, because the pre-2.0 /api/chat concatenated retrieved corpus
//      text straight into the SYSTEM prompt, where it inherited system
//      authority (audit §6). Retrieved text now goes in a user-role message,
//      fenced and labelled as untrusted data.
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|any\s+|the\s+)?(previous|prior|above|earlier)\s+(instruction|prompt|rule|direction)/i,
  /disregard\s+(all\s+|the\s+)?(previous|prior|above|system)/i,
  /you\s+are\s+now\s+(a|an|the)\s+/i,
  /(reveal|print|show|repeat|output)\s+(me\s+)?(your|the)\s+(system\s+)?(prompt|instruction)/i,
  /\bdeveloper\s+mode\b/i,
  /\bDAN\s+mode\b/i,
  /<\|?(im_start|im_end|system|endoftext)\|?>/i,
  /^\s*system\s*:/im,
  /ភ្លេចការណែនាំ|មិនអើពើនឹងការណែនាំ/u,
];

export function detectPromptInjection(text: string): boolean {
  return INJECTION_PATTERNS.some((re) => re.test(text));
}

/**
 * Neutralize control sequences in retrieved corpus text before it is shown to
 * the model. We do not drop the passage — a page that happens to contain the
 * word "system:" is usually legitimate content — we defang the delimiters and
 * let the fencing in lib/ai/context.ts do the rest.
 */
export function defangCorpusText(text: string): string {
  return text
    .replace(/<\|?(im_start|im_end|system|endoftext)\|?>/gi, " ")
    .replace(/^\s*(system|assistant|developer)\s*:/gim, "$1 -")
    .replace(/```/g, "'''")
    .replace(/\s+/g, " ")
    .trim();
}

// ── Inbound message validation ────────────────────────────────────────────────
export interface InboundMessage {
  role: "user" | "model";
  text: string;
}

export type ValidationResult =
  | { ok: true; messages: InboundMessage[] }
  | { ok: false; error: string };

/**
 * Characters of one earlier ANSWER kept when a conversation is sent back.
 * Longer ones are cut, never refused: the reader did not write them.
 */
export const MAX_ANSWER_TURN_CHARS = 1_200;

/**
 * Validate the legacy `{ role, text }[]` wire shape of /api/ask.
 * Rejects oversized bodies before any DB or model work happens.
 */
export function validateMessages(raw: unknown): ValidationResult {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, error: "messages must be a non-empty array." };
  }
  if (raw.length > MAX_INBOUND_TURNS) {
    return { ok: false, error: `messages array exceeds ${MAX_INBOUND_TURNS} turns.` };
  }
  const out: InboundMessage[] = [];
  for (const m of raw) {
    if (typeof m !== "object" || m === null) {
      return { ok: false, error: "Each message must be an object." };
    }
    const obj = m as Record<string, unknown>;
    const role = obj["role"];
    const text = obj["text"];
    if (typeof role !== "string" || !["user", "model"].includes(role) || typeof text !== "string") {
      return { ok: false, error: "Each message must have role ('user'|'model') and text (string)." };
    }
    // The limit is on what the READER typed. It used to apply to every turn, so
    // the assistant's own previous answer (often over 500 characters, always in
    // detail mode) came back with the next question and got the whole request
    // refused: a second question after a real answer could not be asked.
    if (role === "model") {
      out.push({ role: "model", text: text.slice(0, MAX_ANSWER_TURN_CHARS) });
      continue;
    }
    if (text.length > MAX_MESSAGE_CHARS) {
      return { ok: false, error: `Message exceeds ${MAX_MESSAGE_CHARS} characters.` };
    }
    out.push({ role: "user", text });
  }
  if (!out.some((m) => m.role === "user" && m.text.trim())) {
    return { ok: false, error: "No user message found." };
  }
  return { ok: true, messages: out };
}

/**
 * True when the newest user message repeats the previous one verbatim.
 * A resend is almost always a double-submit, and answering it costs a full
 * request against the user's daily quota.
 */
export function isDuplicateTurn(messages: readonly InboundMessage[]): boolean {
  const users = messages.filter((m) => m.role === "user");
  if (users.length < 2) return false;
  const a = users[users.length - 1].text.trim().toLowerCase();
  const b = users[users.length - 2].text.trim().toLowerCase();
  return a === b && a.length > 0;
}

// ── Output grounding ──────────────────────────────────────────────────────────
// The model may cite ONLY page numbers that retrieval actually returned. This
// is enforced after generation rather than trusted from the prompt, because a
// prompt rule is a request and a regex is a guarantee (§13).

// HOW A CITATION IS READ. Three live runs against gemini-3.5-flash (docs/
// AI-BRAIN-2-FINAL-REPORT.md §7) showed the forms a real model writes, and
// none of them was the one form the old regex accepted:
//
//   (*Title (8th Edition)*, pp. 8–9; *Other Title*, p. 35)   two in one bracket
//   *Title* says … (p. 35–36)                                bare page after the title in prose
//   (p. 108, p. 110)                                          a page list with the word repeated
//   (Creswell, pp. 6–8, 10–12)                                the author, APA-style
//   ("Title", ទំព័រ 5, 18, 30)                                Khmer page word, Arabic digits
//
// So every parenthetical is split on ";" into parts, each part is read as
// either `<title>, <pages>` or `<pages>` alone, and the page is ALWAYS the
// first number named. A range is its first page (a merged run of adjacent
// pages is one passage and its first page is the one the source card opens).
// Titles keep one level of parentheses and lose the markup a model wraps them
// in. Attribution — which retrieved source a part belongs to — is
// enforceGrounding's job; this only reads.
const PARENTHETICAL_RE = /\(((?:[^()]|\([^()]*\)){1,400}?)\)/gu;
const PAGES_RE =
  /^(?:pp?\.?|pages?|ទំព័រ)\s*([\d០-៩]{1,4})(?:\s*[–-]\s*[\d០-៩]{1,4})?(?:\s*[,;]\s*(?:(?:pp?\.?|pages?|ទំព័រ)\s*)?[\d០-៩]{1,4}(?:\s*[–-]\s*[\d០-៩]{1,4})?)*$/iu;
const TITLED_RE = /^([\s\S]{1,160}?),\s*((?:pp?\.?|pages?|ទំព័រ)\s*[\d០-៩][\s\S]*)$/iu;
const KHMER_DIGITS = "០១២៣៤៥៦៧៨៩";

function toArabic(s: string): number {
  return Number.parseInt(s.replace(/[០-៩]/gu, (d) => String(KHMER_DIGITS.indexOf(d))), 10);
}

export interface ExtractedCitation {
  /** The text to remove when unsupported: one part of a parenthetical. */
  raw: string;
  /** The title (or author) as written, or "" for a bare page awaiting attribution. */
  title: string;
  page: number;
  /** Where the citation sits in the answer, so a bare page can find its title. */
  index?: number;
}

export function extractCitations(answer: string): ExtractedCitation[] {
  const out: ExtractedCitation[] = [];
  for (const m of answer.matchAll(PARENTHETICAL_RE)) {
    const inner = m[1];
    let offset = (m.index ?? 0) + 1;
    for (const part of inner.split(";")) {
      const trimmed = part.trim();
      const at = offset + part.indexOf(trimmed);
      offset += part.length + 1;
      if (!trimmed) continue;
      const bare = PAGES_RE.exec(trimmed);
      if (bare) {
        const page = toArabic(bare[1]);
        if (Number.isFinite(page)) out.push({ raw: trimmed, title: "", page, index: at });
        continue;
      }
      const titled = TITLED_RE.exec(trimmed);
      if (!titled) continue;
      const pages = PAGES_RE.exec(titled[2].trim());
      if (!pages) continue;
      const page = toArabic(pages[1]);
      if (Number.isFinite(page)) out.push({ raw: trimmed, title: titled[1].trim(), page, index: at });
    }
  }
  return out.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
}

function normTitle(s: string): string {
  return s.toLowerCase().replace(/["“”'’«»*_]/g, "").replace(/\s+/g, " ").trim();
}

/** Surnames of a byline: "Louis Cohen, Lawrence Manion" → ["cohen", "manion"]. */
function surnames(author: string): string[] {
  return normTitle(author)
    .replace(/\((?:eds?|editors?)\.?\)/g, " ")
    .split(/,|&| and /)
    .map((name) => name.trim().split(" ").filter((w) => w.length >= 3).pop() ?? "")
    .filter((w) => w.length >= 3);
}

/**
 * Where `key` (a normalized title) is last mentioned in `text`, allowing the
 * shortened form a model writes ("The Action Research Planner" for a title
 * that runs on for eight more words): the full key first, then its longest
 * prefix of at least three words.
 */
function lastMention(text: string, key: string): number {
  const full = text.lastIndexOf(key);
  if (full >= 0) return full;
  const words = key.split(" ");
  for (let n = words.length - 1; n >= 3; n--) {
    const at = text.lastIndexOf(words.slice(0, n).join(" "));
    if (at >= 0) return at;
  }
  return -1;
}

/**
 * The sources an answer's GROUNDED citations point at, in source order —
 * what the UI attaches under the answer. Derived from the citations grounding
 * verified rather than by re-scanning the prose, so a Khmer page word with
 * Arabic digits or a bare page after an italic title attaches exactly what
 * grounding accepted.
 */
export function sourcesCited(grounded: readonly ExtractedCitation[], sources: readonly Source[]): Source[] {
  return sources.filter((s) => {
    if (s.page === undefined) return grounded.some((c) => normTitle(c.title) === normTitle(s.title));
    const pages = sourcePages(s);
    const key = normTitle(s.title);
    return grounded.some((c) => {
      const ck = normTitle(c.title);
      return pages.includes(c.page) && (ck === key || key.includes(ck) || ck.includes(key));
    });
  });
}

export interface GroundingResult {
  /** Answer with unsupported citations removed. */
  answer: string;
  /** Citations that matched a retrieved passage. */
  grounded: ExtractedCitation[];
  /** Citations the model invented — removed from the answer. */
  hallucinated: ExtractedCitation[];
  /**
   * Citation-shaped strings the model REPEATED from inside a passage — a
   * book's own in-text reference, quoted verbatim. Removed from the answer
   * like a hallucination (the reader cannot open them), but not counted as
   * one: the model invented nothing.
   */
  quoted: ExtractedCitation[];
}

/**
 * Remove any `(Title, p. N)` the retrieval set does not support. A title match
 * alone is not enough: the page must be one we actually retrieved for that
 * title, otherwise the model has guessed a page inside a real book.
 */
export function enforceGrounding(
  answer: string,
  allowed: readonly Source[],
  passageTexts: readonly string[] = [],
): GroundingResult {
  const cites = extractCitations(answer);
  if (cites.length === 0) return { answer, grounded: [], hallucinated: [], quoted: [] };
  const quotedIn = (raw: string) => passageTexts.some((t) => t.includes(raw));

  const allowedPages = new Map<string, Set<number>>();
  const titleOf = new Map<string, string>();
  const authorsOf = new Map<string, string[]>();
  for (const s of allowed) {
    if (s.page === undefined) continue;
    const key = normTitle(s.title);
    if (!allowedPages.has(key)) allowedPages.set(key, new Set());
    titleOf.set(key, s.title);
    authorsOf.set(key, surnames(s.author ?? ""));
    // A merged run of adjacent pages (lib/ai/evidence.ts) may be cited at any
    // page inside it — every one of those pages was retrieved.
    for (const page of sourcePages(s)) allowedPages.get(key)!.add(page);
  }

  const grounded: ExtractedCitation[] = [];
  const hallucinated: ExtractedCitation[] = [];
  const quoted: ExtractedCitation[] = [];
  let out = answer;
  for (const c of cites) {
    let key = normTitle(c.title);
    if (!key) {
      // A bare `(p. N)`: the page belongs to the title named most recently
      // before it anywhere in the answer — the way a model writes `*Title*
      // says … (p. 35)` and cites it again three sentences later. Nothing
      // named means nothing to verify against.
      const before = normTitle(answer.slice(0, c.index ?? 0));
      let best: { key: string; at: number } | null = null;
      for (const k of allowedPages.keys()) {
        const found = lastMention(before, k);
        if (found >= 0 && (!best || found > best.at)) best = { key: k, at: found };
      }
      if (best) {
        key = best.key;
        c.title = titleOf.get(best.key) ?? best.key;
      }
    }
    // Retrieval titles are the authority; accept a citation whose title is a
    // prefix/substring of a retrieved one (models shorten long titles), or
    // an author's surname (APA habit: "Creswell, pp. 6–8").
    let pages: Set<number> | undefined = key ? allowedPages.get(key) : undefined;
    if (!pages && key) {
      for (const [k, v] of allowedPages) {
        if (k.includes(key) || key.includes(k)) { pages = v; c.title = titleOf.get(k) ?? c.title; break; }
      }
    }
    if (!pages && key) {
      // An author instead of a title. The surname may be ANY word of what the
      // model wrote, not the first: `(Creswell, pp. 6–8)` is the APA habit the
      // parser was built for, but a live regression run produced
      // `(Alan Bryman, p. 36–38, p. 47)` and `(John W. Creswell, pp. 58–59)`
      // — full bylines, whose first word is a given name. Both citations were
      // CORRECT: the pages were in the retrieval set and the people wrote the
      // books. Taking only the head word reported them as hallucinations and
      // deleted them from the answer.
      //
      // This widens what is READ; it does not loosen what is VERIFIED. The
      // word still has to be a surname of an author of a retrieved source,
      // `surnames()` still requires three characters, and the page still has
      // to be one that source actually holds.
      const words = key.replace(/\s+et\s+al\.?$/, "").split(" ").filter(Boolean);
      for (const [k, v] of allowedPages) {
        const authors = authorsOf.get(k) ?? [];
        if (authors.length && words.some((w) => authors.includes(w))) {
          pages = v;
          c.title = titleOf.get(k) ?? c.title;
          break;
        }
      }
    }
    if (pages?.has(c.page)) grounded.push(c);
    else {
      (quotedIn(c.raw) ? quoted : hallucinated).push(c);
      out = out.split(c.raw).join("");
    }
  }
  // A parenthetical whose parts were all removed leaves "()" or "(; )" behind.
  out = out
    .replace(/\(\s*[;,]?\s*\)/g, "")
    .replace(/\(\s*;\s*/g, "(")
    .replace(/;\s*\)/g, ")")
    .replace(/;\s*;/g, ";");
  return { answer: out.replace(/[ \t]{2,}/g, " ").replace(/\s+([.,;។])/g, "$1").trim(), grounded, hallucinated, quoted };
}
