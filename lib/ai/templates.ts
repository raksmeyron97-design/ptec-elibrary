// lib/ai/templates.ts
// Bilingual answer templates for the zero-LLM paths. Pure.
//
// These are the sentences a model would have generated at full price for
// requests whose answer is already fully determined by the database — "I found
// 4 books about X", "the library opens at …". Writing them by hand is not a
// downgrade: the phrasing is stable, correct, instantly available, and cannot
// hallucinate. The result cards carry the substance (§14).

import { toKhmerDigits } from "./citations";
import { NO_EVIDENCE_SENTENCE } from "./prompts";
import type { AILocale, SearchResult } from "./response";

function n(count: number, locale: AILocale): string {
  return locale === "km" ? toKhmerDigits(count) : String(count);
}

/** Human label for a result type, used in the count sentence. */
function label(type: SearchResult["type"], count: number, locale: AILocale): string {
  if (locale === "km") {
    switch (type) {
      case "research": return "សារណា";
      case "post": return "អត្ថបទព័ត៌មាន";
      case "catalog": return "សៀវភៅបោះពុម្ពនៅបណ្ណាល័យ";
      case "publication": return "ស្នាដៃបោះពុម្ព";
      case "path": return "កន្លងសិក្សា";
      default: return "សៀវភៅ";
    }
  }
  const plural = count === 1 ? "" : "s";
  switch (type) {
    case "research": return `thesis${count === 1 ? "" : "es"}`;
    case "post": return `post${plural}`;
    case "catalog": return `print book${plural}`;
    case "publication": return `publication${plural}`;
    case "path": return `learning path${plural}`;
    default: return `book${plural}`;
  }
}

/**
 * "Yes — “X” by A is in the library." The question named a work and the
 * catalogue resolved it exactly; the card is first, and any further cards are
 * neighbours, not the answer.
 */
export function exactWorkFound(result: SearchResult, total: number, locale: AILocale): string {
  const author = result.author?.trim();
  const others = Math.max(0, total - 1);
  if (locale === "km") {
    const by = author ? ` និពន្ធដោយ ${author}` : "";
    const more = others ? ` សៀវភៅស្រដៀងគ្នា ${n(others, "km")} ក្បាលទៀតបង្ហាញខាងក្រោម។` : "";
    return `បាទ/ចាស មាន «${result.title}»${by} នៅក្នុងបណ្ណាល័យ។ មើលលម្អិតនៅ ${result.url}។${more}`;
  }
  const by = author ? ` by ${author}` : "";
  const more = others ? ` ${others} related ${others === 1 ? "title is" : "titles are"} shown below.` : "";
  return `Yes — “${result.title}”${by} is in the PTEC Library. Details at ${result.url}.${more}`;
}

/**
 * "I couldn't find a work titled X." The question named a work the catalogue
 * does not hold under that title. Neighbours may follow, labelled as such —
 * they are not the book the reader asked for.
 */
export function noExactWork(title: string, total: number, locale: AILocale): string {
  const isbn = /^[\d\s-]{10,17}$/.test(title);
  if (locale === "km") {
    const what = isbn ? `សៀវភៅដែលមាន ISBN ${title}` : `សៀវភៅដែលមានចំណងជើង «${title}»`;
    const more = total ? ` សៀវភៅដែលមានឈ្មោះស្រដៀងគ្នា ${n(total, "km")} ក្បាលបង្ហាញខាងក្រោម។` : " សូមពិនិត្យអក្ខរាវិរុទ្ធ ឬស្វែងរកនៅ /books។";
    return `ខ្ញុំរកមិនឃើញ${what} នៅក្នុងបណ្ណាល័យ វ.គ.ភ ទេ។${more}`;
  }
  const what = isbn ? `a work with ISBN ${title}` : `a work titled “${title}”`;
  const more = total
    ? ` The closest ${total === 1 ? "title is" : `${total} titles are`} shown below — ${total === 1 ? "it is" : "they are"} not that book.`
    : " Check the spelling, or search the collection at /books.";
  return `I couldn’t find ${what} in the PTEC Library.${more}`;
}

/** "I found 4 books about educational psychology." */
export function foundResults(
  results: readonly SearchResult[],
  query: string,
  locale: AILocale,
): string {
  const count = results.length;
  const type = results[0]?.type ?? "book";
  const topic = query.trim();
  const print = results.filter((r) => r.type === "catalog").length;
  if (print && print < count && results.some((r) => r.type === "book")) {
    if (locale === "km") {
      return `រកឃើញសៀវភៅ ${n(count, "km")} ក្បាល${topic ? ` ដែលទាក់ទងនឹង «${topic}»` : ""}។ ក្នុងនោះ ${n(print, "km")} ជាសៀវភៅបោះពុម្ពនៅបណ្ណាល័យ។`;
    }
    return `I found ${count} books${topic ? ` related to “${topic}”` : ""}. ${print} of them ${print === 1 ? "is a print book" : "are print books"} in the library.`;
  }
  if (locale === "km") {
    return topic
      ? `រកឃើញ ${label(type, count, "km")} ចំនួន ${n(count, "km")} ដែលទាក់ទងនឹង «${topic}»។`
      : `រកឃើញ ${label(type, count, "km")} ចំនួន ${n(count, "km")}។`;
  }
  return topic
    ? `I found ${count} ${label(type, count, "en")} related to “${topic}”.`
    : `I found ${count} ${label(type, count, "en")}.`;
}

/** Nothing matched. Always offers a concrete next step. */
export function noResults(query: string, locale: AILocale, suggestions: readonly string[] = []): string {
  const topic = query.trim();
  if (locale === "km") {
    const head = topic
      ? `ខ្ញុំរកមិនឃើញឯកសារអំពី «${topic}» នៅក្នុងបណ្ណាល័យ វ.គ.ភ ទេ។`
      : "ខ្ញុំរកមិនឃើញឯកសារដែលត្រូវនឹងសំណួរនេះទេ។";
    return suggestions.length
      ? `${head} សូមសាកល្បងពាក្យ៖ ${suggestions.join(" · ")}`
      : `${head} សូមសាកល្បងប្រើពាក្យទូលំទូលាយជាងនេះ ឬពិនិត្យបញ្ជីសៀវភៅនៅ /books។`;
  }
  const head = topic
    ? `I couldn’t find anything about “${topic}” in the PTEC Library.`
    : "I couldn’t find anything matching that in the PTEC Library.";
  return suggestions.length
    ? `${head} You could try: ${suggestions.join(" · ")}`
    : `${head} Try a broader term, or browse the collection at /books.`;
}

/**
 * A reference, assembled from the catalogue record. No model is involved —
 * `lib/citations.ts` formats it, so the fields are the library's own and a
 * missing publisher stays missing instead of being invented.
 */
export function citationAnswer(
  title: string,
  reference: string,
  url: string,
  locale: AILocale,
  page?: number,
): string {
  const inText = page === undefined ? "" : locale === "km"
    ? ` សម្រាប់ទំព័រ ${toKhmerDigits(page)}។`
    : ` for page ${page}.`;
  return locale === "km"
    ? `ឯកសារយោង APA សម្រាប់ «${title}»៖\n\n${reference}\n\nទម្រង់ផ្សេងទៀត (MLA, Chicago, BibTeX, RIS) មាននៅ ${url}#cite។${inText}`
    : `APA reference for “${title}”:\n\n${reference}\n\nOther formats (MLA, Chicago, BibTeX, RIS) are on the record page: ${url}#cite.${inText}`;
}

/**
 * The document exists but its text does not — a scan, or a record never
 * indexed. Said plainly, because a summary written without the text is the
 * most confident-sounding kind of fiction this assistant could produce.
 */
export function insufficientText(title: string | undefined, locale: AILocale): string {
  const what = title ? (locale === "km" ? `«${title}»` : `“${title}”`) : locale === "km" ? "ឯកសារនេះ" : "this document";
  return locale === "km"
    ? `ខ្ញុំមិនមានអត្ថបទដែលបានធ្វើលិបិក្រមគ្រប់គ្រាន់ពី ${what} ដើម្បីធ្វើសេចក្តីសង្ខេបដែលអាចទុកចិត្តបានទេ។ ឯកសារនេះអាចជារូបភាពស្កេន ឬមិនទាន់បានធ្វើលិបិក្រម។`
    : `I don’t have enough indexed text from ${what} to write a reliable summary. It may be an image-only scan, or not indexed yet.`;
}

/** A summary is impossible, but the catalogue record still says something. */
export function summaryFromMetadata(result: SearchResult, summary: string | undefined, locale: AILocale): string {
  const head = insufficientText(result.title, locale);
  if (!summary) return head;
  return locale === "km"
    ? `${head}\n\nតាមកំណត់ត្រាបញ្ជីសៀវភៅ៖ ${summary}`
    : `${head}\n\nFrom the catalogue record: ${summary}`;
}

/** Lead-in for a two-document comparison; the model writes the substance. */
export function compareLead(titles: readonly string[], locale: AILocale): string {
  const [a, b] = titles;
  return locale === "km"
    ? `ការប្រៀបធៀបរវាង «${a}» និង «${b}» ដោយផ្អែកលើអត្ថបទដែលបានដកស្រង់៖`
    : `Comparing “${a}” and “${b}” from the retrieved passages:`;
}

/** One side of a comparison has no evidence — never inferred as agreement. */
/** A fact line telling the model which passages answer which side of a concept comparison. */
export function conceptCompareLead(sides: readonly string[], locale: AILocale): string {
  const [a, b] = sides;
  return locale === "km"
    ? `ការប្រៀបធៀបគំនិតពីរ៖ «${a}» និង «${b}»។ អត្ថបទដំបូងៗគឺអំពី «${a}» និងអត្ថបទបន្ទាប់គឺអំពី «${b}»។`
    : `This compares two concepts: “${a}” and “${b}”. The first passages are about “${a}”, the later ones about “${b}”.`;
}

export function compareMissing(title: string, locale: AILocale): string {
  return locale === "km"
    ? `ខ្ញុំរកមិនឃើញអត្ថបទដែលពាក់ព័ន្ធនៅក្នុង «${title}» សម្រាប់សំណួរនេះទេ ដូច្នេះមិនអាចប្រៀបធៀបបានពេញលេញ។`
    : `I found no relevant passages in “${title}” for this question, so a full comparison isn’t possible.`;
}

/** An author or subject hub resolved: how much it holds, and where the full
 *  list lives. The cards carry the first few works. */
export function hubLead(
  hub: { kind: "author" | "subject"; name: string; url: string; count: number },
  shown: number,
  locale: AILocale,
): string {
  const count = n(hub.count, locale);
  if (locale === "km") {
    const what = hub.kind === "author" ? `${hub.name} មានស្នាដៃចំនួន ${count}` : `មុខវិជ្ជា «${hub.name}» មានឯកសារចំនួន ${count}`;
    const more = hub.count > shown ? ` បង្ហាញ ${n(shown, "km")} នៅទីនេះ;` : "";
    return `${what} នៅក្នុងបណ្ណាល័យ វ.គ.ភ។${more} បញ្ជីពេញលេញនៅ ${hub.url}។`;
  }
  const what =
    hub.kind === "author"
      ? `${hub.name} has ${count} work${hub.count === 1 ? "" : "s"}`
      : `The subject “${hub.name}” holds ${count} resource${hub.count === 1 ? "" : "s"}`;
  const more = hub.count > shown ? ` — ${shown} shown here;` : ";";
  return `${what} in the PTEC Library${more} the full list is at ${hub.url}.`;
}

/** "What subjects do you have?" — the index itself, rendered as one line. */
export function subjectOverview(list: string, locale: AILocale): string {
  return locale === "km"
    ? `មុខវិជ្ជានៅក្នុងបណ្ណាល័យ៖ ${list}។ រកមើលទាំងអស់នៅ /subjects។`
    : `The library’s subjects: ${list}. Browse them all at /subjects.`;
}

/** "Who wrote X?" — the work's own byline, from the record. */
export function writtenBy(result: SearchResult, locale: AILocale): string {
  const author = result.author?.trim() || (locale === "km" ? "អ្នកនិពន្ធមិនស្គាល់" : "an unknown author");
  return locale === "km"
    ? `«${result.title}» និពន្ធដោយ ${author}។ មើលលម្អិតនៅ ${result.url}។`
    : `“${result.title}” is by ${author}. Details at ${result.url}.`;
}

export function noAuthor(query: string, locale: AILocale): string {
  const name = query.trim();
  if (locale === "km") {
    return name
      ? `ខ្ញុំរកមិនឃើញអ្នកនិពន្ធឈ្មោះ «${name}» នៅក្នុងបណ្ណាល័យទេ។ សូមរកមើលអ្នកនិពន្ធទាំងអស់នៅ /authors។`
      : "សូមប្រាប់ឈ្មោះអ្នកនិពន្ធ ឬរកមើលអ្នកនិពន្ធទាំងអស់នៅ /authors។";
  }
  return name
    ? `I couldn’t find an author named “${name}” in the PTEC Library. Everyone with a listed work is at /authors.`
    : "Tell me the author’s name, or browse everyone with a listed work at /authors.";
}

export function noSubject(query: string, locale: AILocale): string {
  const name = query.trim();
  if (locale === "km") {
    return name
      ? `ខ្ញុំរកមិនឃើញមុខវិជ្ជា «${name}» ទេ។ សូមរកមើលមុខវិជ្ជាទាំងអស់នៅ /subjects។`
      : "សូមរកមើលមុខវិជ្ជាទាំងអស់នៅ /subjects។";
  }
  return name
    ? `I couldn’t find a subject called “${name}”. The full list is at /subjects.`
    : "The full list of subjects is at /subjects.";
}

/** Library fact answer, with the page path that carries the full detail. */
export function factAnswer(text: string, link: string | undefined, locale: AILocale): string {
  if (!text) {
    return locale === "km"
      ? "ព័ត៌មាននេះមិនទាន់មាននៅក្នុងប្រព័ន្ធទេ។ សូមទាក់ទងបណ្ណាល័យដោយផ្ទាល់។"
      : "That information isn’t available in the system yet — please contact the library directly.";
  }
  if (!link) return text;
  return locale === "km" ? `${text} (ព័ត៌មានបន្ថែម៖ ${link})` : `${text} (More at ${link})`;
}

export function greeting(locale: AILocale): string {
  return locale === "km"
    ? "សួស្តី! ខ្ញុំជាជំនួយការបណ្ណាល័យ វ.គ.ភ។ តើអ្នកចង់ស្វែងរកសៀវភៅ សារណា ឬព័ត៌មានអំពីបណ្ណាល័យ?"
    : "Hello! I’m the PTEC Library assistant. I can find books and theses, or answer questions about the library — what are you looking for?";
}

/** Academic-integrity decline (§23) — refuse the task, offer the real help. */
export function academicDecline(locale: AILocale): string {
  return locale === "km"
    ? "ខ្ញុំមិនអាចសរសេរអត្ថបទ កិច្ចការ ឬសារណាជំនួសអ្នកបានទេ។ ប៉ុន្តែខ្ញុំអាចជួយរកឯកសារយោង សៀវភៅ និងសារណាដែលពាក់ព័ន្ធ ដើម្បីឱ្យអ្នកសរសេរដោយខ្លួនឯង។ តើប្រធានបទរបស់អ្នកគឺជាអ្វី?"
    : "I can’t write an essay, assignment or thesis for you. I can help you do it yourself — tell me your topic and I’ll find the books, theses and sources the library holds on it.";
}

/** Book detail from metadata alone. */
export function bookDetail(result: SearchResult, summary: string | undefined, locale: AILocale): string {
  const head = locale === "km"
    ? `«${result.title}» ដោយ ${result.author}`
    : `“${result.title}” by ${result.author}`;
  return summary ? `${head} — ${summary}` : head;
}

/** Related-books lead-in. */
export function relatedLead(count: number, locale: AILocale): string {
  if (count === 0) {
    return locale === "km"
      ? "ខ្ញុំរកមិនឃើញសៀវភៅស្រដៀងគ្នាក្នុងបណ្ណាល័យទេ។"
      : "I couldn’t find closely related titles in the collection.";
  }
  return locale === "km"
    ? `នេះជាសៀវភៅស្រដៀងគ្នាចំនួន ${toKhmerDigits(count)} ពីបណ្ណាល័យ។`
    : `Here ${count === 1 ? "is" : "are"} ${count} related ${count === 1 ? "title" : "titles"} from the collection.`;
}

/** Retrieval produced no page evidence for a document question. */
export function noEvidence(locale: AILocale): string {
  // The same opening sentence the model is told to use (lib/ai/prompts.ts),
  // so a refusal is one recognisable thing whichever path produced it.
  return locale === "km"
    ? `${NO_EVIDENCE_SENTENCE.km} សូមសាកល្បងសួរឱ្យជាក់លាក់ជាងនេះ ឬបញ្ជាក់ចំណងជើងឯកសារដែលអ្នកចង់សួរ។`
    : `${NO_EVIDENCE_SENTENCE.en} Try asking more specifically, or name the document you mean.`;
}

/** The model was unavailable but retrieval succeeded (§26). */
export function degraded(locale: AILocale): string {
  return locale === "km"
    ? "ជំនួយការ AI មិនអាចប្រើបានបណ្ដោះអាសន្នទេ ប៉ុន្តែនេះជាលទ្ធផលស្វែងរកពីបណ្ណាល័យ។"
    : "The AI assistant is temporarily unavailable, but here are the matching library results.";
}

// ── Page lookups ──────────────────────────────────────────────────────────────
// A reader who names a page is owed one of three sentences, and which one is a
// fact about the database, never a guess (lib/ai/page-target.ts):
//
//   the document could not be resolved  → say which title failed
//   the page carries no extracted text  → say so, and say how far the text goes
//   no document was named at all        → ask which one
//
// The one answer none of them may be is a passage from somewhere else that
// happens to be about the same subject: "page 294 of X" designates a row, and
// a similar page is the wrong answer rather than a weaker one.

/** "I couldn't find a document titled X, so I can't open page N of it." */
export function pageDocumentUnresolved(title: string, pages: string, locale: AILocale): string {
  if (locale === "km") {
    return `ខ្ញុំរកមិនឃើញឯកសារដែលមានចំណងជើង «${title}» នៅក្នុងបណ្ណាល័យទេ ដូច្នេះមិនអាចបើកទំព័រ ${pages} របស់វាបានឡើយ។ សូមពិនិត្យចំណងជើង ឬស្វែងរកនៅ /books។`;
  }
  return `I couldn’t find a document titled “${title}” in the PTEC Library, so I can’t open page ${pages} of it. Check the title, or search the collection at /books.`;
}

/** "Which document? Page N on its own doesn't identify one." */
export function pageNeedsDocument(pages: string, locale: AILocale): string {
  if (locale === "km") {
    return `សូមប្រាប់ថាទំព័រ ${pages} នៃឯកសារណា។ ទំព័រតែមួយមិនអាចកំណត់សៀវភៅណាមួយបានទេ។ សូមបើកទំព័រសៀវភៅ រួចសួរម្ដងទៀត ឬសរសេរចំណងជើងឱ្យច្បាស់។`;
  }
  return `Which document? Page ${pages} on its own doesn’t identify one. Open the book’s page and ask again, or name the title in your question.`;
}

/**
 * "Page N of X has no extracted text." Names the highest page that does, when
 * the document has any — a reader asking for page 294 of a 208-page scan needs
 * to know which of the two problems they have.
 */
export function pageNotIndexed(
  title: string,
  pages: string,
  lastIndexedPage: number | null,
  locale: AILocale,
): string {
  if (locale === "km") {
    const extent = lastIndexedPage
      ? ` អត្ថបទដែលអានបានមានដល់ទំព័រ ${n(lastIndexedPage, "km")} ប៉ុណ្ណោះ។`
      : " ឯកសារនេះមិនទាន់មានអត្ថបទដែលអានបានទេ (ប្រហែលជាឯកសារស្កេន)។";
    return `ទំព័រ ${pages} នៃ «${title}» គ្មានអត្ថបទដែលអានបានទេ។${extent} អ្នកអាចបើកអានឯកសារដោយផ្ទាល់។`;
  }
  const extent = lastIndexedPage
    ? ` Readable text for this document runs to page ${lastIndexedPage}.`
    : " This document has no readable text at all — it is most likely a scan.";
  return `Page ${pages} of “${title}” has no extracted text.${extent} You can still open the document and read it directly.`;
}

// ── Learning paths ────────────────────────────────────────────────────────────
/**
 * "Start with X — 8 steps, about 6 hours."
 *
 * A GOAL question is answered with the curriculum's own ORDER, which is the
 * thing a row of book covers cannot express. The cards carry the paths; this
 * sentence says which one leads and what taking it costs.
 */
export function learningPathLead(
  result: SearchResult,
  total: number,
  detail: string | undefined,
  locale: AILocale,
): string {
  const others = Math.max(0, total - 1);
  if (locale === "km") {
    const more = others ? ` កន្លងសិក្សាផ្សេងទៀត ${n(others, "km")} បង្ហាញខាងក្រោម។` : "";
    const what = detail ? ` (${detail})` : "";
    return `សូមចាប់ផ្ដើមពី «${result.title}»${what} — មើលជំហាននីមួយៗនៅ ${result.url}។${more}`;
  }
  const more = others ? ` ${others} other learning ${others === 1 ? "path is" : "paths are"} shown below.` : "";
  const what = detail ? ` (${detail})` : "";
  return `Start with “${result.title}”${what} — its steps are laid out in order at ${result.url}.${more}`;
}

/**
 * No path covers what they asked, so the curriculum is described instead of
 * nothing being said. Nine paths is a list a reader can read; refusing here
 * would hide the very thing the question was reaching for.
 */
export function learningPathOverview(count: number, locale: AILocale): string {
  if (locale === "km") {
    return `ខ្ញុំរកមិនឃើញកន្លងសិក្សាត្រូវនឹងប្រធានបទនេះទេ ប៉ុន្តែបណ្ណាល័យមានកន្លងសិក្សា ${n(count, "km")} ដែលបានផ្សាយ។ មើលទាំងអស់នៅ /paths។`;
  }
  return `No learning path covers that exactly, but the library publishes ${count} of them — the full set is at /paths.`;
}

/** The reader asked WHICH paths exist. The list is the answer, not a refusal. */
export function learningPathList(count: number, locale: AILocale): string {
  if (locale === "km") {
    return `បណ្ណាល័យ វ.គ.ភ មានកន្លងសិក្សា ${n(count, "km")} ដែលបានផ្សាយ។ មើលទាំងអស់ព្រមទាំងជំហាននីមួយៗនៅ /paths។`;
  }
  return `The PTEC Library publishes ${count} learning paths. All of them, with their steps in order, are at /paths.`;
}

/** The curriculum has nothing published yet. */
export function noLearningPaths(locale: AILocale): string {
  if (locale === "km") {
    return `បណ្ណាល័យ វ.គ.ភ មិនទាន់មានកន្លងសិក្សាដែលបានផ្សាយនៅឡើយទេ។ សូមស្វែងរកសៀវភៅតាមប្រធានបទនៅ /subjects។`;
  }
  return `The PTEC Library has no published learning paths yet. You can browse the collection by subject at /subjects.`;
}
