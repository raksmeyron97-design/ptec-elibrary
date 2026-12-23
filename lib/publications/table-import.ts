// Reading a table out of what a cataloguer already has: cells copied from
// Excel or Word, or a CSV file. Browser code, but pure apart from DOMParser.
// Everything comes out as plain text cells; the limits are lib/publications/tables.ts's.

/** A block of cells, every row the same length. */
export type Grid = string[][];

/** Rows of equal length, without the empty rows and columns around the block. */
function tidy(rows: string[][]): Grid {
  const cells = rows.map((r) => r.map((c) => c.replace(/\r\n?/g, "\n").replace(/\u00A0/g, " ").trim()));
  while (cells.length && !cells[0].some(Boolean)) cells.shift();
  while (cells.length && !cells[cells.length - 1].some(Boolean)) cells.pop();
  const width = Math.max(0, ...cells.map((r) => r.findLastIndex(Boolean) + 1));
  return cells.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
}

/** RFC 4180 with any separator. A quote only opens a quoted cell at its start, as Excel writes it. */
export function parseDelimited(text: string, separator: "," | ";" | "\t"): Grid {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let started = false;
  const endCell = () => {
    row.push(cell);
    cell = "";
    started = false;
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && !started) {
      quoted = true;
      started = true;
    } else if (c === separator) endCell();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      endRow();
    } else {
      cell += c;
      started = true;
    }
  }
  if (cell || row.length > 0) endRow();
  return tidy(rows);
}

/** Excel writes semicolons where the comma is the decimal mark, so the first line decides. */
function separatorOf(text: string): "," | ";" | "\t" {
  const line = text.replace(/"(?:[^"]|"")*"/g, "").split(/\r?\n/).find((l) => l.trim()) ?? "";
  const count = (c: string) => line.split(c).length - 1;
  const [best] = ([",", ";", "\t"] as const).map((c) => ({ c, n: count(c) })).sort((a, b) => b.n - a.n);
  return best.n > 0 ? best.c : ",";
}

/** A CSV file's cells, or null when its bytes are not text this can read (an old Windows encoding, a workbook). */
export function readCsvFile(bytes: ArrayBuffer): Grid | null {
  const b = new Uint8Array(bytes);
  const encoding = b[0] === 0xff && b[1] === 0xfe ? "utf-16le" : b[0] === 0xfe && b[1] === 0xff ? "utf-16be" : "utf-8";
  let text: string;
  try {
    text = new TextDecoder(encoding, { fatal: true }).decode(b);
  } catch {
    return null;
  }
  if (text.includes("\0")) return null;
  const grid = parseDelimited(text, separatorOf(text));
  return grid.length > 0 ? grid : null;
}

/** The first table in copied HTML. The document is inert: nothing in it runs or loads. */
function gridFromHtml(html: string): Grid | null {
  const table = new DOMParser().parseFromString(html, "text/html").querySelector("table");
  if (!table) return null;
  const rows: string[][] = [];
  Array.from(table.rows).forEach((tr, r) => {
    rows[r] ??= [];
    let at = 0;
    for (const td of Array.from(tr.cells)) {
      // Skip the places a merged cell above already took.
      while (rows[r][at] !== undefined) at++;
      td.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
      const blocks = Array.from(td.querySelectorAll("p")).map((p) => p.textContent ?? "");
      const text = (blocks.length > 0 ? blocks : [td.textContent ?? ""])
        .map((t) => t.replace(/[^\S\n]+/g, " ").trim())
        .join("\n");
      // A merged cell keeps its text once; the places it covered stay blank.
      const across = Math.min(td.colSpan || 1, 50);
      const down = Math.min(td.rowSpan || 1, table.rows.length - r);
      for (let y = 0; y < down; y++) {
        rows[r + y] ??= [];
        for (let x = 0; x < across; x++) rows[r + y][at + x] = x === 0 && y === 0 ? text : "";
      }
      at += across;
    }
  });
  return tidy(rows.map((r) => Array.from(r, (c) => c ?? "")));
}

/**
 * The cells on the clipboard, or null when it holds ordinary text, which the
 * browser should paste itself. Excel and Word both put a table there as HTML.
 */
export function gridFromClipboard(data: Pick<DataTransfer, "getData">): Grid | null {
  const html = data.getData("text/html");
  const text = data.getData("text/plain");
  const grid =
    (/<table/i.test(html) ? gridFromHtml(html) : null) ?? (text.includes("\t") ? parseDelimited(text, "\t") : null);
  return grid && (grid.length > 1 || (grid[0]?.length ?? 0) > 1) ? grid : null;
}

/** Put a block into a table with its top left cell at (row, col), growing the table to fit. Row 0 is the header. */
export function pasteGrid(cells: Grid, grid: Grid, row: number, col: number): Grid {
  const width = Math.max(cells[0]?.length ?? 0, col + (grid[0]?.length ?? 0));
  const height = Math.max(cells.length, row + grid.length);
  return Array.from({ length: height }, (_, r) =>
    Array.from({ length: width }, (_, c) => grid[r - row]?.[c - col] ?? cells[r]?.[c] ?? ""),
  );
}
