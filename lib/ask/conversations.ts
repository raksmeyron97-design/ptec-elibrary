// lib/ask/conversations.ts
// The reader's questions, kept on this device. Pure except for the two
// functions at the end, which take the storage they use.
//
// The record is STAMPED with the account that wrote it. localStorage belongs
// to the browser, not the reader, and PTEC students share lab PCs: another
// account signing in finds nothing here, and the first question it asks
// replaces what was stored (the same rule as lib/offline.ts).

import type { AIResponse, AILocale, SearchResult, Source } from "@/lib/ai/response";
import type { Provenance } from "@/lib/ai/ask-scope";
import type { AskResourceContext } from "./resource-context";

export type AskRecordRef = AskResourceContext & { title?: string };

export interface QuestionTurn {
  id: string;
  role: "user";
  text: string;
}

export interface AnswerTurn {
  id: string;
  role: "assistant";
  text: string;
  locale: AILocale;
  provenance?: Provenance;
  sources?: Source[];
  results?: SearchResult[];
  /** What the reader said about it. */
  verdict?: "helpful" | "reported";
}

export type AskTurn = QuestionTurn | AnswerTurn;

export interface Conversation {
  id: string;
  /** The first question, as asked. */
  title: string;
  scope: "record" | "library";
  record: AskRecordRef | null;
  turns: AskTurn[];
  updatedAt: number;
}

export const MAX_CONVERSATIONS = 40;
export const MAX_TURNS = 40;

export function answerTurn(id: string, response: AIResponse, fallback: AILocale): AnswerTurn {
  return {
    id,
    role: "assistant",
    text: response.answer,
    locale: response.metadata?.locale ?? fallback,
    provenance: response.provenance,
    ...(response.sources?.length ? { sources: response.sources.slice(0, 6) } : {}),
    ...(response.results?.length ? { results: response.results.slice(0, 5) } : {}),
  };
}

/** Newest first, bounded, with `next` in place of any earlier copy of it. */
export function upsert(items: readonly Conversation[], next: Conversation): Conversation[] {
  const bounded = next.turns.length > MAX_TURNS ? { ...next, turns: next.turns.slice(-MAX_TURNS) } : next;
  return [bounded, ...items.filter((c) => c.id !== next.id)]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_CONVERSATIONS);
}

export function sameRecord(a: AskResourceContext | null, b: AskResourceContext | null): boolean {
  return a?.slug === b?.slug && a?.slugType === b?.slugType;
}

export function matches(conversation: Conversation, query: string): boolean {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return true;
  return [conversation.title, conversation.record?.title ?? "", ...conversation.turns.filter((t) => t.role === "user").map((t) => t.text)].some(
    (text) => text.toLowerCase().includes(wanted),
  );
}

export function splitByDay(items: readonly Conversation[], now: number): { today: Conversation[]; earlier: Conversation[] } {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  return { today: items.filter((c) => c.updatedAt >= midnight), earlier: items.filter((c) => c.updatedAt < midnight) };
}

export const STORAGE_KEY = "ptec.assistant.v1";

const isTurn = (t: unknown): t is AskTurn =>
  typeof t === "object" && t !== null && typeof (t as AskTurn).id === "string" && typeof (t as AskTurn).text === "string" &&
  ((t as AskTurn).role === "user" || (t as AskTurn).role === "assistant");

function isConversation(c: unknown): c is Conversation {
  if (typeof c !== "object" || c === null) return false;
  const x = c as Conversation;
  return typeof x.id === "string" && typeof x.title === "string" && Number.isFinite(x.updatedAt) && Array.isArray(x.turns) && x.turns.every(isTurn);
}

type KeyValue = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** This account's conversations. Another account's are not returned. */
export function readConversations(storage: KeyValue, owner: string): Conversation[] {
  try {
    const stored = JSON.parse(storage.getItem(STORAGE_KEY) ?? "null") as { owner?: string; items?: unknown[] } | null;
    if (stored?.owner !== owner || !Array.isArray(stored.items)) return [];
    return stored.items.filter(isConversation);
  } catch {
    return [];
  }
}

/** Returns false when the browser kept nothing (private mode, storage full). */
export function writeConversations(storage: KeyValue, owner: string, items: readonly Conversation[]): boolean {
  if (!items.length) {
    try {
      storage.removeItem(STORAGE_KEY);
      return true;
    } catch {
      return false;
    }
  }
  // Full storage: keep the newest half rather than nothing.
  for (let keep = items.length; keep >= 1; keep = Math.floor(keep / 2)) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify({ owner, items: items.slice(0, keep) }));
      return true;
    } catch {
      continue;
    }
  }
  return false;
}
