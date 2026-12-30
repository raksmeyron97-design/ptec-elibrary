"use client";

// lib/ask/assistant-store.ts
// The assistant's state, one per tab, outside React.
//
// The book panel and the full page are two views of one conversation: opening
// the full page while an answer is on its way must show that answer arriving,
// so the request belongs to neither view. Both read this store.

import { useSyncExternalStore } from "react";
import { getRemainingAiQuota } from "@/app/actions/ai-usage";
import type { AskRecord } from "@/lib/ai/ask-record";
import type { AILocale } from "@/lib/ai/response";
import {
  STORAGE_KEY,
  answerTurn,
  readConversations,
  sameRecord,
  upsert,
  writeConversations,
  type AskRecordRef,
  type AskTurn,
  type Conversation,
} from "./conversations";
import { readAskEvents, type AskEvent, type AskStage } from "./events";
import { classifyAskFailure, historyForRequest, type AskFailure } from "./failure";
import type { AskResourceContext } from "./resource-context";

export type AnswerLanguage = "auto" | AILocale;
/** `null`: this record's text cannot be read by the assistant at all. */
export type RecordState = AskRecord | null | "loading" | "failed";

export interface PendingQuestion {
  conversationId: string;
  text: string;
  stage: "reading" | AskStage;
}

export interface FailedQuestion {
  conversationId: string;
  text: string;
  fresh: boolean;
  failure: AskFailure;
  /** Only ever what the server said: true when the question was given back. */
  refunded: boolean;
}

export interface AssistantState {
  owner: string | null;
  /** The panel (or phone sheet) is showing. The full page ignores it. */
  open: boolean;
  items: Conversation[];
  currentId: string | null;
  /** What a new question is about. */
  record: AskRecordRef | null;
  scope: "record" | "library";
  language: AnswerLanguage;
  draft: string;
  pending: PendingQuestion | null;
  failed: FailedQuestion | null;
  /** The answer that has just come in, so only that one is animated and announced. */
  arrived: string | null;
  remaining: number | null;
  limit: number | null;
  /** Another account's storage, private mode, or a full disk: nothing is kept. */
  unsaved: boolean;
  records: Record<string, RecordState>;
}

const START: AssistantState = {
  owner: null,
  open: false,
  items: [],
  currentId: null,
  record: null,
  scope: "library",
  language: "auto",
  draft: "",
  pending: null,
  failed: null,
  arrived: null,
  remaining: null,
  limit: null,
  unsaved: false,
  records: {},
};

/** The server refuses a second question within 5 s; the wait happens here instead. */
const COOLDOWN_MS = 5_200;
/** Longer than the route can run, so only a dead connection reaches it. */
const TIMEOUT_MS = 60_000;

let state = START;
let readyAt = 0;
const listeners = new Set<() => void>();

const id = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export const recordKey = (r: AskResourceContext) => `${r.slugType}:${r.slug}`;

function set(patch: Partial<AssistantState>) {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  // Another tab asked, or deleted, a question.
  if (event.key === STORAGE_KEY && state.owner) set({ items: readConversations(localStorage, state.owner) });
}

function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}

export function useAssistant(): AssistantState {
  return useSyncExternalStore(subscribe, () => state, () => START);
}

function store(next: Conversation[], extra: Partial<AssistantState> = {}) {
  const kept = state.owner ? writeConversations(localStorage, state.owner, next) : false;
  set({ items: next, unsaved: !kept, ...extra });
}

export const currentConversation = (s: AssistantState) => s.items.find((c) => c.id === s.currentId) ?? null;

/** Who is signed in. A different account starts from nothing. */
export function setOwner(owner: string | null) {
  if (owner === state.owner) return;
  set({ ...START, open: state.open, record: state.record, scope: state.scope, draft: state.draft, owner, items: owner ? readConversations(localStorage, owner) : [] });
  if (!owner) return;
  void getRemainingAiQuota().then(({ remaining, limit, error }) => {
    if (!error && state.owner === owner) set({ remaining, limit });
  });
}

/** The record the reader is now looking at, or null on any other page. */
export function setRecord(record: AskRecordRef | null) {
  if (sameRecord(record, state.record)) return;
  const current = currentConversation(state);
  if (!record) {
    // A conversation keeps the record it is about after the reader leaves it.
    if (!current) set({ record: null, scope: "library" });
    return;
  }
  // "Find books about assessment", then opening one of them: the list stays,
  // and the book becomes something the next question can be about.
  if (current && !current.record) set({ record });
  else set({ record, scope: "record", currentId: null, failed: null });
}

export function setOpen(open: boolean) {
  set({ open });
}

export function setScope(scope: "record" | "library") {
  set({ scope });
}

export function setLanguage(language: AnswerLanguage) {
  set({ language });
}

export function setDraft(draft: string) {
  set({ draft });
}

/** `record`: what the page in front of the reader is about. */
export function startNew(record: AskRecordRef | null = state.record) {
  const readable = record && state.records[recordKey(record)] !== null;
  set({ currentId: null, failed: null, draft: "", record, scope: readable ? "record" : "library" });
}

export function openConversation(conversationId: string): boolean {
  const c = state.items.find((x) => x.id === conversationId);
  if (!c) return false;
  set({ currentId: c.id, record: c.record, scope: c.record ? c.scope : "library", failed: null, arrived: null });
  return true;
}

/** Deletes, and returns what puts it back. */
export function deleteConversation(conversationId: string): () => void {
  const removed = state.items.find((c) => c.id === conversationId);
  store(state.items.filter((c) => c.id !== conversationId), state.currentId === conversationId ? { currentId: null, failed: null } : {});
  return () => {
    if (removed) store(upsert(state.items, removed));
  };
}

export function setVerdict(turnId: string, verdict: "helpful" | "reported") {
  store(
    state.items.map((c) =>
      c.turns.some((t) => t.id === turnId)
        ? { ...c, turns: c.turns.map((t): AskTurn => (t.id === turnId && t.role === "assistant" ? { ...t, verdict } : t)) }
        : c,
    ),
  );
}

/** How much of this record the assistant can read. Asked once per record. */
export function loadRecord(record: AskResourceContext) {
  const key = recordKey(record);
  const known = state.records[key];
  if (known !== undefined && known !== "failed") return;
  const put = (value: RecordState) => set({ records: { ...state.records, [key]: value } });
  put("loading");
  fetch(`/api/ai/record?type=${record.slugType}&slug=${encodeURIComponent(record.slug)}`)
    .then(async (res) => {
      if (res.status === 404) {
        put(null);
        // Nothing to read in it, so its own scope would refuse every question.
        if (sameRecord(state.record, record)) set({ scope: "library" });
      } else put(res.ok ? ((await res.json()) as { record: AskRecord }).record : "failed");
    })
    .catch(() => put("failed"));
}

type Outcome = Extract<AskEvent, { type: "done" }> | { failure: AskFailure; refunded: boolean };

async function request(body: unknown, onStage: (stage: AskStage) => void): Promise<Outcome> {
  const failed = (input: Parameters<typeof classifyAskFailure>[0], refunded = false) => ({ failure: classifyAskFailure(input), refunded });
  let res: Response;
  try {
    res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return failed({ network: true });
  }
  if (!res.ok || !res.body) return failed({ status: res.status, body: await res.json().catch(() => null) });
  try {
    for await (const event of readAskEvents(res.body)) {
      if (event.type === "stage") onStage(event.stage);
      else if (event.type === "error") return failed({ status: 503, body: event }, event.refunded);
      else if (typeof event.response?.answer === "string") return event;
    }
  } catch {
    return failed({ network: true }); // cut off half way
  }
  return failed({ malformed: true, status: res.status });
}

export interface AskOptions {
  scope?: "record" | "library";
  /** Asked on its own: earlier turns are not sent with it. */
  fresh?: boolean;
  /** The interface language, for an answer whose language cannot be told. */
  uiLocale: AILocale;
}

/** Ask, and put the answer in the conversation it was asked in. */
export async function askQuestion(raw: string, options: AskOptions): Promise<void> {
  const text = raw.trim().slice(0, 500);
  if (!text || state.pending || !state.owner || state.remaining === 0) return;
  const owner = state.owner;
  const scope = options.scope ?? state.scope;
  const record = state.record;
  const existing = currentConversation(state);
  const base: Conversation = existing ?? { id: id(), title: text, scope, record, turns: [], updatedAt: 0 };
  const history = options.fresh
    ? [{ role: "user" as const, text }]
    : historyForRequest(base.turns, text);
  const pending: PendingQuestion = { conversationId: base.id, text, stage: "reading" };
  set({ scope, pending, failed: null, currentId: base.id });

  const body = {
    messages: history,
    progress: true,
    scope,
    ...(record ? { context: { slug: record.slug, slugType: record.slugType } } : {}),
    ...(state.language !== "auto" ? { locale: state.language } : {}),
  };
  const send = async () => {
    await wait(Math.max(0, readyAt - Date.now()));
    readyAt = Date.now() + COOLDOWN_MS;
    return request(body, (stage) => {
      if (state.owner === owner) set({ pending: { ...pending, stage } });
    });
  };
  let outcome = await send();
  // Another tab asked a moment ago. Waiting is what the message would say to do.
  if ("failure" in outcome && outcome.failure.kind === "cooldown") outcome = await send();
  if (state.owner !== owner) return; // signed out meanwhile

  if ("failure" in outcome) {
    set({
      pending: null,
      failed: { conversationId: base.id, text, fresh: !!options.fresh, failure: outcome.failure, refunded: outcome.refunded },
      ...(outcome.failure.kind === "quota" ? { remaining: 0 } : {}),
    });
    return;
  }
  const latest = state.items.find((c) => c.id === base.id) ?? base;
  const known = record && state.records[recordKey(record)];
  const answer = answerTurn(id(), outcome.response, options.uiLocale);
  const next: Conversation = {
    ...latest,
    scope,
    record: record && known && typeof known === "object" ? { ...record, title: known.title } : record,
    turns: [...latest.turns, { id: id(), role: "user", text }, answer],
    updatedAt: Date.now(),
  };
  store(upsert(state.items, next), { pending: null, remaining: outcome.remaining, arrived: answer.id });
}
