// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { gridFromClipboard, parseDelimited, pasteGrid, readCsvFile } from "./table-import";

const clipboard = (data: Record<string, string>) => ({ getData: (type: string) => data[type] ?? "" });
const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

describe("parseDelimited", () => {
  it("keeps separators, quotes and line breaks inside a quoted cell", () => {
    expect(parseDelimited('Group,"Hours, a week"\r\n"A ""first""","2\n3"\r\n', ",")).toEqual([
      ["Group", "Hours, a week"],
      ['A "first"', "2\n3"],
    ]);
  });

  it("reads a quote in the middle of a cell as a quote", () => {
    expect(parseDelimited('5" pipe\tb', "\t")).toEqual([['5" pipe', "b"]]);
  });

  it("evens out short rows and drops the empty rows and columns around the block", () => {
    expect(parseDelimited("a,b,,\n1\n,,,\n\n", ",")).toEqual([
      ["a", "b"],
      ["1", ""],
    ]);
  });
});

describe("readCsvFile", () => {
  it("reads Khmer with or without a byte order mark", () => {
    const want = [["ក្រុម", "ចំនួន"], ["ក", "៤២"]];
    expect(readCsvFile(bytes("ក្រុម,ចំនួន\nក,៤២"))).toEqual(want);
    expect(readCsvFile(bytes("\uFEFFក្រុម,ចំនួន\nក,៤២"))).toEqual(want);
  });

  it("finds semicolons and tabs", () => {
    expect(readCsvFile(bytes("a;b\n1,5;2"))).toEqual([["a", "b"], ["1,5", "2"]]);
    expect(readCsvFile(bytes('"x,y"\tb\n1\t2'))).toEqual([["x,y", "b"], ["1", "2"]]);
  });

  it("refuses bytes that are not text instead of saving nonsense", () => {
    expect(readCsvFile(new Uint8Array([0x63, 0x61, 0x66, 0xe9]).buffer)).toBeNull();
    expect(readCsvFile(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0]).buffer)).toBeNull();
    expect(readCsvFile(bytes(" \n"))).toBeNull();
  });
});

describe("gridFromClipboard", () => {
  it("reads the table Word and Excel copy, merged cells once", () => {
    const html = `<html><body><p>before</p><table>
      <tr><td rowspan="2"><p>Group</p></td><td colspan="2"><b>Hours</b></td></tr>
      <tr><td>2023</td><td>2024</td></tr>
      <tr><td><p>A</p><p>first</p></td><td>2.1</td><td>3&nbsp;h<br>4</td></tr>
    </table></body></html>`;
    expect(gridFromClipboard(clipboard({ "text/html": html, "text/plain": "x" }))).toEqual([
      ["Group", "Hours", ""],
      ["", "2023", "2024"],
      ["A\nfirst", "2.1", "3 h\n4"],
    ]);
  });

  it("keeps markup in a cell as its text and runs none of it", () => {
    const html = `<table><tr><td><img src=x onerror="window.hit=1">a</td><td>&lt;b&gt;</td></tr></table>`;
    expect(gridFromClipboard(clipboard({ "text/html": html }))).toEqual([["a", "<b>"]]);
    expect("hit" in window).toBe(false);
  });

  it("falls back to tab-separated text, and leaves ordinary text to the browser", () => {
    expect(gridFromClipboard(clipboard({ "text/plain": "a\tb\n1\t2" }))).toEqual([["a", "b"], ["1", "2"]]);
    expect(gridFromClipboard(clipboard({ "text/plain": "one word" }))).toBeNull();
    expect(gridFromClipboard(clipboard({ "text/html": "<table><tr><td>one</td></tr></table>", "text/plain": "one" }))).toBeNull();
  });
});

describe("pasteGrid", () => {
  it("fills from the chosen cell, grows the table and keeps what is outside the block", () => {
    const start = [["a", "b"], ["1", "2"]];
    expect(pasteGrid(start, [["x", "y"], ["z", ""]], 1, 1)).toEqual([
      ["a", "b", ""],
      ["1", "x", "y"],
      ["", "z", ""],
    ]);
    expect(start).toEqual([["a", "b"], ["1", "2"]]);
  });
});
