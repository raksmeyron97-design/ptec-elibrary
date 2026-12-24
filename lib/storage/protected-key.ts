/**
 * Where a members-only book's file lives in storage (Institutional Book
 * Access, owner decision Q-C). Pure: string rules only.
 *
 * Everything under the storage server's /files is public. Its one exception is
 * the `protected/` category: /files refuses it for everyone, and the bytes are
 * served only by /api/protected-files, with a key. So "protected" is a fact
 * about the file's PLACE, and the whole question here is which place that is:
 *
 *   books/education/uid/book.pdf  ⇄  protected/books/education/uid/book.pdf
 *
 * The original folder is kept underneath, so moving back needs no memory.
 */

export const PROTECTED_CATEGORY = "protected";
const PREFIX = `${PROTECTED_CATEGORY}/`;

export type FilePlacement = "protected" | "public";

export function isProtectedKey(key: string): boolean {
  return key === PROTECTED_CATEGORY || key.startsWith(PREFIX);
}

/** The storage key (decoded) of a `/files/...` address, or null. */
export function storageKeyOf(fileUrl: string): string | null {
  try {
    const match = new URL(fileUrl).pathname.match(/^\/files\/(.+)$/);
    const key = match ? decodeURIComponent(match[1]) : null;
    if (!key || key.split("/").some((s) => s === "" || s === "." || s === "..")) return null;
    return key;
  } catch {
    return null;
  }
}

export function placementOf(key: string): FilePlacement {
  return isProtectedKey(key) ? "protected" : "public";
}

/** The folder this key belongs in for a placement. "" is the storage root. */
export function folderFor(key: string, placement: FilePlacement): string {
  const publicKey = isProtectedKey(key) ? key.slice(PREFIX.length) : key;
  const folder = publicKey.includes("/") ? publicKey.slice(0, publicKey.lastIndexOf("/")) : "";
  if (placement === "public") return folder;
  return folder ? PREFIX + folder : PROTECTED_CATEGORY;
}

/** The same address, naming another key on the same host. */
export function withStorageKey(fileUrl: string, key: string): string {
  return `${new URL(fileUrl).origin}/files/${key.split("/").map(encodeURIComponent).join("/")}`;
}
