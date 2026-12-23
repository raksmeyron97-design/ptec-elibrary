"use client";

import { useEffect, useRef, useState } from "react";
import { numericColumns, type PublicationTable } from "@/lib/publications/tables";

/**
 * One article table as a real <table>: column headings, and the first cell of
 * each row as that row's heading. Cells are printed as text, never as HTML.
 *
 * A table wider than its space scrolls inside its own frame, so the page never
 * scrolls sideways. The frame joins the Tab order only while it really scrolls:
 * a stop that does nothing is noise, and one that is missing hides columns
 * from a keyboard user.
 */
export default function ArticleTable({
  table,
  labelledBy,
  fullSize = false,
  className = "",
}: {
  table: PublicationTable;
  labelledBy: string;
  fullSize?: boolean;
  className?: string;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState({ x: false, y: false });

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => {
      const x = el.scrollWidth > el.clientWidth + 1;
      const y = el.scrollHeight > el.clientHeight + 1;
      setScrolls((now) => (now.x === x && now.y === y ? now : { x, y }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, []);

  const numeric = numericColumns(table.header, table.rows);
  const align = (i: number) => (numeric[i] ? "text-right tabular-nums" : "text-left");
  // Room for a column of sentences, which may break a word that is longer than
  // the column; without this it is squeezed to one word a line on a phone.
  const wordy = table.header.map((_, i) => table.rows.some((row) => row[i].length > 40));
  const width = (i: number) => (wordy[i] ? "min-w-56 [overflow-wrap:anywhere]" : "");
  // A short row name or a number stays on one line: "Waves 2–3" is one thing.
  const wrap = (text: string, i: number) => (text.length <= 24 && (i === 0 || numeric[i]) ? "whitespace-pre" : "whitespace-pre-line");
  const cell = `px-2.5 sm:px-3.5 ${fullSize ? "py-3.5" : "py-2.5"}`;
  const head = `${cell} border-b border-t-2 border-b-border-strong border-t-brand text-[14px] font-semibold leading-[1.5] text-text-heading [&:lang(km)]:leading-[1.75] ${
    fullSize ? "sticky top-0 bg-bg-surface" : ""
  }`;
  const body = `${cell} border-b border-divider align-top`;
  const reachable = scrolls.x || scrolls.y;

  return (
    <div
      ref={frame}
      {...(reachable ? { tabIndex: 0, role: "region", "aria-labelledby": labelledBy } : {})}
      data-scrolls-sideways={scrolls.x ? "" : undefined}
      className={`${className} focus-field overflow-auto ${fullSize ? "min-h-0 flex-1 px-4 py-4 sm:px-5" : "mt-3"}`}
    >
      <table
        aria-labelledby={labelledBy}
        className="w-full border-separate border-spacing-0 text-[15px] leading-[1.6] text-text-body [&:lang(km)]:leading-[1.75]"
      >
        <thead>
          <tr>
            {table.header.map((text, i) =>
              // An empty corner is not a heading; announcing it as one reads as a gap.
              text ? (
                <th key={i} scope="col" className={`${head} whitespace-pre-line ${width(i)} ${align(i)}`}>{text}</th>
              ) : (
                <td key={i} className={head} />
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, r) => (
            <tr key={r}>
              {row.map((text, i) =>
                i === 0 && text ? (
                  <th key={i} scope="row" className={`${body} ${wrap(text, i)} ${width(i)} text-left font-medium text-text-heading`}>{text}</th>
                ) : (
                  <td key={i} className={`${body} ${wrap(text, i)} ${width(i)} ${align(i)}`}>{text}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {fullSize && table.notes && <TableNotes notes={table.notes} />}
    </div>
  );
}

export function TableNotes({ notes }: { notes: string }) {
  return (
    <p className="mt-3 whitespace-pre-line text-[13.5px] leading-[1.6] text-text-muted [&:lang(km)]:leading-[1.75]">{notes}</p>
  );
}
