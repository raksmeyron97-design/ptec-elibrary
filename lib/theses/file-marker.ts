// lib/theses/file-marker.ts
//
// Validators and scorers in this codebase take a thesis's `fileUrl`, but every
// one of them only asks whether it is SET — the admin form already passes the
// string "pending" while an upload is in flight. A thesis row read from the
// database carries `has_file` (0181), never the address (a storage URL Zima
// serves without credentials, readable only through lib/files/locations.ts).
//
// So a database row stands in for its address with this marker. It is not a
// URL, nothing may fetch or display it, and it must never be written back to
// the database — the admin editor, which DOES write `file_url`, is given the
// real address through the locations accessor instead.
//
// Pure and client-safe.

export const STORED_FILE_MARKER = "stored-file" as const;

/** A presence marker for a validator's `fileUrl`, from the row's has_file. */
export function fileMarker(hasFile: boolean | null | undefined): typeof STORED_FILE_MARKER | null {
  return hasFile === true ? STORED_FILE_MARKER : null;
}
