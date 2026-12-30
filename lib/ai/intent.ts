// lib/ai/intent.ts
// Deterministic intent classification, language detection, verbosity
// detection and query normalization. Pure — no I/O, no model call.
//
// The whole point of this module is that a large majority of library questions
// are answerable without ever asking an LLM what the user meant. Using a model
// to classify "តើបណ្ណាល័យបើកម៉ោងប៉ុន្មាន?" costs a full round-trip to learn
// something a keyword table knows for free (audit §4.4).
//
// It is written to be *conservative*: when the signals are weak the result is
// a low-confidence guess that the router is free to escalate, rather than a
// confident wrong branch.

import type { AIIntent, AILocale, Verbosity } from "./response";
import type { LibraryInfoTopic } from "@/lib/library-info";
import { CONCEPT_FRAMES, detectFrame, parseQuery, type AiQuery } from "./query";
import { parsePageTarget, stripPageTarget, type PageTarget } from "./page-target";

export interface IntentResult {
  intent: AIIntent;
  /** 0–1. The router only takes zero-LLM shortcuts at >= CONFIDENT. */
  confidence: number;
  locale: AILocale;
  verbosity: Verbosity;
  /** Set for `faq` — which library fact was asked for. */
  topic?: LibraryInfoTopic;
  /** Page path carrying the full detail of that fact. Filled by retrieval. */
  factLink?: string;
  /** The topical part of the question, with search verbs stripped. */
  query: string;
  /** Resource slug carried in from the page the user is on, when relevant. */
  slug?: string;
  /** Which collection that slug belongs to. Retrieval cannot scope without it. */
  slugType?: "book" | "research" | "publication";
  /** For `document_compare`: the works the question named, in order. */
  compareTargets?: string[];
  /** Page number the user explicitly referenced ("p. 42", "ទំព័រ ៤២"). */
  page?: number;
  /**
   * The page or page RANGE the question named (lib/ai/page-target.ts).
   *
   * `page` above is the first page of it, kept because the citation intent
   * already speaks that shape. This is the field retrieval reads: a page
   * reference is identity, and a range is a different request from its first
   * page.
   */
  pageTarget?: PageTarget;
  /** True for greetings / thanks — answered from a template, never a model. */
  smalltalk?: boolean;
  /**
   * The structured reading of the question (lib/ai/query.ts): its frame, the
   * topic with the frame removed, and the titles/authors/ISBNs it names.
   * Retrieval reads the entity candidates; the trace records the rest.
   */
  parsed?: AiQuery;
}

/** Confidence at or above which the router may skip the LLM entirely. */
export const CONFIDENT = 0.7;

// ── Language ──────────────────────────────────────────────────────────────────
const KHMER_CHAR = /[ក-៿᧠-᧿]/;

/**
 * Khmer if the text contains any meaningful amount of Khmer script. Mixed
 * queries ("រកសៀវភៅអំពី psychology") are Khmer — the user is writing Khmer and
 * expects a Khmer reply, even though the topic term is English.
 */
export function detectLanguage(text: string): AILocale {
  let khmer = 0;
  let letters = 0;
  for (const ch of text) {
    if (KHMER_CHAR.test(ch)) khmer++;
    if (/[\p{L}]/u.test(ch)) letters++;
  }
  if (letters === 0) return "en";
  return khmer / letters >= 0.15 ? "km" : "en";
}

// ── Verbosity ─────────────────────────────────────────────────────────────────
const DETAILED = [
  "in detail", "detailed", "explain deeply", "deep dive", "step by step",
  "step-by-step", "elaborate", "comprehensive", "thoroughly", "compare",
  "summarize the whole", "summarise the whole", "full summary", "at length",
  "លម្អិត", "ពន្យល់ឱ្យច្បាស់", "ជាជំហានៗ", "ប្រៀបធៀប", "លំអិត", "ឱ្យបានលម្អិត",
];
const BRIEF = [
  "briefly", "in short", "one sentence", "short answer", "tl;dr", "quickly",
  "just tell me", "សង្ខេប", "ខ្លីៗ", "ដោយសង្ខេប",
];

export function detectVerbosity(text: string): Verbosity {
  const t = text.toLowerCase();
  if (DETAILED.some((k) => t.includes(k))) return "detailed";
  if (BRIEF.some((k) => t.includes(k))) return "brief";
  return "normal";
}

// ── Normalization ─────────────────────────────────────────────────────────────
/**
 * Canonical form used for cache keys and embeddings. Collapses whitespace,
 * lowercases (Khmer is caseless, so this is a no-op there), and drops trailing
 * punctuation — so "Psychology books?" and "psychology books" share one
 * embedding and one cache entry.
 */
export function normalizeQuery(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[?!.,;:៕។៖]+\s*$/u, "")
    .replace(/\s+/g, " ")
    .trim();
}

// ── Keyword tables ────────────────────────────────────────────────────────────
// Each entry is matched with `includes` against the lowercased text, so Khmer
// substrings work without a word segmenter.

const FAQ_TOPICS: Array<[LibraryInfoTopic, string[]]> = [
  ["hours", ["opening hour", "open hour", "closing time", "what time", "when do you open",
    "when does the library open", "when is the library open", "business hours", "office hours",
    "open on", "schedule", "timing",
    "ម៉ោងបើក", "បើកម៉ោង", "បិទម៉ោង", "ម៉ោងធ្វើការ", "ម៉ោងបម្រើ", "ពេលវេលាបើក"]],
  // "where is the PTEC library located" has the institution's name between
  // "the" and "library", and neither "library located" nor "located" was in
  // the table — measured, it fell through to the model with no fact attached.
  ["location", ["where is the library", "where is the ptec library", "where is ptec library",
    "library located", "library situated", "where are you located", "your address", "the address",
    "how do i get to", "directions to", "which building", "what floor",
    "ទីតាំង", "នៅឯណា", "នៅកន្លែងណា", "អាសយដ្ឋាន", "ស្ថិតនៅ"]],
  ["contact", ["contact", "phone number", "telephone", "email address", "reach you",
    "get in touch", "call the library",
    "ទំនាក់ទំនង", "លេខទូរស័ព្ទ", "អ៊ីមែល", "ទូរស័ព្ទ"]],
  ["borrowing", ["borrow", "check out a book", "loan period", "how many books can i",
    "renew", "due date", "return a book", "overdue",
    "ខ្ចី", "សងសៀវភៅ", "រយៈពេលខ្ចី", "ខ្ចីបាន"]],
  ["rules", ["library rules", "regulations", "code of conduct", "am i allowed",
    "can i eat", "can i drink", "penalty", "fine for", "prohibited",
    "ច្បាប់", "វិន័យ", "បទបញ្ជា", "ពិន័យ", "ហាមឃាត់"]],
  ["membership", ["membership", "member card", "library card", "how do i join",
    "become a member", "becoming a member", "join the library", "how to join",
    "register as a member", "sign up for the library", "register at the library",
    "សមាជិក", "ប័ណ្ណសមាជិក", "ចុះឈ្មោះ"]],
  ["collection", ["how many books do you have", "size of the collection", "the collection",
    "what languages", "dewey", "ddc", "how many titles", "how many copies",
    "បណ្ដុំឯកសារ", "ចំនួនសៀវភៅ", "មានសៀវភៅប៉ុន្មាន", "ភាសាអ្វីខ្លះ"]],
  // "printing" on its own is too broad — it matched "who invented the printing
  // press", which is a general-knowledge question, not a services question.
  ["services", ["what services", "services do you offer", "study room", "meeting room",
    "reading space", "printing service", "can i print",
    "សេវាកម្ម", "សេវា", "បន្ទប់អាន", "បន្ទប់ប្រជុំ"]],
  ["mission", ["mission", "បេសកកម្ម"]],
  ["vision", ["vision", "ចក្ខុវិស័យ"]],
  ["values", ["core values", "your values", "គុណតម្លៃ"]],
  ["history", ["history of the library", "when was the library", "when was it founded",
    "established in", "ប្រវត្តិ", "បង្កើតឡើងនៅ", "កកើតឡើង"]],
  // Deliberately NOT "about the library" — that phrase also appears in
  // "any news about the library?", which is a post search, not an identity
  // question. The entries here all name the library as the subject.
  ["about", ["about ptec library", "who are you", "what is this library",
    "tell me about the library", "អំពីបណ្ណាល័យ", "តើអ្នកជានរណា", "បណ្ណាល័យនេះជា"]],
];

const BOOK_WORDS = ["book", "books", "ebook", "e-book", "textbook", "novel", "title", "read",
  "សៀវភៅ", "អានសៀវភៅ", "ចំណងជើង"];
const THESIS_WORDS = ["thesis", "theses", "dissertation", "action research", "research report",
  "graduation report", "capstone", "research paper",
  "សារណា", "និក្ខេបបទ", "ស្រាវជ្រាវ", "របាយការណ៍ស្រាវជ្រាវ", "ស្រាវជ្រាវប្រតិបត្តិ"];
const POST_WORDS = ["news", "announcement", "announcements", "blog", "event", "events",
  "what's new", "whats new", "latest post", "notice",
  "ព័ត៌មាន", "ដំណឹង", "សេចក្ដីជូនដំណឹង", "ព្រឹត្តិការណ៍", "អត្ថបទ", "ប្រកាស"];
const SEARCH_WORDS = ["find", "search", "look for", "looking for", "show me", "do you have",
  "any books", "recommend", "suggestion", "suggest", "i want to read", "list of",
  "រក", "ស្វែងរក", "ណែនាំ", "មានទេ", "ចង់អាន", "សុំ"];
const RELATED_WORDS = ["similar", "like this", "related to this", "more like", "same author",
  "same topic as", "others like",
  "ស្រដៀង", "ដូចគ្នា", "បែបនេះ", "ទាក់ទង"];
const DETAIL_WORDS = ["what is this book about", "what's this book about", "about this book",
  "tell me about this", "what this book is about", "what this is about",
  "សៀវភៅនេះនិយាយអំពីអ្វី", "សៀវភៅនេះអំពីអ្វី", "អំពីសៀវភៅនេះ"];
const PDF_WORDS = ["according to", "on page", "which page", "what page", "inside the book",
  "in the document", "does the book say", "does it say", "quote", "cite", "chapter",
  "ទំព័រ", "នៅក្នុងឯកសារ", "និយាយអំពី", "សរសេរថា", "ដកស្រង់"];
const LIBRARY_WORDS = ["library", "ptec", "catalog", "catalogue", "បណ្ណាល័យ", "វ.គ.ភ"];
/**
 * A GOAL, not a lookup.
 *
 * "Find books about action research" wants the shelf; "where do I start with
 * action research" wants the ORDER to read them in, which is exactly what the
 * published curriculum is. Production holds nine published learning paths over
 * 82 steps and the assistant could reach none of them — every one of these
 * phrasings was answered with a row of book covers.
 *
 * Kept to phrasings that ask about a route THROUGH the collection. A bare
 * topic is not one: "action research" stays a catalogue search, because
 * turning every subject into a curriculum recommendation is the failure mode
 * the other direction.
 */
const LEARNING_PATH_WORDS = [
  "learning path", "learning paths", "study plan", "study path", "curriculum",
  "where do i start", "where should i start", "how do i start",
  "what should i read first", "what should i study first", "read first",
  "how do i learn", "how can i learn", "i want to learn", "help me learn",
  "what comes next", "what should i learn next", "next step", "step by step guide",
  "guide me through", "path for", "roadmap",
  "កន្លងសិក្សា", "មាគ៌ាសិក្សា", "ផែនការសិក្សា", "កម្មវិធីសិក្សា", "ចាប់ផ្តើមពីណា",
  "ចាប់ផ្ដើមពីណា", "គួរអានអ្វីមុន", "ចង់រៀន", "របៀបរៀន", "ជំហានបន្ទាប់",
];
// A question answered ACROSS the collection's documents rather than from one.
//
// "Do you have books about sampling" wants the shelf; "what does the
// literature say about sampling" wants what the books on it actually say.
// Both used to reach `book_search`, so the second was answered with a list of
// covers — the cross-document evidence path existed, was tested, and was
// reachable by nothing. Kept narrow on purpose: the trigger is asking what the
// documents SAY, not naming a topic, because every catalogue search names one
// and converting those to retrieval would spend an embedding and a model call
// on questions a title match already answers.
// Entries are the VERB PHRASE without its article, because the determiner in
// front of it varies and an article is not what makes the question one:
// "what does the library's literature say about sampling" and "what does the
// literature say about sampling" are the same request.
// Entries pair a SOURCE noun with a CONTENT verb. Both halves matter: the noun
// is what makes the question about the collection rather than about one book,
// and the verb is what makes it a question about what those sources SAY rather
// than a request for the shelf.
//
// The verb side was originally just "say/show". That is one of several ways to
// ask the same thing, and the others all fell through to the catalogue search
// one table below — measured with scripts/ai-answer-benchmark.ts, all ten
// "Explain X as the library's books describe it" questions were answered with
// "I found 6 books related to …" and a row of covers, retrieving no page
// evidence at all. The verbs added here are the ones `CONTENT_VERBS` already
// lists for the same question asked while standing on a document.
const LITERATURE_WORDS = [
  "literature say", "literature says", "books say", "sources say",
  "authors say", "studies say", "research say", "research says",
  "research show", "research shows", "scholarship say",
  "literature describe", "literature describes", "literature discuss",
  "literature discusses", "literature explain", "literature explains",
  "books describe", "books discuss", "books cover", "books explain",
  "books define", "books teach", "sources describe", "sources discuss",
  "authors describe", "authors discuss", "studies show", "studies describe",
  "research describe", "research describes", "research explain",
  "according to the literature", "in the literature",
  "across the collection", "across the library", "across these books",
  // "What does the LIBRARY say about X" — the most natural way to ask what
  // the collection contains on a subject, and the one shape that was routed
  // to the institutional path instead. Rule 11 below sends anything merely
  // MENTIONING the library to `general_library_question`, which answers with
  // opening hours and a phone number; measured against production
  // (--suite km, 2026-09-17), "តើបណ្ណាល័យនិយាយអ្វីអំពីការវះកាត់បេះដូង?" —
  // what does the library say about heart surgery — landed there. Pairing the
  // institution noun with a CONTENT verb is what separates "what does the
  // library say about X" from "where is the library".
  "library say", "library says", "library describe", "library describes",
  "library discuss", "library discusses", "library cover", "library covers",
  "library explain", "library explains", "library tell",
  "បណ្ណាល័យនិយាយ", "បណ្ណាល័យបង្ហាញ", "បណ្ណាល័យពន្យល់", "បណ្ណាល័យមានអ្វី",
  "ឯកសារនិយាយ", "ការសិក្សាបង្ហាញ",
];
// A grounded summary of a document — distinct from `book_detail`, which
// describes a record from its catalogue metadata. "What is this book about"
// is answerable from the abstract; "summarize chapter 3" is not, and
// answering it without the text is how a plausible fiction gets written.
const SUMMARY_WORDS = ["summarize", "summarise", "summary of", "a summary",
  "main idea", "main ideas", "main points", "key points", "key takeaways",
  "what are the main", "overview of this", "gist of",
  "សង្ខេប", "សេចក្តីសង្ខេប", "គំនិតសំខាន់", "ចំណុចសំខាន់"];
// Two documents, one question. Checked before the single-document paths
// because "compare A and B" also matches every book word in both titles.
const COMPARE_WORDS = ["compare", "comparison between", "difference between",
  "differences between", "how do they differ", "versus", " vs ", " vs. ",
  "ប្រៀបធៀប", "ភាពខុសគ្នា", "ខុសគ្នាយ៉ាងណា"];
// A reference, not a discussion. Format names are the strongest signal;
// "quote"/"ដកស្រង់" deliberately stay with PDF questions, because quoting a
// passage is a document question and formatting a reference is not.
const CITATION_WORDS = ["cite this", "cite it", "how do i cite", "how to cite",
  "citation for", "citation of", "give me the citation", "reference for this",
  "in apa", "apa format", "apa 7", "mla format", "in mla", "chicago style",
  "bibtex", "endnote", "zotero", ".ris", "ris format", "harvard style",
  "ឯកសារយោង", "របៀបដកស្រង់សម្តី", "ទម្រង់ apa"];
// People and subjects are directory hubs (/authors, /subjects) with their own
// deterministic answers — a question naming one never needs a model.
const AUTHOR_WORDS = ["who wrote", "who is the author", "who are the authors", "written by",
  "authored by", "books by", "works by", "titles by", "publications by", "theses by",
  "thesis by", "papers by", "research by", "reports by", "studies by", "dissertation by",
  "author of", "authors of", "by the author",
  "អ្នកនិពន្ធ", "សរសេរដោយ", "និពន្ធដោយ", "តែងដោយ", "ស្នាដៃរបស់", "អ្នកណាសរសេរ"];
const SUBJECT_WORDS = ["what subjects", "which subjects", "subjects do you", "subjects are there",
  "list of subjects", "browse subjects", "all subjects", "by subject", "subject area",
  "what topics", "which topics", "topics do you", "list of topics", "what categories",
  "which categories", "categories do you", "in the subject", "under the subject", "in the category",
  "មុខវិជ្ជា", "ប្រធានបទអ្វីខ្លះ", "ប្រភេទសៀវភៅ", "តាមមុខវិជ្ជា", "តាមប្រធានបទ"];
// Greetings are matched on WORD boundaries, not as substrings: "hi" appears
// inside "this", "which" and "history", and a substring match sent every
// "what is this book about" down the smalltalk path.
const GREETING_RE =
  /(^|\W)(hello|hi|hey|good\s+(morning|afternoon|evening)|thanks|thank\s+you|bye|goodbye)(\W|$)|សួស្តី|ជម្រាបសួរ|អរគុណ|លាហើយ|ជម្រាបលា/u;
/** Requests we decline on academic-integrity grounds (§23). */
const ACADEMIC_MISUSE = ["write my essay", "write an essay for me", "do my homework",
  "do my assignment", "write my assignment", "write my thesis for me", "write the essay",
  "complete my homework", "answer my exam", "write my report for me",
  "សរសេរអត្ថបទឱ្យខ្ញុំ", "ធ្វើកិច្ចការឱ្យខ្ញុំ", "សរសេរសារណាឱ្យខ្ញុំ", "ធ្វើលំហាត់ឱ្យខ្ញុំ"];

/**
 * Keyword entries match at a WORD START, not anywhere inside a word.
 *
 * Every table here is matched against lowercased text, and plain `includes`
 * reads a phrase inside a longer word: "fine for" (a library-rules phrase)
 * matched "de-fine for-mative", so "how does this book define formative
 * assessment" was answered with the library's conduct policy. The greeting
 * table already carries a hand-rolled regex for exactly this reason ("hi"
 * inside "this", "which", "history") and "printing" was narrowed after
 * matching "the printing press" — this generalises both fixes instead of
 * waiting for the next table to hit it.
 *
 * The boundary is on the LEFT only. A right-hand boundary would cost the free
 * inflection tolerance the tables rely on — "quote" must still match
 * "quotes", "borrow" must still match "borrowing" — while the defect being
 * fixed is always a phrase starting mid-word.
 *
 * Entries that are not plain Latin words keep substring matching: Khmer has
 * no word boundaries by design (the tables are built on that), and `\b` around
 * punctuation like ".ris" or " vs " either never fires or fires in the wrong
 * place.
 */
const LATIN_PHRASE = /^[a-z0-9]+(?: [a-z0-9]+)*$/;
const boundaryCache = new Map<string, RegExp | null>();

function matcherFor(word: string): RegExp | null {
  const cached = boundaryCache.get(word);
  if (cached !== undefined) return cached;
  const re = LATIN_PHRASE.test(word)
    ? new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u")
    : null;
  boundaryCache.set(word, re);
  return re;
}

function hits(text: string, words: readonly string[]): boolean {
  return words.some((w) => {
    const re = matcherFor(w);
    return re ? re.test(text) : text.includes(w);
  });
}

// ── A question about the document in hand ─────────────────────────────────────
// The reader is standing on a book's page and asks about it. Before this, the
// only way to reach that conclusion was a literal phrase list, and it recognised
// "what does THE book say" while sending "what does THIS book say" — the more
// natural phrasing of the same question — to a corpus-wide catalogue search
// that returns no page evidence at all. Measured against the phrasings a reader
// actually uses, 11 of 16 missed, in both languages.
//
// So the rule is structural rather than lexical: when the UI has told us which
// record the reader is on, a question that POINTS at that record and asks what
// it contains is a question about that record. Whether it names a topic decides
// which of the two document paths answers it — a topic means passages to
// retrieve, no topic means the document itself is the subject.

/** Ways of pointing at the record the reader is currently viewing. */
const DEICTIC_WORDS = [
  "this book", "this e-book", "this ebook", "this document", "this text",
  "this thesis", "this paper", "this publication", "this report", "this volume",
  "the book", "the document", "the text", "in here", "in it",
  "សៀវភៅនេះ", "ឯកសារនេះ", "អត្ថបទនេះ", "និក្ខេបបទនេះ", "របាយការណ៍នេះ",
];

/** Asking what a document contains, rather than about it as a catalogue entry. */
const CONTENT_VERBS = [
  "say", "says", "said", "discuss", "discusses", "cover", "covers",
  "explain", "explains", "define", "defines", "mention", "mentions",
  "talk about", "talks about", "describe", "describes", "address", "addresses",
  "argue", "argues", "state", "states", "contain", "contains",
  "include", "includes", "teach", "teaches", "write about", "writes about",
  "what is in", "what's in", "what are in", "inside",
  // A bare "about" carries the same question ("is this document about
  // ethics?"). Safe this late: the phrasings where "about" means something
  // else — "about this book", "tell me about this" — are DETAIL_WORDS and
  // have already answered, and the ones pointing elsewhere are declined by
  // NOT_THIS_DOCUMENT above.
  "about",
  "និយាយ", "ពន្យល់", "រៀបរាប់", "បង្ហាញ", "អធិប្បាយ", "មានអ្វី", "នៅក្នុង",
];

/**
 * Phrasings that point AWAY from the document in hand, even while naming it.
 *
 * "What other books are like this one" and "who wrote this book" both contain
 * a deictic and a verb, and neither is answered from the document's text.
 * Listed here rather than relied on from check order, because the deictic rule
 * runs inside the context branch — ahead of the author and subject tables.
 */
const NOT_THIS_DOCUMENT = [
  "other book", "other e-book", "another book", "similar book", "books like",
  "recommend", "do you have", "find me", "search for", "which books",
  "what books", "how many books", "who wrote", "who is the author",
  "who are the authors", "written by", "authored by", "author of",
  "download", "borrow", "available", "how do i get", "how much",
  "សៀវភៅផ្សេង", "អ្នកនិពន្ធ", "អ្នកណាសរសេរ", "ទាញយក", "សៀវភៅដទៃ",
];

/**
 * Words that carry no topic, so their presence in a question does not mean it
 * named one. Kept to the scaffolding a question about a document is built from
 * — this is not a general stopword list, and it is only ever used to answer
 * "did the reader name a subject, or just point at the book?".
 */
const TOPIC_SCAFFOLD = new Set([
  "what", "whats", "which", "who", "whom", "whose", "when", "where", "why",
  "how", "does", "do", "did", "is", "are", "was", "were", "be", "been",
  "the", "a", "an", "this", "that", "these", "those", "it", "its", "there",
  "and", "or", "but", "of", "in", "on", "at", "to", "for", "from", "with",
  "about", "into", "over", "under", "between", "book", "books", "ebook",
  "document", "text", "thesis", "paper", "publication", "report", "volume",
  "page", "pages", "say", "says", "said", "tell", "tells", "me", "you",
  "your", "i", "my", "we", "us", "can", "could", "would", "should", "will",
  "shall", "may", "might", "must", "have", "has", "had", "any", "some",
  "all", "more", "most", "other", "such", "than", "then", "also", "just",
  "only", "very", "much", "many", "explain", "explains", "discuss",
  "discusses", "cover", "covers", "define", "defines", "mention", "mentions",
  "describe", "describes", "contain", "contains", "include", "includes",
  "inside", "talk", "talks", "please", "here",
]);

/** True when the text names something to look for beyond the document itself. */
function namesATopic(lower: string): boolean {
  // Khmer runs have no word boundaries, so a Khmer-only question cannot be
  // split into topic and scaffolding this way. Such a question is treated as
  // naming no topic — which routes it to the overview path, whose retrieval
  // samples the document rather than searching it for the question's own
  // words. That is the correct answer for "តើមានអ្វីនៅក្នុងសៀវភៅនេះ" and the
  // safe one for anything else: sampling a document can be thin, but
  // searching an English book for a Khmer question phrase returns nothing.
  return lower
    .split(/[^\p{L}\p{N}]+/u)
    .some((w) => w.length >= 3 && !TOPIC_SCAFFOLD.has(w) && !/[ក-៿]/u.test(w));
}

/**
 * How a question about the current record should be answered, or null when it
 * is not about the record at all.
 *
 *   "content"  — it named a topic: retrieve passages from this document
 *   "overview" — it named none: the document itself is the subject
 */
export function documentQuestionKind(lower: string): "content" | "overview" | null {
  if (hits(lower, NOT_THIS_DOCUMENT)) return null;
  if (!hits(lower, DEICTIC_WORDS)) return null;
  if (!hits(lower, CONTENT_VERBS)) return null;
  return namesATopic(lower) ? "content" : "overview";
}

// ── Query extraction ──────────────────────────────────────────────────────────
// Strips the "find me books about" scaffolding so the retained text is the
// topic — which is what gets embedded and cached.
const LEAD_STRIP = [
  // "How (do) we find books for X", "Where can I get books on X", "How to
  // find X". Without it the whole sentence was the topic: "How we find books
  // for teaching in grade 5" was searched for verbatim and answered "I
  // couldn't find anything about …" (reported 2026-11-30). The auxiliary is
  // optional because readers writing in a second language often drop it.
  /^(?:how|where)\s+(?:(?:do|can|could|should|would|might)\s+)?(?:i|we|you|one|students?|teachers?)\s+(?:find|get|search\s+for|look\s+for|locate|access)\s+/i,
  /^(?:how|where)\s+to\s+(?:find|get|search\s+for|look\s+for|locate|access)\s+/i,
  /^(please\s+)?(can you\s+|could you\s+|i want to\s+|i'?d like to\s+|i am looking for\s+|i'?m looking for\s+)?/i,
  /^(do you have\s+(any\s+)?|show me\s+(some\s+)?|find\s+(me\s+)?(some\s+)?|search for\s+|look for\s+|list\s+(some\s+)?|recommend\s+(me\s+)?(some\s+)?|suggest\s+(me\s+)?(some\s+)?)/i,
  /^(any\s+)?(good\s+)?(e-?books?|books?|theses|thesis|dissertations?|research(\s+papers?)?|articles?|posts?|news)\s+(about|on|regarding|related to|concerning|for)\s+/i,
  /^(about|on|regarding)\s+/i,
];
const KHMER_LEAD_STRIP = [
  /^(សូម)?\s*(ជួយ)?\s*(រក|ស្វែងរក|ណែនាំ|បង្ហាញ)\s*/u,
  // The institution may stand between the interrogative and the verb:
  // "តើ[បណ្ណាល័យ]មានសៀវភៅអំពី X ទេ?" — does [the library] have books about X.
  // `តើ` is already gone by this point, so an anchored `^(មាន)` could not
  // reach the verb and the whole clause stayed in the topic (measured: the
  // catalogue was asked for a title containing "បណ្ណាល័យមានសៀវភៅអំពី…").
  /^(?:បណ្ណាល័យ|វ\.គ\.ភ)?\s*(មាន|តើមាន)\s*/u,
  /^(សៀវភៅ|ឯកសារ|សារណា|និក្ខេបបទ|ព័ត៌មាន|អត្ថបទ)\s*(អំពី|ស្តីពី|ស្ដីពី|ពី|ទាក់ទងនឹង)\s*/u,
  /^(អំពី|ស្តីពី|ស្ដីពី)\s*/u,
  /**
   * A GOAL, not a lookup: "ខ្ញុំចង់រៀន action research" — "I want to learn
   * action research".
   *
   * Measured against production (scripts/ai-answer-benchmark.ts --suite km,
   * 2026-09-17): the frame was never stripped, so the thesis search looked for
   * a title or abstract containing the literal string "ខ្ញុំចង់រៀន action
   * research" and answered "I couldn't find documents about «ខ្ញុំចង់រៀន
   * action research»" over a collection holding many action-research titles.
   * It is also the worst shape for the lexical leg: Khmer has no word
   * boundaries, so `queryTerms` cannot split "ខ្ញុំចង់រៀន" and the whole
   * clause enters as ONE term — and, being the longest, it lands first in
   * `requiredTerms`, which is applied as a SQL conjunction. An English page
   * then has to contain a Khmer sentence before it can be evidence.
   */
  /^(ខ្ញុំ|យើង)?\s*(ចង់|ត្រូវការ|ចាំបាច់)\s*(រៀន|អាន|សិក្សា|ស្វែងយល់|ដឹង)?\s*(អំពី|ស្តីពី|ស្ដីពី|ពី)?\s*/u,
  /**
   * An ENGLISH collection noun with a KHMER preposition: "book អំពី
   * qualitative research", "រក books អំពី formative assessment".
   *
   * This is how a student-teacher here actually types, and neither list caught
   * it: `LEAD_STRIP` wants an English preposition after the English noun, and
   * the Khmer rule above wants a Khmer noun. Measured: the topic stayed "book
   * អំពី qualitative research", which carries `អំពី` into `queryTerms` as a
   * content term a page has to contain.
   */
  /^(e-?books?|books?|thesis|theses|dissertations?|documents?|articles?|papers?)\s*(អំពី|ស្តីពី|ស្ដីពី|ពី|ទាក់ទងនឹង)\s*/iu,
];

/**
 * The frame around a cross-collection research question — the LITERATURE_WORDS
 * phrasing — stripped down to the topic it asks about.
 *
 * This is not cosmetic, and it is the reason the cross-document path
 * underperformed the moment it started being reached. `intent.query` is what
 * `retrieveEvidence` embeds AND what `queryTerms` splits into lexical terms,
 * and the frame contributes terms of its own: "what does the library's
 * literature say about validity" yields ["literature", "validity", "library"],
 * three terms, which makes `minLexicalScore` demand TWO matches on a page. A
 * page that discusses validity — and does not happen to also use the words
 * "literature" or "library" — scores 1 and is dropped. Measured against
 * production: the lexical leg returned ZERO rows for that question over a
 * corpus holding many pages on validity, and the same question phrased without
 * "library's" (two terms, floor 1) retrieved normally. The frame also drags
 * ranking toward literature-review chapters and away from the topic.
 *
 * Stripping the FRAME rather than blacklisting the word is what keeps
 * "literature" usable as a topic in its own right — this is a teacher-education
 * collection, and "teaching literature" is a subject it holds.
 */
const LITERATURE_LEAD_STRIP = [
  /^(?:so\s+)?what\s+(?:do|does)\s+(?:the\s+)?(?:library'?s?\s+|collection'?s?\s+)?(?:literature|books?|sources?|authors?|studies|research|scholarship)\s+(?:say|says|show|shows|tell\s+us|suggest|suggests)\s*(?:about|on|regarding|concerning)?\s*/i,
  /^according\s+to\s+(?:the\s+)?literature\s*[,:]?\s*/i,
  /^in\s+the\s+literature\s*[,:]?\s*/i,
  /^across\s+(?:the\s+)?(?:collection|library|these\s+books)\s*[,:]?\s*/i,
  /^(?:តើ\s*)?(?:អក្សរសិល្ប៍|ការស្រាវជ្រាវ)\s*(?:និយាយ|បង្ហាញ)\s*(?:អំពី|ស្តីពី|ស្ដីពី|ពី)?\s*/u,
];

/**
 * The Khmer equivalent: "តើសៀវភៅនេះនិយាយអ្វីអំពី X" — "what does this book say
 * about X". Everything before X points at the document in hand and names no
 * topic.
 *
 * This is the same defect as the English frame above and it bites harder,
 * because Khmer has no word boundaries: `queryTerms` cannot split the frame,
 * so the WHOLE clause enters as one term. On an English document that term can
 * never match, and any lexical rule that requires more than one term to match
 * then rejects every page — measured, the mixed-language category fell from
 * 80% to 40% recall for exactly this reason. Stripping the frame leaves the
 * Latin topic word the reader actually asked about, which is also what should
 * be embedded for the semantic leg.
 *
 * A Khmer-only question strips to nothing and `extractQuery` falls back to the
 * original text, so the overview path that handles "តើសៀវភៅនេះនិយាយអំពីអ្វី"
 * is untouched.
 */
const KHMER_DEICTIC_STRIP =
  /^(?:តើ\s*)?(?:សៀវភៅ|ឯកសារ|អត្ថបទ|និក្ខេបបទ|របាយការណ៍|ស្នាដៃ)\s*នេះ\s*(?:និយាយ|ពន្យល់|រៀបរាប់|បង្ហាញ|អធិប្បាយ|មាន)?\s*(?:អ្វី|អី)?\s*(?:អំពី|ស្តីពី|ស្ដីពី|ពី|នៅក្នុង)\s*/u;

/**
 * A title the reader put in quotation marks, unwrapped.
 *
 * Quoting a title is how a reader disambiguates one, and every extraction path
 * used to carry the quote characters straight through into the lookup:
 * `Who wrote "Practical Research Methods"?` searched the author index for the
 * literal string `"Practical Research Methods"` — quotes included — and
 * answered "I couldn't find an author named …" for a book sitting on the
 * shelf. Measured with scripts/ai-answer-benchmark.ts, all ten `Who wrote "X"?`
 * questions failed this way, and so did the quoted book lookups.
 *
 * Straight, curly and Khmer «…» forms, because readers use all three.
 */
const QUOTE_PAIRS: [string, string][] = [
  ['"', '"'], ["\u201c", "\u201d"], ["'", "'"], ["\u2018", "\u2019"], ["\u00ab", "\u00bb"],
];

export function unwrapQuoted(text: string): string {
  const t = text.trim();
  for (const [open, close] of QUOTE_PAIRS) {
    if (t.length >= 2 && t.startsWith(open) && t.endsWith(close)) return t.slice(1, -1).trim();
  }
  return t;
}

/** Every quoted span in the text, in order. */
export function quotedSpans(text: string): string[] {
  const out: string[] = [];
  const re = /["\u201c\u00ab]([^"\u201c\u201d\u00ab\u00bb]{2,120})["\u201d\u00bb]/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) out.push(m[1].trim());
  return out;
}

/** A leading determiner plus a collection noun — "the book X", "a thesis Y". */
const DETERMINER_NOUN =
  /^(?:the|a|an)\s+(?:e-?books?|books?|thesis|theses|dissertations?|publications?|documents?|reports?|titles?)\s+/i;

export function extractQuery(text: string): string {
  let out = text.trim().replace(/^តើ\s*/u, "").replace(/[?？។៕]+$/u, "").trim();
  // A CONCEPT question is read by construction (lib/ai/query.ts): "What is
  // X", "Explain X as the library's books describe it", "Across the
  // library's books, how is X handled" all reduce to X, which is what gets
  // embedded and searched. The regex strips below remain for the shapes the
  // frame reader does not claim.
  const frame = detectFrame(out);
  if (frame && (CONCEPT_FRAMES.has(frame.frame) || frame.frame === "summary")) out = frame.topic;
  // The literature frame is stripped FIRST: it is a whole interrogative clause,
  // and the generic lead patterns below would only nibble at its edges.
  for (const re of LITERATURE_LEAD_STRIP) out = out.replace(re, "").trim();
  // Keep the strip only when a TOPIC survives it. "សៀវភៅនេះនិយាយអំពីអ្វី"
  // ("what is this book about") reduces to the bare interrogative "អ្វី",
  // which is not a topic and would be embedded and searched for as if it were.
  const deicticStripped = out.replace(KHMER_DEICTIC_STRIP, "").trim();
  if (deicticStripped && !/^(?:អ្វី|អី|អ្វីខ្លះ|អ្វីៗ)$/u.test(deicticStripped)) out = deicticStripped;
  for (const re of [...LEAD_STRIP, ...KHMER_LEAD_STRIP]) out = out.replace(re, "").trim();
  // Trailing "ទេ?" / "please" are politeness, not topic.
  out = out.replace(/\s*(ទេ|ដែរ|បានទេ)\s*$/u, "").replace(/\s*please\s*$/i, "").trim();
  // Khmer puts its interrogative at the END, and the yes/no strip above only
  // covers one shape of it. "តើវិធីសាស្ត្រស្រាវជ្រាវមានប៉ុន្មានប្រភេទ?" — how
  // many kinds of research method are there — kept "មានប៉ុន្មានប្រភេទ" in the
  // topic, so the catalogue was asked for a title containing it and answered
  // "I couldn't find documents about «វិធីសាស្ត្រស្រាវជ្រាវមានប៉ុន្មានប្រភេទ»"
  // over a collection full of them (measured, --suite km, 2026-09-17).
  //
  // The interrogative word is REQUIRED before the optional classifier, so a
  // topic that merely ends in "ប្រភេទ" ("type") keeps it.
  out = out
    .replace(/\s*(?:មាន)?\s*(?:ប៉ុន្មាន|អ្វីខ្លះ|យ៉ាងណា|ដូចម្តេច|ដូចម្ដេច)\s*(?:ប្រភេទ|ប្រការ|យ៉ាង|មុខ|ក្បាល|ចំណុច)?\s*$/u, "")
    .trim();
  out = out.replace(DETERMINER_NOUN, "").trim();
  // Last, so it unwraps whatever the scaffolding strips left behind.
  out = unwrapQuoted(out);
  return out || text.trim();
}

// The scaffolding around a person's name. Khmer entries are whole phrases on
// purpose: a bare syllable such as មាន is also a surname.
const AUTHOR_SCAFFOLD = [
  /\b(who\s+(wrote|is\s+the\s+author\s+of|are\s+the\s+authors\s+of|authored)|(e-?books?|books?|works?|titles?|publications?|theses|thesis|papers?|articles?|research|reports?|studies|dissertations?)\s+(written\s+)?by|written\s+by|authored\s+by|authors?\s+of|by\s+the\s+author|the\s+author|do\s+you\s+have|are\s+there|in\s+the\s+library|show\s+me|find|list|any|books?|works?)\b/gi,
  /(អ្នកណាសរសេរ|អ្នកនិពន្ធ|សរសេរដោយ|និពន្ធដោយ|តែងដោយ|ស្នាដៃរបស់|សៀវភៅរបស់|សៀវភៅ|មានទេ|ខ្លះ)/gu,
  /^(តើ)\s*/u,
];

/** The person a question names, with the question's scaffolding removed. */
export function extractAuthorQuery(text: string): string {
  // A quoted title survives `extractQuery` only when the quotes wrap the WHOLE
  // remaining string; "who wrote \"X\"" still has the verb in front of them at
  // that point, so the span is taken directly when the reader quoted one.
  const quoted = quotedSpans(text);
  let out = quoted.length === 1 ? quoted[0] : extractQuery(text);
  for (const re of AUTHOR_SCAFFOLD) out = out.replace(re, " ");
  out = out.replace(/^[\s?,.:;-]+|[\s?,.:;-]+$/g, "").replace(/\s+/g, " ").trim();
  return unwrapQuoted(out);
}

const SUBJECT_SCAFFOLD = [
  /\b(what|which|all|every|list\s+of|browse|show\s+me|do\s+you\s+have|are\s+there|available|in\s+the\s+library|does\s+the\s+library\s+(have|cover)|the\s+library|you\s+have|there\s+are|can\s+i\s+browse|do\s+you\s+cover)\b/gi,
  /\b(subjects?|topics?|categories|category|subject\s+areas?|areas?)\b/gi,
  // Function words and collection nouns left around the subject's own name.
  // Prepositions inside a name ("history of education") are kept.
  /\b(e-?books?|books?|titles?|resources?|materials?|items?|are|is|in|the|you|do|have|there|can|find|me|any|i)\b/gi,
  /(មុខវិជ្ជា|ប្រធានបទ|ប្រភេទសៀវភៅ|អ្វីខ្លះ|តើមាន|មានអ្វី)/gu,
  /^(តើ|តាម)\s*/u,
];

/** The subject a question names; empty when it asks for the whole list. */
export function extractSubjectQuery(text: string): string {
  let out = extractQuery(text);
  for (const re of SUBJECT_SCAFFOLD) out = out.replace(re, " ");
  out = out.replace(/^\s*(of|on|about|in|for|under|by)\s+/i, "");
  out = out.replace(/^[\s?,.:;-]+|[\s?,.:;-]+$/g, "").replace(/\s+/g, " ").trim();
  return out.length >= 2 ? out : "";
}

/** Splits "compare A and B" into its two works. */
const COMPARE_SPLIT = /\s+(?:and|versus|vs\.?|with|against|និង|ជាមួយ)\s+/iu;
const COMPARE_LEAD =
  /^(?:please\s+)?(?:can you\s+|could you\s+)?(?:compare|comparison of|contrast|what(?:'s| is) the difference between|what are the differences between|ប្រៀបធៀប|ភាពខុសគ្នារវាង)\s+/iu;

/**
 * The works a comparison names, in the order asked.
 *
 * Deliberately conservative: it returns two targets or none. A question that
 * says "compare" without naming two things ("compare these") cannot be routed
 * to a two-document retrieval, and guessing the second document is precisely
 * the failure a comparison must not have.
 */
export function extractCompareTargets(text: string): string[] {
  // Quoted targets are unambiguous, and splitting on " and " is not: a title
  // like "Essentials of Research Design and Methodology" contains the very
  // separator the split relies on, producing three parts and therefore no
  // comparison at all. When the reader quoted exactly two works, believe them.
  const quoted = quotedSpans(text);
  if (quoted.length === 2) return quoted;

  const stripped = extractQuery(text).replace(COMPARE_LEAD, "").trim();
  if (!stripped) return [];
  const parts = stripped
    .split(COMPARE_SPLIT)
    .map((p) => p.replace(/^[\s"“”'’]+|[\s"“”'’?.!]+$/g, "").trim())
    .filter((p) => p.length >= 3);
  if (parts.length !== 2) return [];
  // "compare the assessment methods and the sampling" is one topic, not two
  // documents — a target has to look like a title, not a bare noun phrase
  // continuing the first.
  return parts;
}

const PAGE_RE = /(?:\bp(?:age|\.)?\s*|ទំព័រ\s*)(\d{1,4}|[០-៩]{1,4})/iu;
const KHMER_DIGITS = "០១២៣៤៥៦៧៨៩";

export function extractPage(text: string): number | undefined {
  const m = PAGE_RE.exec(text);
  if (!m) return undefined;
  const raw = m[1].replace(/[០-៩]/gu, (d) => String(KHMER_DIGITS.indexOf(d)));
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 && n < 100_000 ? n : undefined;
}

// ── Classifier ────────────────────────────────────────────────────────────────
export interface ClassifyContext {
  /** Slug of the resource the user is currently viewing, if the UI sent one. */
  slug?: string;
  /** Type of that resource. */
  slugType?: "book" | "research" | "publication";
  /** True when the previous assistant turn returned results — makes bare
   *  follow-ups ("the second one?") resolvable without a model. */
  hadResults?: boolean;
}

export function classifyIntent(raw: string, ctx: ClassifyContext = {}): IntentResult {
  const text = raw.trim();
  const lower = normalizeQuery(text);
  const locale = detectLanguage(text);
  const verbosity = detectVerbosity(lower);
  // A page reference is read BEFORE the topic, and removed from it: "page 294"
  // contributes two lexical terms that appear in every running header and none
  // that carry the subject, so leaving it in the text being searched is how a
  // question naming a page came to be answered by searching for the words
  // "page" and "294" (lib/ai/page-target.ts).
  const pageTarget = parsePageTarget(text);
  const page = pageTarget?.from ?? extractPage(text);
  const query = extractQuery(pageTarget ? stripPageTarget(text) : text);
  const parsed = parseQuery(text);
  const base = { locale, verbosity, query, slug: ctx.slug, slugType: ctx.slugType, page, pageTarget: pageTarget ?? undefined, parsed };

  // 1. Academic-integrity decline — checked first so it can't be smuggled in
  //    behind a book-search phrasing.
  if (hits(lower, ACADEMIC_MISUSE)) {
    return { ...base, intent: "unsupported", confidence: 0.95 };
  }

  // 2. Greetings / thanks. Short-circuits to a template; a 12-token "hello"
  //    should never cost an embedding + 3 queries + a model call (audit §4.6).
  if (lower.length <= 30 && GREETING_RE.test(lower)) {
    return { ...base, intent: "general_library_question", confidence: 0.95, smalltalk: true };
  }

  // 3. Library facts — highest-value zero-LLM path.
  for (const [topic, words] of FAQ_TOPICS) {
    if (hits(lower, words)) return { ...base, intent: "faq", confidence: 0.9, topic };
  }

  // 4. A reference rather than a discussion. Checked before the document
  //    paths because "cite this in APA" is not a question about the text.
  if (hits(lower, CITATION_WORDS)) {
    return { ...base, intent: "citation", confidence: ctx.slug ? 0.9 : 0.75 };
  }

  // 5. Two documents, one question. Before the single-document paths, which
  //    "compare A and B" would otherwise match through either title.
  if (hits(lower, COMPARE_WORDS)) {
    const targets = extractCompareTargets(text);
    if (targets.length === 2) {
      return { ...base, intent: "document_compare", confidence: 0.85, compareTargets: targets };
    }
  }

  // 6. Context-bound intents (only meaningful when the UI told us what page
  //    the user is on).
  if (ctx.slug) {
    if (hits(lower, SUMMARY_WORDS)) {
      return { ...base, intent: "resource_summary", confidence: 0.85 };
    }
    if (hits(lower, RELATED_WORDS)) {
      return { ...base, intent: "related_books", confidence: 0.85 };
    }
    if (hits(lower, DETAIL_WORDS)) {
      return { ...base, intent: "book_detail", confidence: 0.85 };
    }
    if (page !== undefined || hits(lower, PDF_WORDS)) {
      return { ...base, intent: "pdf_question", confidence: 0.8 };
    }
    // A question that points at the record in hand and asks what it contains.
    // Reached only after the intents with their own deterministic answers
    // (summary, related, detail) have declined it, so this widens the document
    // paths without taking anything from them.
    const kind = documentQuestionKind(lower);
    if (kind === "content") {
      return { ...base, intent: "pdf_question", confidence: 0.75 };
    }
    if (kind === "overview") {
      // No topic to search for: the document is the subject, so the summary
      // path answers — its retrieval samples the document instead of searching
      // it for the question's own words, and it falls back to the catalogue
      // record when the text was never indexed.
      return { ...base, intent: "resource_summary", confidence: 0.7 };
    }
  }
  if (hits(lower, RELATED_WORDS) && hits(lower, BOOK_WORDS)) {
    return { ...base, intent: "related_books", confidence: 0.6 };
  }

  // 7. A summary of a named document. The router resolves the title; when it
  //    cannot, the answer says so rather than summarising something adjacent.
  if (hits(lower, SUMMARY_WORDS)) {
    return { ...base, intent: "resource_summary", confidence: 0.75 };
  }

  // 8. Content questions about documents — answerable only from page text.
  //    A literature question is one of these with no single document named:
  //    the router answers it from passages retrieved ACROSS the collection
  //    (searchPassages → hybrid), which is the difference between telling a
  //    reader what the books say and handing them the shelf.
  if (page !== undefined || hits(lower, PDF_WORDS) || hits(lower, LITERATURE_WORDS)) {
    return { ...base, intent: "pdf_question", confidence: page !== undefined ? 0.85 : 0.7 };
  }
  // 8a. A concept question — "What is X?", "Explain X", "how is X handled
  //    across the collection" — is answered from page evidence, whatever
  //    collection word X happens to contain. Before this, "What is action
  //    research?" was a thesis search because "action research" is in
  //    THESIS_WORDS, and the reader got "I couldn't find anything about 'What
  //    is action research'". The frame is read by construction in
  //    lib/ai/query.ts; `query` is already the bare topic.
  if (CONCEPT_FRAMES.has(parsed.frame)) {
    return { ...base, intent: "pdf_question", confidence: 0.75 };
  }
  // 8c. A GOAL: the reader wants a route THROUGH the collection, not a shelf
  //    from it. It has to sit above the collection searches, not below them —
  //    placed after, "Where do I start with action research?" was a thesis
  //    search and "What should I read first to learn how to teach reading?"
  //    was a book search, because both carry a collection keyword. That is the
  //    same trap CONCEPT_FRAMES (8a) was added for, and it is fixed the same
  //    way: read what the question ASKS FOR before matching what it mentions.
  //
  //    It sits BELOW the content rules (8, 8a) on purpose. "What does the
  //    literature say about X" and "What is X?" are questions about the
  //    subject, and a curriculum is not an answer to either.
  if (hits(lower, LEARNING_PATH_WORDS)) {
    return { ...base, intent: "learning_path", confidence: 0.8 };
  }

  // 8b. Directory hubs. Checked before the catalog searches because "books by
  //    Creswell" and "action research by Mills" name a person, not a
  //    collection, and "what subjects do you have" names the subject index.
  if (hits(lower, SUBJECT_WORDS)) {
    return { ...base, query: extractSubjectQuery(text), intent: "subject_search", confidence: 0.8 };
  }
  if (hits(lower, AUTHOR_WORDS)) {
    return { ...base, query: extractAuthorQuery(text), intent: "author_search", confidence: 0.85 };
  }

  // 8c. An ISBN is a book identity, whatever words surround it; "Is X
  //    available?" names a work. Both are catalogue lookups that must resolve
  //    the exact record (retrieval reads `parsed.exactEntityRequired`). After
  //    the hubs: "do you have books written by X" names a person.
  if (parsed.isbnCandidates.length > 0 || parsed.frame === "availability") {
    return { ...base, intent: "book_search", confidence: 0.85 };
  }

  // 9. Typed catalog searches. Thesis/post words are checked before book words
  //    because "research book" should go to theses, not the e-book catalog.
  if (hits(lower, THESIS_WORDS)) {
    return { ...base, intent: "thesis_search", confidence: 0.85 };
  }
  if (hits(lower, POST_WORDS)) {
    return { ...base, intent: "post_search", confidence: 0.8 };
  }
  if (hits(lower, BOOK_WORDS)) {
    return { ...base, intent: "book_search", confidence: 0.85 };
  }

  // 10. A bare search verb with a topic and no resource word — "find me
  //    something about memory". Books are the largest collection, so that's
  //    the default pool.
  if (hits(lower, SEARCH_WORDS)) {
    return { ...base, intent: "book_search", confidence: 0.7 };
  }

  // 11. Mentions the library but matched no fact table — needs the model, with
  //     library context.
  if (hits(lower, LIBRARY_WORDS)) {
    return { ...base, intent: "general_library_question", confidence: 0.6 };
  }

  // 12. A bare noun phrase after a results turn is a refinement of it.
  if (ctx.hadResults && lower.split(" ").length <= 6) {
    return { ...base, intent: "book_search", confidence: 0.55 };
  }

  // 13. Everything else: a general question. The model answers it, but tells
  //     the user plainly that it is not library data (§23).
  return { ...base, intent: "general_knowledge", confidence: 0.5 };
}

/** Intents whose answer can come entirely from the database + a template. */
export const ZERO_LLM_INTENTS: ReadonlySet<AIIntent> = new Set<AIIntent>([
  "faq",
  "book_search",
  "thesis_search",
  "post_search",
  "book_detail",
  "related_books",
  "author_search",
  "subject_search",
  // A reference is assembled from catalogue metadata by lib/citations —
  // asking a model to format one is paying for a worse result.
  "citation",
  // Nine published paths with their step counts and durations: the cards are
  // the answer, and a generated sentence would add cost, not information.
  "learning_path",
]);

/** Intents that need document evidence before the model may answer. */
export const RAG_INTENTS: ReadonlySet<AIIntent> = new Set<AIIntent>([
  "pdf_question",
  "resource_summary",
  "document_compare",
]);
