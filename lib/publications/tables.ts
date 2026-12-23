// lib/publications/tables.ts
//
// What an article table IS: the one definition the save action, the article
// page and the CSV download share. Pure and browser-safe.
//
// Cells are plain text. Nothing here parses or escapes HTML, because nothing
// may render a cell as HTML: React prints the text as it was typed.

import { escapeCsvCell } from "@/lib/export/csv";

export interface PublicationTable {
  id: string;
  caption: string | null;
  caption_km: string | null;
  notes: string | null;
  credit: string | null;
  /** One entry per column. */
  header: string[];
  /** Every row is exactly as long as `header`. */
  rows: string[][];
  sort_order: number;
}

export interface PublicationTableInput {
  caption?: string | null;
  caption_km?: string | null;
  notes?: string | null;
  credit?: string | null;
  header: string[];
  rows: string[][];
}

/** Migration 0191 repeats the column and row counts as CHECK constraints. */
export const TABLE_LIMITS = {
  tables: 20,
  columns: 20,
  rows: 200,
  cellChars: 1_000,
  totalChars: 50_000,
  captionChars: 500,
  notesChars: 2_000,
  creditChars: 500,
} as const;

export type TableProblem =
  | "too_many_tables"
  | "not_a_table"
  | "empty"
  | "too_many_columns"
  | "too_many_rows"
  | "row_too_long"
  | "cell_too_long"
  | "table_too_large"
  | "text_too_long";

export type TableCheck =
  | { ok: true; table: Required<PublicationTableInput> }
  | { ok: false; problem: TableProblem };

// Control characters other than tab and line breaks. NUL in particular cannot
// be stored in jsonb at all.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const clean = (s: string) => s.replace(/\r\n?/g, "\n").replace(CONTROL, "").trim();

const isTextRow = (v: unknown): v is string[] => Array.isArray(v) && v.every((c) => typeof c === "string");

/**
 * Validate and normalise one table. Rows shorter than the header are filled
 * with empty cells and blank rows are dropped, because that is how a pasted
 * spreadsheet arrives; anything that would LOSE a cell is refused instead.
 */
export function checkTable(input: unknown): TableCheck {
  const fail = (problem: TableProblem): TableCheck => ({ ok: false, problem });
  if (!input || typeof input !== "object") return fail("not_a_table");
  const raw = input as Record<string, unknown>;
  if (!isTextRow(raw.header) || !Array.isArray(raw.rows) || !raw.rows.every(isTextRow)) return fail("not_a_table");
  // Counted before anything is copied, so an oversized payload costs nothing.
  if (raw.header.length > TABLE_LIMITS.columns) return fail("too_many_columns");
  if (raw.rows.length > TABLE_LIMITS.rows) return fail("too_many_rows");

  const header = raw.header.map(clean);
  const rows = (raw.rows as string[][]).map((r) => r.map(clean)).filter((r) => r.some(Boolean));
  if (!header.some(Boolean) || rows.length === 0) return fail("empty");
  if (rows.some((r) => r.slice(header.length).some(Boolean))) return fail("row_too_long");

  const cells = [header, ...rows].flat();
  if (cells.some((c) => c.length > TABLE_LIMITS.cellChars)) return fail("cell_too_long");
  if (cells.reduce((n, c) => n + c.length, 0) > TABLE_LIMITS.totalChars) return fail("table_too_large");

  const text = (v: unknown) => (typeof v === "string" && clean(v)) || null;
  const caption = text(raw.caption);
  const caption_km = text(raw.caption_km);
  const notes = text(raw.notes);
  const credit = text(raw.credit);
  if (
    [caption, caption_km].some((c) => c && c.length > TABLE_LIMITS.captionChars) ||
    (notes && notes.length > TABLE_LIMITS.notesChars) ||
    (credit && credit.length > TABLE_LIMITS.creditChars)
  ) {
    return fail("text_too_long");
  }

  return {
    ok: true,
    table: {
      caption,
      caption_km,
      notes,
      credit,
      header,
      rows: rows.map((r) => header.map((_, i) => r[i] ?? "")),
    },
  };
}

/** Every table of one article, or the first problem and the table that has it (0-based). */
export function checkTables(
  input: unknown,
): { ok: true; tables: Required<PublicationTableInput>[] } | { ok: false; problem: TableProblem; index: number } {
  if (!Array.isArray(input)) return { ok: false, problem: "not_a_table", index: 0 };
  if (input.length > TABLE_LIMITS.tables) return { ok: false, problem: "too_many_tables", index: TABLE_LIMITS.tables };
  const tables: Required<PublicationTableInput>[] = [];
  for (const [index, item] of input.entries()) {
    const check = checkTable(item);
    if (!check.ok) return { ok: false, problem: check.problem, index };
    tables.push(check.table);
  }
  return { ok: true, tables };
}

/** A stored row, or null when it is not a table the page can draw. */
export function mapRowToTable(row: Record<string, unknown>): PublicationTable | null {
  const check = checkTable(row);
  if (!check.ok) return null;
  return { id: String(row.id), sort_order: Number(row.sort_order) || 0, ...check.table };
}

const BLANK = /^[\p{Pd}−.]*$/u;

/**
 * Which columns hold numbers, and so line up on the right: every filled cell
 * has a digit and no letters ("64%", "12 (28)", "3.1 ± 0.2", "០,៥"). A dash or
 * an empty cell means "no value" and decides nothing. The first column names
 * its rows, so it always stays on the left.
 */
export function numericColumns(header: string[], rows: string[][]): boolean[] {
  return header.map((_, i) => {
    if (i === 0) return false;
    const filled = rows.map((r) => r[i]).filter((c) => !BLANK.test(c));
    return filled.length > 0 && filled.every((c) => /\p{Nd}/u.test(c) && !/\p{L}/u.test(c));
  });
}

/** A signed number or a lone dash: neither can start a formula. */
const PLAIN_VALUE = /^[+-]?\d[\d.,]*%?$|^-$/;

/**
 * The table as a CSV file. Quoting and the spreadsheet-formula guard are
 * lib/export/csv's. A negative number is not a formula and stays a number:
 * guarding it would turn "-0.42" into text in the reader's spreadsheet.
 */
export function tableToCsv(table: Pick<PublicationTable, "header" | "rows">): string {
  const line = (row: string[]) => row.map((c) => (!PLAIN_VALUE.test(c) ? escapeCsvCell(c) : c.includes(",") ? `"${c}"` : c)).join(",");
  // The BOM is what makes Excel read Khmer as UTF-8.
  return `\uFEFF${[table.header, ...table.rows].map(line).join("\r\n")}\r\n`;
}
