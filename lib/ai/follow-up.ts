// lib/ai/follow-up.ts
// What a follow-up question is actually ABOUT. Pure.
//
// Classification and retrieval both read one string: the newest question. That
// is right for a fresh question and wrong for a follow-up. "Answer that in
// Khmer", "tell me more" and "what about summative assessment?" carry no topic
// of their own, so the page search looked for the words "tell", "more" and
// "about" and came back with nothing, while the model, which does see the
// history, was handed no evidence to answer from.
//
// `resolveFollowUp` rewrites such a question into the self-contained one the
// reader means, deterministically and only in the few shapes below. Anything
// else, including every single-turn question, is returned exactly as written.

import { detectLanguage } from "./intent";
import type { InboundMessage } from "./guardrails";
import { detectFrame } from "./query";
import type { AILocale } from "./response";

export type FollowUpKind = "none" | "language" | "more" | "topic" | "reference";

export interface FollowUp {
  kind: FollowUpKind;
  /** The question to classify and retrieve for. */
  text: string;
  /** A reply language the follow-up asked for. */
  locale?: AILocale;
}

const TRAIL = String.raw`\s*[.!?？។៕]*\s*$`;

const TO_KHMER = new RegExp(
  String.raw`^(?:please\s+|can you\s+|could you\s+)*(?:(?:answer|say|repeat|explain|write|give|translate|show|put)\s+)?(?:(?:that|it|this|the answer|me|again)\s+)*(?:in|into|to)\s+khmer(?:\s+please)?${TRAIL}|^(?:សូម)?(?:ឆ្លើយ|បកប្រែ|ពន្យល់|និយាយ)?(?:ម្តងទៀត)?\s*(?:ជា|ជាភាសា)\s*(?:ភាសា)?ខ្មែរ(?:វិញ|មក)?${TRAIL}`,
  "iu",
);
const TO_ENGLISH = new RegExp(
  String.raw`^(?:please\s+|can you\s+|could you\s+)*(?:(?:answer|say|repeat|explain|write|give|translate|show|put)\s+)?(?:(?:that|it|this|the answer|me|again)\s+)*(?:in|into|to)\s+english(?:\s+please)?${TRAIL}|^(?:សូម)?(?:ឆ្លើយ|បកប្រែ|ពន្យល់|និយាយ)?(?:ម្តងទៀត)?\s*(?:ជា|ជាភាសា)\s*(?:ភាសា)?អង់គ្លេស(?:វិញ|មក)?${TRAIL}`,
  "iu",
);
const MORE = new RegExp(
  String.raw`^(?:please\s+|can you\s+|could you\s+)*(?:tell me more|(?:say|explain)(?:\s+(?:it|that|this))?(?:\s+(?:more|further|in (?:more )?detail))|more(?:\s+(?:detail|details|please))?|go on|continue|elaborate|expand on (?:that|this|it)|give (?:me )?more details?)(?:\s+(?:about|on)\s+(?:that|this|it))?(?:\s+please)?${TRAIL}|^(?:សូម)?(?:ពន្យល់|និយាយ|ប្រាប់|រៀបរាប់)?(?:បន្ថែម|លម្អិត)(?:ទៀត|ជាងនេះ|បន្តិច)*${TRAIL}`,
  "iu",
);
const WHAT_ABOUT = new RegExp(String.raw`^(?:and\s+|so\s+|but\s+)?(?:what|how)\s+about\s+(.{2,160}?)${TRAIL}`, "iu");
const KHMER_WHAT_ABOUT = new RegExp(String.raw`^ចុះ\s*(.{2,160}?)\s*(?:វិញ)?${TRAIL}`, "u");
/** Khmer has no word boundaries, and វា ("it") also opens វាយតម្លៃ ("assess"). */
const PRONOUN = /\b(?:it|this|that|them|those|these)\b/iu;
const KHMER_PRONOUN = /(?:វា(?=\s|គឺ|មាន|ជា|ត្រូវ|អាច|នៅ|$)|អំពីនេះ|រឿងនេះ)/u;
/** "this book" points at the record in hand, not at the previous topic. */
const POINTS_AT_RECORD =
  /\b(?:this|that|these|those)\s+(?:e-?book|book|thesis|article|paper|document|page|chapter|text|author|library|assistant|website)\b|សៀវភៅនេះ|ឯកសារនេះ|អត្ថបទនេះ|ទំព័រនេះ|ជំពូកនេះ/iu;
/** A pronoun that is grammar rather than reference. */
const EMPTY_PRONOUN =
  /\b(?:is|was) (?:it|that) (?:possible|true|open|free)\b|\b(?:say|says|show|shows|mean|means|suggest|believe|think|know|so|find|book|books|method|methods|theory|way|ways) that\b|\bthat (?:is|are|can|helps?|have|has|cover|covers|explain|explains)\b/iu;

/** The subject a previous question was about, or null when it names none. */
function topicOf(question: string): string | null {
  const topic = detectFrame(question)?.topic?.trim();
  if (!topic || topic.length < 3 || topic.length > 120) return null;
  if (PRONOUN.test(topic) || POINTS_AT_RECORD.test(topic)) return null;
  return topic;
}

function resolveAgainst(current: string, previous: string): FollowUp {
  const switchTo: AILocale | null = TO_KHMER.test(current) ? "km" : TO_ENGLISH.test(current) ? "en" : null;
  if (switchTo) return { kind: "language", text: previous, locale: switchTo };

  if (MORE.test(current)) {
    // The language is the one the reader is writing in NOW; the topic is the
    // previous question's.
    return { kind: "more", text: previous, locale: detectLanguage(current) };
  }

  const topic = topicOf(previous);

  const about = (WHAT_ABOUT.exec(current) ?? KHMER_WHAT_ABOUT.exec(current))?.[1]?.trim();
  if (about && !PRONOUN.test(about) && !POINTS_AT_RECORD.test(about)) {
    // Same question, new subject. Without a known subject to swap, the new one
    // is asked about on its own.
    const at = topic ? previous.toLowerCase().indexOf(topic.toLowerCase()) : -1;
    if (at < 0) return { kind: "topic", text: detectLanguage(about) === "km" ? `តើអ្វីជា${about}?` : `What is ${about}?` };
    return { kind: "topic", text: previous.slice(0, at) + about + previous.slice(at + topic!.length) };
  }

  if (topic && !POINTS_AT_RECORD.test(current) && !EMPTY_PRONOUN.test(current)) {
    if (PRONOUN.test(current)) return { kind: "reference", text: current.replace(PRONOUN, topic) };
    if (KHMER_PRONOUN.test(current)) return { kind: "reference", text: current.replace(KHMER_PRONOUN, ` ${topic} `).trim() };
  }
  return { kind: "none", text: current };
}

/**
 * Read the newest question against the ones before it.
 *
 * The whole conversation is folded, not only the last pair: after "tell me
 * more", the question before "what about X?" is no longer the literal previous
 * turn, and resolving against "tell me more" would find nothing.
 */
export function resolveFollowUp(messages: readonly InboundMessage[]): FollowUp {
  const questions = messages.filter((m) => m.role === "user").map((m) => m.text.trim()).filter(Boolean);
  let previous = "";
  let resolved: FollowUp = { kind: "none", text: "" };
  for (const question of questions) {
    resolved = previous ? resolveAgainst(question, previous) : { kind: "none", text: question };
    previous = resolved.text;
  }
  return resolved;
}
