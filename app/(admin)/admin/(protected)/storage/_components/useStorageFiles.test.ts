import { renderHook, waitFor, act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const list = vi.hoisted(() => vi.fn());
const search = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/storage", () => ({
  listStorageFilesAction: list,
  searchStorageFilesAction: search,
  resolveStorageUploadersAction: vi.fn(async () => ({ ok: true, data: {} })),
}));

import { useStorageFiles } from "./useStorageFiles";

const categories = [
  { folder: "books/health/book-1", files: 2, bytes: 10 },
  { folder: "posts", files: 4, bytes: 50 },
];
const page = (items: unknown[]) => ({ ok: true, data: { items, pagination: { cursor: 0, limit: 40, total: items.length, nextCursor: null } } });

beforeEach(() => {
  vi.clearAllMocks();
  search.mockResolvedValue(page([]));
  // What the live service answers for the folder above the named ones.
  list.mockImplementation(async (folder: string) =>
    folder
      ? page([{ type: "folder", name: "health", path: "books/health" }])
      : { ok: false, error: { code: "FORBIDDEN", message: "This key is not permitted to access that folder." } },
  );
});

describe("useStorageFiles", () => {
  it("opens the top without asking for the folder the storage key may not open", async () => {
    const { result } = renderHook(() => useStorageFiles(true, categories));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.loadError).toBeNull();
    expect(result.current.folders.map((f) => f.path)).toEqual(["books", "posts"]);
    expect(list).not.toHaveBeenCalled();
  });

  it("shows a folder's own folders once it is open", async () => {
    const { result } = renderHook(() => useStorageFiles(true, categories));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.openFolder("books"));
    await waitFor(() => expect(result.current.folders.map((f) => f.path)).toEqual(["books/health"]));
    expect(list).toHaveBeenCalledWith("books", expect.anything());
  });
});
