// lib/ask/answer-text.ts
// An answer as the page draws it: paragraphs and points, with each citation
// lifted out of the sentence into a chip that opens the page. Pure.
//
// The server has already checked the citations (lib/ai/guardrails.ts), so
// this only decides how they are shown. A citation that matches none of the
// answer's sources stays as the text it is: a chip that opens nothing would
// promise a page the reader cannot check.

import { sourcePages } from "@/lib/ai/citations";
import { extractCitations } from "@/lib/ai/guardrails";
import type { Source } from "@/lib/ai/response";

export type AnswerPiece =
  | { kind: "text"; text: string; bold?: boolean }
  | { kind: "link"; text: string; href: string }
  /** `claim` is the sentence this citation stands behind. */
  | { kind: "cite"; source: number; page: number; claim: string };

export type AnswerBlock =
  | { kind: "paragraph"; pieces: AnswerPiece[] }
  | { kind: "points"; ordered: boolean; items: AnswerPiece[][] };

const norm = (s: string) => s.toLowerCase().replace(/["“”'’«»*_]/g, "").replace(/\s+/g, " ").trim();

/** Which source a citation names, or -1. A bare "(p. 12)" follows the one before it. */
function sourceIndex(title: string, page: number, sources: readonly Source[], previous: number): number {
  const has = (s: Source) => sourcePages(s).includes(page);
  const wanted = norm(title);
  if (!wanted) {
    if (previous >= 0) {
      const same = sources.findIndex((s) => has(s) && s.title === sources[previous].title);
      if (same >= 0) return same;
    }
    return sources.findIndex(has);
  }
  return sources.findIndex((s) => {
    if (!has(s)) return false;
    const key = norm(s.title);
    // A model shortens a long title, or names the author as APA does.
    return key === wanted || key.includes(wanted) || wanted.includes(key) || (!!s.author && norm(s.author).includes(wanted.split(",")[0]));
  });
}

/** Bold, Markdown links and bare site paths ("More at /about/rules"). */
const INLINE = /\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\((\/[^\s)]*)\)|(?<![\p{L}\p{N}/.:])(\/[a-z][a-z0-9-]*(?:\/[a-z0-9-]+)*(?:#[a-z0-9-]+)?)(?![\p{L}\p{N}/])/gu;

function inline(text: string): AnswerPiece[] {
  const out: AnswerPiece[] = [];
  const plain = (s: string) => {
    // Italics around a title are the model's markup, not part of the sentence.
    const clean = s.replace(/(?<![\p{L}\p{N}*])\*([^*\n]+)\*(?![\p{L}\p{N}*])/gu, "$1");
    if (clean) out.push({ kind: "text", text: clean });
  };
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    plain(text.slice(at, m.index));
    if (m[1]) out.push({ kind: "text", text: m[1], bold: true });
    else out.push({ kind: "link", text: m[2] ?? m[4], href: m[3] ?? m[4] });
    at = m.index + m[0].length;
  }
  plain(text.slice(at));
  return out;
}

interface Cut {
  start: number;
  end: number;
  cites: { source: number; page: number }[];
}

/** The parentheticals of a line whose every part is a citation we can open. */
function citationCuts(line: string, sources: readonly Source[]): Cut[] {
  const cuts: Cut[] = [];
  let previous = -1;
  for (const c of extractCitations(line)) {
    const source = sourceIndex(c.title, c.page, sources, previous);
    if (source < 0 || c.index === undefined) continue;
    previous = source;
    const start = c.index;
    const end = start + c.raw.length;
    const last = cuts[cuts.length - 1];
    if (last && /^[\s;]*$/.test(line.slice(last.end, start))) {
      last.end = end;
      if (!last.cites.some((x) => x.source === source && x.page === c.page)) last.cites.push({ source, page: c.page });
    } else cuts.push({ start, end, cites: [{ source, page: c.page }] });
  }
  // Take the brackets too, when nothing but citations is left between them.
  return cuts.map((cut) => {
    const before = /\(\s*$/.exec(line.slice(0, cut.start));
    const after = /^[\s;]*\)/.exec(line.slice(cut.end));
    return before && after ? { ...cut, start: before.index, end: cut.end + after[0].length } : cut;
  });
}

function pieces(line: string, sources: readonly Source[]): AnswerPiece[] {
  const cuts = citationCuts(line, sources);
  const out: AnswerPiece[] = [];
  let at = 0;
  let sentence = "";
  for (const cut of cuts) {
    const text = line.slice(at, cut.start).replace(/\s+$/u, "");
    // A run of chips shares the sentence in front of the first one.
    if (/[\p{L}\p{N}]/u.test(text)) sentence = text;
    out.push(...inline(text));
    for (const c of cut.cites) out.push({ kind: "cite", ...c, claim: sentence.trim().slice(-600) });
    at = cut.end;
  }
  out.push(...inline(line.slice(at)));
  return out;
}

const POINT = /^\s*(?:[-•*–]|(\d{1,2}|[០-៩]{1,2})[.)។])\s+(?=\S)/u;

export function answerBlocks(answer: string, sources: readonly Source[] = []): AnswerBlock[] {
  const blocks: AnswerBlock[] = [];
  let open = false;
  for (const raw of answer.replace(/\r\n?/g, "\n").split("\n")) {
    if (!raw.trim()) {
      open = false;
      continue;
    }
    const point = POINT.exec(raw);
    const last = blocks[blocks.length - 1];
    if (point) {
      const item = pieces(raw.slice(point[0].length).trim(), sources);
      const ordered = point[1] !== undefined;
      if (last?.kind === "points" && last.ordered === ordered) last.items.push(item);
      else blocks.push({ kind: "points", ordered, items: [item] });
    } else {
      // A heading the model was told not to write reads as a short bold line.
      const heading = /^#{1,4}\s+/.exec(raw);
      const line = pieces((heading ? `**${raw.slice(heading[0].length).replace(/\*\*/g, "").trim()}**` : raw).trim(), sources);
      if (open && last?.kind === "paragraph") last.pieces.push({ kind: "text", text: "\n" }, ...line);
      else blocks.push({ kind: "paragraph", pieces: line });
    }
    open = !point;
  }
  return blocks;
}

/** The pages an answer cites, once each, in the order it cites them. */
export function citedPages(blocks: readonly AnswerBlock[]): { source: number; page: number; claim: string }[] {
  const out: { source: number; page: number; claim: string }[] = [];
  for (const block of blocks) {
    for (const line of block.kind === "points" ? block.items : [block.pieces]) {
      for (const p of line) {
        if (p.kind === "cite" && !out.some((x) => x.source === p.source && x.page === p.page)) {
          out.push({ source: p.source, page: p.page, claim: p.claim });
        }
      }
    }
  }
  return out;
}

/** The answer as text to paste elsewhere: citations kept, markup dropped. */
export function plainAnswer(answer: string): string {
  return answer
    .replace(/\[([^\]\n]+)\]\((\/[^\s)]*)\)/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/^#{1,4}\s+/gm, "")
    .trim();
}
