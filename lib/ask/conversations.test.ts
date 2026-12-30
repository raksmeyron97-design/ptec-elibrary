import { describe, expect, it } from "vitest";
import { MAX_CONVERSATIONS, MAX_TURNS, STORAGE_KEY, matches, readConversations, splitByDay, upsert, writeConversations, type Conversation } from "./conversations";

const make = (id: string, updatedAt = 1, over: Partial<Conversation> = {}): Conversation => ({
  id, title: `Question ${id}`, scope: "library", record: null, updatedAt, turns: [{ id: "q", role: "user", text: `Question ${id}` }], ...over,
});

function storage(limit = Infinity) {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => {
      if (v.length > limit) throw new Error("QuotaExceededError");
      data.set(k, v);
    },
  };
}

describe("stored conversations", () => {
  it("are never shown to another account on the same computer", () => {
    const s = storage();
    writeConversations(s, "student-a", [make("1")]);
    expect(readConversations(s, "student-a")).toHaveLength(1);
    expect(readConversations(s, "student-b")).toEqual([]);
  });

  it("read as empty when damaged, dropping only the damaged ones", () => {
    const s = storage();
    s.data.set(STORAGE_KEY, "{not json");
    expect(readConversations(s, "a")).toEqual([]);
    s.data.set(STORAGE_KEY, JSON.stringify({ owner: "a", items: [make("1"), { id: 2 }, null] }));
    expect(readConversations(s, "a").map((c) => c.id)).toEqual(["1"]);
  });

  it("keep the newest when storage is full, and say so when nothing was kept", () => {
    const items = [make("new", 9), make("mid", 5), make("old", 1), make("older", 0)];
    const s = storage(JSON.stringify({ owner: "a", items: items.slice(0, 2) }).length);
    expect(writeConversations(s, "a", items)).toBe(true);
    expect(readConversations(s, "a").map((c) => c.id)).toEqual(["new", "mid"]);
    expect(writeConversations(storage(1), "a", items)).toBe(false);
  });

  it("leave nothing behind once the last one is deleted", () => {
    const s = storage();
    writeConversations(s, "a", [make("1")]);
    writeConversations(s, "a", []);
    expect(s.data.has(STORAGE_KEY)).toBe(false);
  });
});

it("upsert replaces, sorts and bounds", () => {
  const many = Array.from({ length: MAX_CONVERSATIONS }, (_, i) => make(`c${i}`, i));
  const turns = Array.from({ length: MAX_TURNS + 5 }, (_, i) => ({ id: `${i}`, role: "user" as const, text: "x" }));
  const next = upsert(many, make("c3", 999, { turns }));
  expect(next).toHaveLength(MAX_CONVERSATIONS);
  expect(next[0].id).toBe("c3");
  expect(next[0].turns).toHaveLength(MAX_TURNS);
  expect(next.filter((c) => c.id === "c3")).toHaveLength(1);
});

it("matches the questions and the book, and splits today from earlier", () => {
  const c = make("1", 1, { record: { slug: "x", slugType: "book", title: "Child Psychology" } });
  expect([matches(c, "psychology"), matches(c, "question 1"), matches(c, "zzz"), matches(c, " ")]).toEqual([true, true, false, true]);
  const now = new Date(2026, 11, 30, 9).getTime();
  const split = splitByDay([make("t", now - 1000), make("y", now - 86_400_000)], now);
  expect([split.today.map((x) => x.id), split.earlier.map((x) => x.id)]).toEqual([["t"], ["y"]]);
});
