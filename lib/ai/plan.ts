// lib/ai/plan.ts
// The decision layer: what a request may answer without a model, and exactly
// what prompt a model gets when one is needed. PURE — no I/O, no `server-only`.
//
// Split out of router.ts on purpose. `deterministicAnswer` is the single most
// cost-relevant decision the system makes and `buildGeneration` is where the
// token bill is set, so scripts/ai-benchmark.ts and the unit tests measure
// THESE functions rather than a re-implementation that could drift from them.

import type { ModelMessage } from "ai";
import { buildContext, type CompactWork } from "./context";
import type { compressConversation } from "./conversation";
import { CONFIDENT, type IntentResult } from "./intent";
import { modelIdFor, resolveTier, thinkingBudgetFor } from "./models";
import { INJECTION_NOTICE, buildSystemPrompt, type PromptOrg } from "./prompts";
import * as T from "./templates";
import type { RetrievedPassage } from "./citations";
import {
  EVIDENCE_LIMITS,
  contextCeilingFor,
  type RetrievalMode,
  type RetrievedEvidence,
} from "./evidence";
import type { AIIntent, ResultKind, SearchResult } from "./response";
import {
  MAX_CONTEXT_TOKENS,
  MAX_EVIDENCE_TOKENS,
  MAX_OUTPUT_TOKENS,
  SEARCH_FORMAT_OUTPUT_TOKENS,
  estimateTokens,
} from "./token-budget";

/** Everything one retrieval step produced, plus what it cost. */
export interface RetrievalOutcome {
  /** Cards for the UI. */
  results: SearchResult[];
  /** The same items, reduced to what a model needs to talk about them. */
  works: CompactWork[];
  /** Page-level evidence, ranked. Empty unless the intent needed it. */
  passages: RetrievedPassage[];
  /**
   * The same passages with their provenance (record type + id, match type).
   * Set by `retrieveEvidence`; absent on the legacy paths that only ever had
   * a title and a page. Citations are built from THIS when it is present, so
   * a source can be saved and verified by identity rather than by title text.
   */
  evidence?: RetrievedEvidence[];
  /** Library facts already resolved to display strings. */
  facts: string[];
  /** The directory page a discovery intent resolved to (author or subject). */
  hub?: { kind: "author" | "subject"; name: string; url: string; count: number };
  /**
   * The one work the question NAMED, resolved exactly (lib/ai/entity.ts) —
   * always `results[0]` when present. Absent when the question named no
   * work, or named one the catalogue does not hold; the template says which.
   */
  entity?: { slug: string; title: string; band: string; via: "title" | "isbn" };
  /** A finished reference, built from catalogue metadata — never by a model. */
  citation?: { title: string; reference: string; url: string; page?: number };
  /** Documents a comparison found no evidence in, by title. */
  missingDocuments?: string[];
  /**
   * Which of the pages the reader NAMED were found (lib/ai/page-target.ts).
   *
   * Present only on a page lookup, and it is what makes the refusal truthful:
   * a document can be indexed and still have no row for page 294, and "that
   * page has no text we can read" is a different thing to tell a reader from
   * "we have never read this document".
   */
  pageLookup?: {
    target: import("./page-target").PageTarget;
    found: number[];
    missing: number[];
    lastIndexedPage: number | null;
  };
  /** Rows the retrieval legs produced before fusion and diversity. */
  candidateCount?: number;
  /**
   * Pages the lexical leg read, matched on terms, and then refused as a book's
   * FURNITURE — a table of contents, a list of figures, a back-of-book index
   * (lib/ai/page-quality.ts).
   *
   * Recorded rather than merely discarded because the number is the only way
   * the filter is visible from outside. Measured across the 98-question
   * retrieval benchmark, furniture was 21% of all retrieved evidence and 54%
   * of the evidence for topic questions; a run where this falls back to zero
   * while those shares rise is the regression.
   */
  furnitureDropped?: number;
  /**
   * What the corpus-vocabulary spell-check made of the question
   * (lib/ai/spellcheck.ts). Present only when it proposed something — at any
   * band, including the ones it declined to apply, because an operator asking
   * "why did this refuse?" needs to see what was considered.
   */
  correction?: import("./spellcheck").QueryCorrection;
  /** False when the record has no embedded chunks — exact-text only. */
  semanticAvailable?: boolean;
  dbQueries: number;
  embeddingMs: number;
  retrievalMs: number;
  cacheHit: boolean;
  /** Set when the primary strategy failed and a degraded one answered. */
  fallback?: "keyword" | "no_embedding" | "cache" | "no_llm" | "error";
}

/** Which collections each search intent draws from. */
export const TYPES_FOR: Partial<Record<AIIntent, ResultKind[]>> = {
  book_search: ["book", "catalog"],
  thesis_search: ["research"],
  post_search: ["post"],
};

/**
 * Did the question name a page?
 *
 * Only reached for the two intents that are already ABOUT a document's
 * contents, so a page number here is always a page of something rather than an
 * edition or a year. Whether that something can be RESOLVED is the router's
 * question, not this one: "What is on page 42?" with no document in hand
 * designates nothing — page 42 of 1,916 books is 1,916 different pages — and
 * the honest answer is to ask which book, which is still a page lookup and
 * still must not be answered by searching the corpus for the word "page".
 * Keeping the predicate here identical to the router's branch is what stops
 * the two from disagreeing about which mode a request took.
 */
function namesAPage(intent: IntentResult): boolean {
  return Boolean(intent.pageTarget);
}

/**
 * How a question should be answered, decided before anything expensive runs.
 *
 * Pure and exported so the mode a request takes is a property of the QUESTION,
 * not of whichever branch of the router happened to run — the retrieval
 * benchmark drives this function directly.
 */
export function retrievalModeFor(intent: IntentResult): RetrievalMode {
  switch (intent.intent) {
    case "citation":
      return "citation";
    case "document_compare":
      return "multi_document";
    case "resource_summary":
      // "Summarize pages 175 to 185 of X" names its evidence. Summarising the
      // whole document instead answers a question nobody asked.
      return namesAPage(intent) ? "page_lookup" : "summary";
    case "pdf_question":
      // A page the reader named is fetched by number (lib/ai/page-target.ts);
      // otherwise a question asked from a resource page — or one that names
      // its source — is answered from THAT document.
      if (namesAPage(intent)) return "page_lookup";
      return intent.slug || intent.parsed?.scopeTitle ? "scoped" : "hybrid";
    case "general_knowledge":
      // The catch-all retrieves across the collection before concluding the
      // library has nothing (lib/ai/router.ts). The mode has to say so, or the
      // evidence it retrieved gets a zero-token budget in `buildGeneration`.
      return "hybrid";
    default:
      return "lookup";
  }
}

/** What the deterministic stage decided, before any model is considered. */
export interface Plan {
  intent: IntentResult;
  retrieval: RetrievalOutcome;
  /** The retrieval mode this request took — drives the evidence budget. */
  mode?: RetrievalMode;
  /** Compressed history — computed once and reused by the generation stage. */
  compressed: ReturnType<typeof compressConversation>;
  /** A complete answer, when no model is needed. */
  answer?: string;
  /** Facts to hand the model when one IS needed. */
  facts: string[];
  injection: boolean;
}

/** Output room for a Khmer answer of the same length as an English one. */
export const KHMER_OUTPUT_FACTOR = 2;

/** How many times the nominal thinking budget the output cap leaves room for. */
export const THINKING_HEADROOM = 2;

/** Title-match bands that mean "this IS the work", not "this starts like it". */
const EXACT_BANDS: ReadonlySet<string> = new Set(["exact", "normalized", "edition"]);

export const EMPTY_RETRIEVAL: RetrievalOutcome = {
  results: [], works: [], passages: [], facts: [],
  dbQueries: 0, embeddingMs: 0, retrievalMs: 0, cacheHit: false,
};

/**
 * Can this request be answered without a model?
 *
 * PURE, and exported, because it is the single most cost-relevant decision the
 * system makes: `scripts/ai-benchmark.ts` measures the real function rather
 * than a re-implementation of it, so the benchmark cannot drift from the
 * behaviour it reports on.
 *
 * Returns the finished answer, or undefined when a model is required.
 */
export function deterministicAnswer(
  intent: IntentResult,
  retrieval: RetrievalOutcome,
  facts: readonly string[],
): string | undefined {
  const locale = intent.locale;
  if (intent.smalltalk) return T.greeting(locale);

  // A page the reader NAMED and we could not open is a complete answer, and it
  // is answered HERE rather than by the model for the same reason a citation
  // is: the three ways a page lookup can fail are facts about the database
  // (lib/ai/templates.ts), and a model asked to phrase one can only make it
  // vaguer. `facts[0]` is the sentence the router already resolved.
  //
  // The condition is "named a page and found none of it", not "found nothing":
  // a lookup that found SOME of a range still has evidence to answer from.
  if (intent.pageTarget && retrieval.passages.length === 0 && facts[0]) return facts[0];

  switch (intent.intent) {
    case "unsupported":
      return T.academicDecline(locale);

    case "faq":
      // A confident topic match plus a real published fact is a complete
      // answer; anything less goes to the model with the facts attached.
      return intent.confidence >= 0.9 && facts[0] ? T.factAnswer(facts[0], intent.factLink, locale) : undefined;

    case "book_search":
    case "thesis_search":
    case "post_search": {
      // Search is retrieval-first: when the catalogue answered, the CARDS are
      // the answer and a generated sentence adds cost, not information (§14).
      if (intent.confidence < CONFIDENT) return undefined;
      // A question that NAMED a work is answered about that work: "yes, we
      // have it" when it resolved, an honest "not under that title" when it
      // did not — never "I found 5 books related to …" for an exact title.
      // A topic search whose words happen to be a title ("educational
      // psychology") keeps the neutral sentence unless the match is exact.
      const exactEnough = retrieval.entity && (intent.parsed?.exactEntityRequired || EXACT_BANDS.has(retrieval.entity.band));
      if (exactEnough && retrieval.results[0]) {
        return T.exactWorkFound(retrieval.results[0], retrieval.results.length, locale);
      }
      const named = intent.parsed?.exactEntityRequired ? intent.parsed.titleCandidates[0] ?? intent.query : undefined;
      if (named) return T.noExactWork(named, retrieval.results.length, locale);
      return retrieval.results.length
        ? T.foundResults(retrieval.results, intent.query, locale)
        : T.noResults(intent.query, locale);
    }

    case "book_detail":
      return retrieval.results.length
        ? T.bookDetail(retrieval.results[0], retrieval.works[0]?.summary, locale)
        : undefined;

    case "related_books":
      return T.relatedLead(retrieval.results.length, locale);

    case "author_search":
      // A resolved person is a complete answer: the hub sentence plus cards.
      // No person matched → retrieval kept a work only when the question
      // named its title ("who wrote X"), so a lone card is that work's byline.
      if (retrieval.hub) return T.hubLead(retrieval.hub, retrieval.results.length, locale);
      return retrieval.results[0]
        ? T.writtenBy(retrieval.results[0], locale)
        : T.noAuthor(intent.query, locale);

    case "learning_path":
      // The curriculum's own order is the answer, and the cards carry it.
      if (!retrieval.results.length) return T.noLearningPaths(locale);
      // A `hub` here means nothing matched, so the set itself is described
      // rather than one path being presented as the answer. `paths-all` means
      // the reader named no subject and was asking for the list.
      if (retrieval.hub) {
        return retrieval.hub.name === "paths-all"
          ? T.learningPathList(retrieval.hub.count, locale)
          : T.learningPathOverview(retrieval.hub.count, locale);
      }
      return T.learningPathLead(retrieval.results[0], retrieval.results.length, facts[0], locale);

    case "subject_search":
      if (retrieval.hub) return T.hubLead(retrieval.hub, retrieval.results.length, locale);
      if (facts[0]) return T.subjectOverview(facts[0], locale);
      return retrieval.results.length
        ? T.foundResults(retrieval.results, intent.query, locale)
        : T.noSubject(intent.query, locale);

    case "pdf_question":
      // No evidence means no grounded answer is possible. Say so rather than
      // letting the model improvise one (§23).
      return retrieval.passages.length === 0 ? T.noEvidence(locale) : undefined;

    case "citation":
      // Assembled by lib/citations from the record's own fields. A model here
      // would spend tokens to produce a reference nobody could verify.
      return retrieval.citation
        ? T.citationAnswer(
            retrieval.citation.title,
            retrieval.citation.reference,
            retrieval.citation.url,
            locale,
            retrieval.citation.page,
          )
        : T.noResults(intent.query, locale);

    case "resource_summary":
      // A summary of text we do not have is the most confident-sounding
      // fiction this system could produce. When the document has no indexed
      // pages the catalogue record is the honest answer, clearly labelled.
      if (retrieval.passages.length === 0) {
        return retrieval.results[0]
          ? T.summaryFromMetadata(retrieval.results[0], retrieval.works[0]?.summary, locale)
          : T.insufficientText(undefined, locale);
      }
      return undefined;

    case "document_compare":
      // Nothing from either document — comparing them would be invention.
      return retrieval.passages.length === 0 ? T.insufficientText(undefined, locale) : undefined;

    default:
      return undefined;
  }
}

export interface GenerationInput {
  system: string;
  messages: ModelMessage[];
  maxOutputTokens: number;
  model: string;
  thinkingBudget: number;
}

export function buildGeneration(p: Plan, org: PromptOrg): GenerationInput {
  const { intent, compressed } = p;

  const system = buildSystemPrompt({
    org,
    intent: intent.intent,
    locale: intent.locale,
    verbosity: intent.verbosity,
    hasEvidence: p.retrieval.passages.length > 0,
  });

  // The evidence budget is a property of the MODE, not a constant: a
  // comparison legitimately needs two documents' passages where a lookup needs
  // none. Both are bounded, and the ceiling rises only as far as the mode's
  // own evidence allowance (lib/ai/evidence.ts).
  const mode = p.mode ?? "hybrid";
  const evidenceBudget = EVIDENCE_LIMITS[mode].budgetTokens || MAX_EVIDENCE_TOKENS;
  const ceiling = contextCeilingFor(mode, MAX_CONTEXT_TOKENS);

  const ctx = buildContext({
    query: intent.query,
    works: p.retrieval.works,
    // Comparison passages are labelled by document so the model can tell the
    // two apart; without it "the second book says" has nothing behind it.
    passages: p.retrieval.passages.map((x) => ({
      title: (x as RetrievedEvidence).documentLabel ?? x.title,
      author: x.author,
      page: x.page,
      pageEnd: (x as RetrievedEvidence).pageEnd,
      text: x.text,
    })),
    facts: p.facts,
    fillBudget: true,
    budget: Math.min(evidenceBudget, ceiling - estimateTokens(system) - compressed.overheadTokens - 120),
  });

  const messages: ModelMessage[] = [];
  if (compressed.summary) messages.push({ role: "user", content: compressed.summary });
  for (const h of compressed.history) {
    messages.push({ role: h.role === "model" ? "assistant" : "user", content: h.text });
  }
  // Evidence and question in one user turn, evidence first: the fence is what
  // marks everything above the question as untrusted reference material.
  const questionBlock = [
    ctx.block,
    p.injection ? INJECTION_NOTICE : "",
    `QUESTION: ${compressed.current}`,
  ].filter(Boolean).join("\n\n");
  messages.push({ role: "user", content: questionBlock });

  const tier = resolveTier({
    intent: intent.intent,
    verbosity: intent.verbosity,
    confidence: intent.confidence,
    evidenceCount: p.retrieval.passages.length,
    deterministic: false,
  });
  const model = modelIdFor(tier) ?? modelIdFor("fast")!;

  const isFormatting = intent.intent.endsWith("_search");
  const thinkingBudget = thinkingBudgetFor(tier);
  // Khmer costs about twice the tokens per character (token-budget.ts), so one
  // cap for both languages cut Khmer answers at roughly half the length.
  const textBudget = Math.round(
    (isFormatting ? SEARCH_FORMAT_OUTPUT_TOKENS : MAX_OUTPUT_TOKENS[intent.verbosity]) *
      (intent.locale === "km" ? KHMER_OUTPUT_FACTOR : 1),
  );
  return {
    system,
    messages,
    model,
    thinkingBudget,
    // Gemini counts its thinking tokens AGAINST maxOutputTokens. On the
    // reasoning tier (every evidence question with three or more passages)
    // a 512-token thinking budget inside a 350-token output cap left ~10
    // tokens for the answer: measured live, "What is action research?" came
    // back as 75 characters ending mid-sentence with finishReason=length
    // and usage {textTokens: 10, reasoningTokens: 336}. The mock never sees
    // this. The text budget is the reader's; thinking is paid on top — and
    // paid TWICE over, because gemini-3.5-flash treats the budget as a
    // guide rather than a cap (a fourth live run still cut two answers at
    // text + 1× budget). A cap on the answer is what this is; the thinking
    // headroom is not a target the model spends up to.
    maxOutputTokens: textBudget + THINKING_HEADROOM * thinkingBudget,
  };
}
