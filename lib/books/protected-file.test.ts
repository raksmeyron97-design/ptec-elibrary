import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sourceDigest } from "@/lib/indexing/state";

vi.mock("server-only", () => ({}));
const move = vi.fn();
const metadata = vi.fn();
vi.mock("@/lib/storage-client", () => ({
  moveStorageFile: (...a: unknown[]) => move(...a),
  getStorageFileMetadata: (...a: unknown[]) => metadata(...a),
}));

import { placeBookFiles, placeFile } from "./protected-file";

const HOST = "https://storage-ptec.online/files/";
const KEY = "books/education/uid/a.pdf";
const actor = { actorId: "u" };
type Row = Record<string, unknown>;

/** Enough of PostgREST for these queries: filters, update…select, and one switchable fault. */
function fakeDb(tables: Record<string, Row[]>, fault?: { table: string; op: "select" | "update"; applied?: boolean }) {
  const from = (table: string) => {
    let op: "select" | "update" = "select";
    let patch: Row = {};
    const tests: ((r: Row) => boolean)[] = [];
    const run = () => {
      const hit = (tables[table] ?? []).filter((r) => tests.every((t) => t(r)));
      const broken = fault?.table === table && fault.op === op;
      if (op === "update" && (!broken || fault?.applied)) hit.forEach((r) => Object.assign(r, patch));
      return broken ? { data: null, error: { message: "boom" } } : { data: hit.map((r) => ({ ...r })), error: null };
    };
    const q = {
      select: () => q,
      limit: () => q,
      update: (p: Row) => ((op = "update"), (patch = p), q),
      eq: (c: string, v: unknown) => (tests.push((r) => r[c] === v), q),
      neq: (c: string, v: unknown) => (tests.push((r) => r[c] !== v), q),
      maybeSingle: async () => {
        const r = run();
        return { data: r.data?.[0] ?? null, error: r.error };
      },
      then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
    };
    return q;
  };
  return { from } as never;
}
const book = (url = HOST + KEY) => ({ book_files: [{ id: "f1", book_id: "b1", file_url: url }] as Row[] }) as Record<string, Row[]>;

beforeEach(() => {
  vi.stubEnv("ZIMA_API_URL", "https://api.storage-ptec.online");
  move.mockReset().mockImplementation(async (_a, key: string, folder: string) => ({
    ok: true,
    data: { storageKey: `${folder}/${key.split("/").pop()}` },
  }));
  metadata.mockReset().mockResolvedValue({ ok: false, error: { code: "NOT_FOUND" } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("placeBookFiles", () => {
  it("moves the file, then points the row, its index state and its health row at it", async () => {
    const t = book();
    t.resource_index_state = [{ record_type: "book", record_id: "b1", source_digest: sourceDigest(HOST + KEY) }];
    t.file_health = [{ record_type: "book", record_id: "b1", field: "file_url", url: HOST + KEY }];
    expect(await placeBookFiles(fakeDb(t), "b1", "protected", actor)).toEqual({ ok: true, moved: 1 });
    const url = `${HOST}protected/${KEY}`;
    expect(t.book_files[0].file_url).toBe(url);
    expect(t.resource_index_state[0].source_digest).toBe(sourceDigest(url));
    expect(t.file_health[0].url).toBe(url);

    expect(await placeBookFiles(fakeDb(t), "b1", "public", actor)).toEqual({ ok: true, moved: 1 });
    expect(t.book_files[0].file_url).toBe(HOST + KEY);
  });

  it("does nothing for a file already in place, or a book without one", async () => {
    expect(await placeBookFiles(fakeDb(book(`${HOST}protected/${KEY}`)), "b1", "protected", actor)).toEqual({ ok: true, moved: 0 });
    expect(await placeBookFiles(fakeDb({ book_files: [] }), "b1", "protected", actor)).toEqual({ ok: true, moved: 0 });
    expect(move).not.toHaveBeenCalled();
  });

  it("refuses when storage refuses, and leaves the row alone", async () => {
    move.mockResolvedValue({ ok: false, error: { code: "FORBIDDEN_PATH" } });
    const t = book();
    expect((await placeBookFiles(fakeDb(t), "b1", "protected", actor)).ok).toBe(false);
    expect(t.book_files[0].file_url).toBe(HOST + KEY);
  });

  it("refuses a file another book also uses", async () => {
    const t = book();
    t.book_files.push({ id: "f2", book_id: "b2", file_url: HOST + KEY });
    expect((await placeBookFiles(fakeDb(t), "b1", "protected", actor)).ok).toBe(false);
    expect(move).not.toHaveBeenCalled();
  });

  it("an unreadable file list is a refusal, never 'no files to protect'", async () => {
    const db = fakeDb(book(), { table: "book_files", op: "select" });
    expect((await placeBookFiles(db, "b1", "protected", actor)).ok).toBe(false);
  });

  it("puts the file back when the row could not be updated", async () => {
    const t = book();
    const r = await placeBookFiles(fakeDb(t, { table: "book_files", op: "update" }), "b1", "protected", actor);
    expect(r.ok).toBe(false);
    expect(move.mock.calls.map((c) => c[2])).toEqual(["protected/books/education/uid", "books/education/uid"]);
  });

  it("does not undo a row update that landed and only lost its answer", async () => {
    const t = book();
    const r = await placeBookFiles(fakeDb(t, { table: "book_files", op: "update", applied: true }), "b1", "protected", actor);
    expect(r).toEqual({ ok: true, moved: 1 });
    expect(move).toHaveBeenCalledTimes(1);
  });
});

describe("placeFile", () => {
  it("finishes a move an earlier run made but never recorded", async () => {
    move.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND" } });
    metadata.mockResolvedValue({ ok: true, data: { status: "active" } });
    expect(await placeFile(HOST + KEY, "protected", actor)).toEqual({ ok: true, url: `${HOST}protected/${KEY}`, moved: true });
    expect(metadata).toHaveBeenCalledWith(actor, `protected/${KEY}`);
  });

  it("a timed-out move counts only once the file is seen at its new place", async () => {
    vi.useFakeTimers();
    move.mockResolvedValue({ ok: false, error: { code: "TIMEOUT" } });
    const lost = placeFile(HOST + KEY, "protected", actor);
    await vi.runAllTimersAsync();
    expect((await lost).ok).toBe(false);

    metadata.mockResolvedValueOnce({ ok: false, error: { code: "NOT_FOUND" } }).mockResolvedValue({ ok: true, data: { status: "active" } });
    const late = placeFile(HOST + KEY, "protected", actor);
    await vi.runAllTimersAsync();
    expect((await late).ok).toBe(true);
  });

  it("refuses to call an outside file protected; a private legacy key already is", async () => {
    expect((await placeFile("https://pub-abc.r2.dev/a.pdf", "protected", actor)).ok).toBe(false);
    expect(await placeFile("books/legacy.pdf", "protected", actor)).toEqual({ ok: true, url: "books/legacy.pdf", moved: false });
  });

  it("does not believe a move that ended somewhere public", async () => {
    move.mockResolvedValue({ ok: true, data: { storageKey: KEY } });
    expect((await placeFile(HOST + KEY, "protected", actor)).ok).toBe(false);
  });
});
