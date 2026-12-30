// lib/ai/ask-scope.ts
// "This book" or "Whole library": the reader's own choice of where an answer
// may come from. Pure.
//
// The assistant used to infer this from the wording alone. "What is formative
// assessment?" asked from a book page fell to whichever keyword table matched
// first, so a reader standing inside a book could be handed a list of other
// books, an answer from general knowledge, or the thesis shelf because the
// topic was "action research". With "This book" selected the reader has
// already said where to look, and a question about a subject is a question
// about that subject IN THE BOOK.

import type { IntentResult } from "./intent";
import type { AIIntent, SearchResult, Source } from "./response";

export type AskScope = "record" | "library";

export function parseAskScope(value: unknown): AskScope | undefined {
  return value === "record" || value === "library" ? value : undefined;
}

/** Words that name the library itself, whatever the reader is looking at. */
const ABOUT_THE_LIBRARY =
  /\b(?:library|librarian|librarians|ptec|website|opening hours?|e-?library)\b|បណ្ណាល័យ|បណ្ណារក្ស|វ\.គ\.ភ|គេហទំព័រ/iu;
/** A request for other works: a verb of finding, or a plural collection noun. */
const ASKS_FOR_WORKS =
  /\b(?:find|search|look(?:ing)? for|show me|recommend|suggest|do you have|is there|are there|any|other|more)\b[^?.!]{0,60}\b(?:e-?books?|books|theses|thesis|articles|journals|titles|learning paths?)\b|\bbooks\s+(?:about|on|by|like)\b|(?:រក|ស្វែងរក|ណែនាំ|មាន)\s*(?:សៀវភៅ|សារណា|អត្ថបទ)(?!នេះ)|សៀវភៅ(?:ផ្សេង|ដទៃ|អំពី|ស្តីពី)/iu;

/** Intents that already answer from the record in hand, or decline on purpose. */
const KEEPS_ITS_ANSWER: ReadonlySet<AIIntent> = new Set<AIIntent>([
  "unsupported",
  "pdf_question",
  "resource_summary",
  "book_detail",
  "related_books",
  "citation",
  "document_compare",
]);

/** Library facts whose trigger words are also ordinary subject matter. */
const AMBIGUOUS_FACTS: ReadonlySet<string> = new Set(["rules", "mission", "vision", "values", "history", "services", "collection", "hours"]);

/**
 * With "This book" chosen, send a subject question to the book's own pages.
 *
 * Only ever narrows: a question about the library (its hours, how to borrow)
 * or a request for other works keeps the answer it already had.
 */
export function applyAskScope(intent: IntentResult, question: string, scope: AskScope | undefined): IntentResult {
  if (scope !== "record" || !intent.slug || intent.smalltalk) return intent;
  if (KEEPS_ITS_ANSWER.has(intent.intent)) return intent;
  if (ABOUT_THE_LIBRARY.test(question) || ASKS_FOR_WORKS.test(question)) return intent;
  // "How do I borrow it?" is about the desk; "What are the rules of a good
  // discussion?" is about the book, though both match a fact table.
  if (intent.intent === "faq" && !AMBIGUOUS_FACTS.has(intent.topic ?? "")) return intent;
  // An ISBN or a quoted title names a different work.
  if (intent.parsed?.exactEntityRequired) return intent;
  return { ...intent, intent: "pdf_question", confidence: 0.7, topic: undefined };
}

/**
 * "Which chapter covers assessment?" is answered by the table of contents,
 * which is the one kind of page evidence retrieval refuses on purpose
 * (lib/ai/page-quality.ts: a contents page names every topic and claims
 * nothing). For this one shape of question it is the right page.
 */
const OUTLINE =
  /\b(?:which|what)\s+(?:chapters?|sections?|parts?|units?|lessons?)\b|\b(?:table of contents|contents page|list (?:of )?(?:the )?chapters|how many chapters|chapter (?:list|titles|headings))\b|\bhow is (?:this|the) (?:book|thesis|document) (?:organi[sz]ed|structured)\b|(?:ជំពូក|មេរៀន|ផ្នែក)(?:ណា|អ្វី|ប៉ុន្មាន|ទីប៉ុន្មាន)|មាតិកា|តារាងមាតិកា/iu;

export function asksForOutline(question: string): boolean {
  return OUTLINE.test(question);
}

const OUTLINE_VERBS =
  /^\s*(?:of (?:this|the) (?:book|thesis|document)\s+)?(?:does|do|is|are|can i (?:find|read)|should i read|covers?|discuss(?:es)?|explains?|talks? about|deals? with|is about|about|on|for|និយាយ|អំពី|ពន្យល់|គ្របដណ្តប់|ស្តីពី)+\s*(?:about|with|on|to learn about|អំពី|ពី)?\s*/iu;

/** What an outline question is about: "assessment" in "Which chapter covers assessment?". */
export function outlineTopic(question: string): string {
  let topic = question.replace(OUTLINE, " ").replace(/^\s*តើ/u, "").replace(/[?？។៕!.]+\s*$/u, "").trim();
  for (let previous = ""; previous !== topic; ) {
    previous = topic;
    topic = topic.replace(OUTLINE_VERBS, "").trim();
  }
  return topic.length >= 3 ? topic : "";
}

/** Where an answer came from, in the words the reader is shown. */
export type Provenance =
  /** Cited pages. */
  | "pages"
  /** The catalogue record of one work: its title, author and description. */
  | "record"
  /** Hours, address, rules: what the library publishes about itself. */
  | "library_info"
  /** A list of works, authors, subjects or learning paths. */
  | "catalogue"
  /** The pages were searched and do not answer it. */
  | "not_found"
  /** Pages were read, but no claim kept a verifiable page. */
  | "uncited"
  /** A model answer with nothing from the library behind it. */
  | "general";

export interface ProvenanceFacts {
  intent: AIIntent;
  smalltalk?: boolean;
  /** Citations that survived grounding. */
  sources: readonly Source[];
  results: readonly SearchResult[];
  /** Passages that were offered to the model. */
  passageCount: number;
  /** The answer opened with the no-evidence sentence the prompt prescribes. */
  declared: boolean;
  /** The reader named pages, and none of them has text. */
  pagesMissing: boolean;
  /** A finished reference was assembled from the record. */
  hasCitation: boolean;
  hasFacts: boolean;
}

/**
 * Read from what retrieval and grounding REPORTED, never from the prose, for
 * the same reason `trace.answerClass` is: a refusal phrased a new way is
 * otherwise shown as an ordinary answer.
 */
export function provenanceOf(f: ProvenanceFacts): Provenance | undefined {
  if (f.smalltalk || f.intent === "unsupported") return undefined;
  if (f.pagesMissing) return "not_found";
  if (f.declared) return "not_found";
  if (f.sources.length) return "pages";
  switch (f.intent) {
    case "faq":
    case "general_library_question":
      return f.hasFacts ? "library_info" : "general";
    case "citation":
      return f.hasCitation ? "record" : "not_found";
    case "book_detail":
      return f.results.length ? "record" : "not_found";
    case "resource_summary":
      if (f.passageCount) return "uncited";
      return f.results.length ? "record" : "not_found";
    case "pdf_question":
    case "document_compare":
      return f.passageCount ? "uncited" : "not_found";
    case "general_knowledge":
      return f.passageCount ? "uncited" : "general";
    default:
      return f.results.length || f.hasFacts ? "catalogue" : "not_found";
  }
}
