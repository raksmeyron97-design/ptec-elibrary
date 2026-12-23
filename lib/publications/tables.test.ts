import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TABLE_LIMITS, checkTable, checkTables, mapRowToTable, numericColumns, tableToCsv } from "./tables";

const good = { header: ["Group", "Score"], rows: [["A", "64%"], ["B", "71%"]] };

describe("checkTable", () => {
  it("keeps a plain table and trims its text", () => {
    expect(checkTable({ ...good, caption: " Scores ", notes: "" })).toEqual({
      ok: true,
      table: { ...good, caption: "Scores", caption_km: null, notes: null, credit: null },
    });
  });

  it("fills short rows, drops blank ones, and never drops a cell that holds something", () => {
    const check = checkTable({ header: ["a", "b"], rows: [["1"], ["", " "], ["1", "2", ""]] });
    expect(check.ok && check.table.rows).toEqual([["1", ""], ["1", "2"]]);
    expect(checkTable({ header: ["a", "b"], rows: [["1", "2", "3"]] })).toEqual({ ok: false, problem: "row_too_long" });
  });

  it("keeps markup as the text it is", () => {
    const cell = "<img src=x onerror=alert(1)>";
    const check = checkTable({ header: ["a"], rows: [[cell]] });
    expect(check.ok && check.table.rows[0][0]).toBe(cell);
  });

  it("removes control characters jsonb cannot store", () => {
    const check = checkTable({ header: ["a\u0000"], rows: [["x\u0007\r\ny"]] });
    expect(check.ok && [check.table.header, check.table.rows]).toEqual([["a"], [["x\ny"]]]);
  });

  it.each([
    ["not_a_table", null],
    ["not_a_table", { header: "a", rows: [["1"]] }],
    ["not_a_table", { header: ["a"], rows: "1" }],
    ["not_a_table", { header: ["a"], rows: [[1]] }],
    ["not_a_table", { header: ["a"], rows: [{ a: "1" }] }],
    ["empty", { header: ["", ""], rows: [["1", "2"]] }],
    ["empty", { header: ["a"], rows: [[""]] }],
    ["empty", { header: [], rows: [] }],
    ["too_many_columns", { header: Array(TABLE_LIMITS.columns + 1).fill("a"), rows: [["1"]] }],
    ["too_many_rows", { header: ["a"], rows: Array(TABLE_LIMITS.rows + 1).fill(["1"]) }],
    ["cell_too_long", { header: ["a"], rows: [["x".repeat(TABLE_LIMITS.cellChars + 1)]] }],
    ["table_too_large", { header: ["a"], rows: Array(51).fill(["x".repeat(1000)]) }],
    ["text_too_long", { ...good, caption_km: "ក".repeat(TABLE_LIMITS.captionChars + 1) }],
    ["text_too_long", { ...good, notes: "x".repeat(TABLE_LIMITS.notesChars + 1) }],
  ])("refuses %s", (problem, input) => {
    expect(checkTable(input)).toEqual({ ok: false, problem });
  });

  it("names the table that is wrong, and limits how many an article has", () => {
    expect(checkTables([good, { header: ["a"], rows: [] }])).toEqual({ ok: false, problem: "empty", index: 1 });
    expect(checkTables(Array(TABLE_LIMITS.tables + 1).fill(good))).toMatchObject({ ok: false, problem: "too_many_tables" });
    expect(checkTables([])).toEqual({ ok: true, tables: [] });
  });

  it("a stored row the page cannot draw is left out, not thrown", () => {
    expect(mapRowToTable({ id: "1", header: {}, rows: [] })).toBeNull();
    expect(mapRowToTable({ id: "1", sort_order: 3, ...good })).toMatchObject({ id: "1", sort_order: 3, header: good.header });
  });
});

describe("numericColumns", () => {
  const col = (...cells: string[]) => numericColumns(["", "x"], cells.map((c) => ["", c]))[1];
  it("lines numbers up on the right, in either script", () => {
    expect(col("42", "2.1", "64%", "12 (28)", "3.1 ± 0.2", "-0.4", "–", "")).toBe(true);
    expect(col("៤២", "៦៤%")).toBe(true);
  });
  it("leaves words, mixed columns and empty columns on the left", () => {
    expect(col("42", "none")).toBe(false);
    expect(col("Grade 5")).toBe(false);
    expect(col("", "–")).toBe(false);
  });
  it("never moves the first column, which names the rows", () => {
    expect(numericColumns(["Year"], [["2019"]])).toEqual([false]);
  });
});

describe("tableToCsv", () => {
  const cells = (...row: string[]) => tableToCsv({ header: ["h"], rows: [row] }).split("\r\n")[1];

  it("starts with a BOM and ends every row with CRLF", () => {
    expect(tableToCsv(good)).toBe("\uFEFFGroup,Score\r\nA,64%\r\nB,71%\r\n");
  });
  it.each(["=1+1", '=HYPERLINK("https://x.example")', "@SUM(A1)", "+cmd|' /C calc'!A0", "-2+3", "-A1", "+1+1", "-1,2+3"])(
    "no cell starts a formula: %s",
    (cell) => {
      expect(cells(cell).replace(/^"/, "")).toMatch(/^'/);
    },
  );
  it("guards the header too", () => {
    expect(tableToCsv({ header: ["=A1"], rows: [["x"]] })).toContain("\uFEFF'=A1\r\n");
  });
  it("a negative number stays a number", () => {
    expect(cells("-0.42", "+3", "-5%", "-", "-1,200")).toBe("-0.42,+3,-5%,-,\"-1,200\"");
  });
  it("quotes commas, quotes and line breaks", () => {
    expect(cells('a,b', 'say "hi"')).toBe('"a,b","say ""hi"""');
    expect(tableToCsv({ header: ["h"], rows: [["a\nb"]] })).toContain('"a\nb"');
  });
});

describe("migration 0191", () => {
  const sql = readFileSync("supabase/migrations/0191_publication_tables.sql", "utf8");
  const code = sql.replace(/--.*$/gm, "");
  it("is closed to public writes", () => {
    expect(code).toMatch(/enable row level security/);
    expect(code).toMatch(/revoke all on table public\.publication_tables from public, anon, authenticated/);
    expect(code.match(/\bgrant\b[^;]*/g)).toEqual(["grant select on table public.publication_tables to anon, authenticated"]);
    expect(code.match(/create policy[\s\S]*?;/g)).toHaveLength(1);
    expect(code).toMatch(/for select[\s\S]*is_published = true/);
  });
  it("repeats the validator's own limits", () => {
    expect(code).toContain(`jsonb_array_length(header) between 1 and ${TABLE_LIMITS.columns}`);
    expect(code).toContain(`jsonb_array_length(rows) between 1 and ${TABLE_LIMITS.rows}`);
  });
});
