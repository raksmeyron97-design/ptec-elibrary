// lib/catalogs/contents.ts
//
// A catalogue description that is really a table of contents, read as one.
// Pure.
//
// Many Physical Library descriptions (MARC 520) are the book's contents page
// pasted in: "ជំពូកទី ១ : …" one per line, or a whole English contents run
// together with no line breaks at all ("Contents:1. Introduction1.1 Computer
// Graphics…"). Printed as prose neither can be scanned. This finds the
// chapters so the page can list them.
//
// It never guesses. The chapters must be numbered 1, 2, 3 … with none missing,
// there must be at least three, and a numbered list with no "Chapter" word
// counts only after a "Contents" heading. Anything else answers null and the
// description is shown as it always was. No text is dropped: whatever is not a
// chapter comes back in `summary`.

export type ContentsSection = { number: string; title: string; children: string[] };
export type ContentsChapter = { title: string; sections: ContentsSection[] };
export type ContentsAppendix = { label: string; title: string };
export type BookContents = {
  /** The description's own prose, before (or after) the list. May be empty. */
  summary: string;
  /** "Introduction : …" standing before chapter 1. */
  intro: { label: string; title: string } | null;
  chapters: ContentsChapter[];
  appendices: ContentsAppendix[];
};

const MIN_CHAPTERS = 3;
/** Longer than any chapter title; a "title" past this swallowed prose. */
const MAX_TITLE = 200;

// Khmer text is typed with zero-width spaces, which \s does not match.
const S = "[\\s\\u200b]*";
const DIGITS = "([0-9០-៩]{1,3})";
const SEP = "[:៖.\\-–—]?";
const CHAPTER_LINE = new RegExp(`^${S}(?:ជំពូក${S}(?:ទី)?|មេរៀន${S}(?:ទី)?|Chapter\\b|Unit\\b|Lesson\\b)${S}${DIGITS}(?![0-9០-៩])${S}${SEP}${S}(.+)$`, "iu");
const INTRO_LINE = new RegExp(`^${S}(សេចក្តី\\u200b?ផ្តើម|សេចក្ដី\\u200b?ផ្ដើម|អារម្ភកថា|Introduction|Preface|Foreword)${S}[:៖]${S}(.+)$`, "iu");
const CONTENTS_HEADING = /(?:Table of Contents|\bContents|មាតិកា)\s*[:៖]?\s*(?=[1១]\s*[.)]\s*\S)/u;
const APPENDIX = /Appendix\s+([0-9]+(?:-[0-9]+)?|[A-Z](?![A-Za-z]))[.:]?\s*/g;

const toNumber = (s: string) => Number(s.replace(/[០-៩]/g, (d) => String(d.charCodeAt(0) - 0x17e0)));
/** Zero-width spaces inside a title are kept: they are where Khmer may wrap. */
const tidy = (s: string) => s.replace(/^[\s\u200b]+|[\s\u200b]+$/g, "").replace(/\s+/g, " ");

/** "in the course.This text" — a sentence break lost when the text was pasted. */
export function restoreSentenceSpaces(s: string): string {
  return s.replace(/(\p{Ll}{2}[.!?])(?=\p{Lu}\p{Ll})/gu, "$1 ");
}

export function parseBookContents(raw: string | null | undefined): BookContents | null {
  const text = (raw ?? "").replace(/\r\n?/g, "\n").trim();
  if (!text) return null;
  const found = byChapterLines(text) ?? byContentsHeading(text);
  if (!found || found.chapters.length < MIN_CHAPTERS) return null;
  const titles = [
    ...found.chapters.flatMap((c) => [c.title, ...c.sections.flatMap((s) => [s.title, ...s.children])]),
    ...found.appendices.map((a) => a.title),
  ];
  return titles.every((t) => t.length > 0 && t.length <= MAX_TITLE) ? found : null;
}

/** "Chapter 1: …", one to a line, in either language. */
function byChapterLines(text: string): BookContents | null {
  const chapters: ContentsChapter[] = [];
  const rest: string[] = [];
  let intro: BookContents["intro"] = null;
  for (const line of text.split("\n")) {
    const chapter = line.match(CHAPTER_LINE);
    if (chapter) {
      if (toNumber(chapter[1]) !== chapters.length + 1) return null;
      chapters.push({ title: tidy(chapter[2]), sections: [] });
      continue;
    }
    const opening: RegExpMatchArray | null = chapters.length === 0 && !intro ? line.match(INTRO_LINE) : null;
    if (opening) intro = { label: tidy(opening[1]), title: tidy(opening[2]) };
    else rest.push(line);
  }
  return chapters.length > 0 ? { summary: rest.join("\n").trim(), intro, chapters, appendices: [] } : null;
}

/** "Contents: 1. … 1.1 … 2. …", with or without line breaks. */
function byContentsHeading(text: string): BookContents | null {
  const heading = text.match(CONTENTS_HEADING);
  if (!heading || heading.index === undefined) return null;
  let body = text.slice(heading.index + heading[0].length);

  const marks = [...body.matchAll(APPENDIX)];
  const appendices = marks.map((m, i) => ({
    label: m[1],
    title: tidy(body.slice(m.index + m[0].length, marks[i + 1]?.index ?? body.length)),
  }));
  if (marks.length > 0) body = body.slice(0, marks[0].index);

  const chapters: ContentsChapter[] = [];
  // The heading just met is listed at once, so the numbers that may come next
  // are known; its title is filled in when the next heading is found.
  let setTitle: (title: string) => void = () => {};
  let from = 0;
  for (;;) {
    // Only the numbers that may come next are looked for, so "2019" or "3D"
    // inside a title is never taken for a heading.
    const c = chapters.length;
    const chapter = chapters[c - 1];
    const s = chapter?.sections.length ?? 0;
    const section = chapter?.sections[s - 1];
    const k = section?.children.length ?? 0;
    const next = [
      { at: find(body, `${c + 1}[.)]\\s*(?=[^\\s0-9])`, from), kind: "chapter" as const },
      ...(chapter ? [{ at: find(body, `${c}\\.${s + 1}\\.?\\s+`, from), kind: "section" as const }] : []),
      ...(section ? [{ at: find(body, `${c}\\.${s}\\.${k + 1}\\.?\\s+`, from), kind: "child" as const }] : []),
    ].reduce<{ at: Span; kind: "chapter" | "section" | "child" } | null>(
      (first, n) => (n.at && (!first || n.at.start < first.at.start) ? { at: n.at, kind: n.kind } : first),
      null,
    );

    setTitle(tidy(body.slice(from, next?.at.start ?? body.length)));
    if (!next) break;
    from = next.at.end;
    if (next.kind === "chapter") {
      const added: ContentsChapter = { title: "", sections: [] };
      chapters.push(added);
      setTitle = (title) => (added.title = title);
    } else if (next.kind === "section") {
      const added: ContentsSection = { number: `${c}.${s + 1}`, title: "", children: [] };
      chapter.sections.push(added);
      setTitle = (title) => (added.title = title);
    } else {
      section.children.push("");
      setTitle = (title) => (section.children[k] = title);
    }
  }
  return { summary: restoreSentenceSpaces(text.slice(0, heading.index)).trim(), intro: null, chapters, appendices };
}

type Span = { start: number; end: number };

function find(body: string, pattern: string, from: number): Span | null {
  const re = new RegExp(`(?<![0-9.])${pattern}`, "gu");
  re.lastIndex = from;
  const m = re.exec(body);
  return m ? { start: m.index, end: m.index + m[0].length } : null;
}
