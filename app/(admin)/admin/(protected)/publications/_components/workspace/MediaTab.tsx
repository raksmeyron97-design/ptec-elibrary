"use client";

import { memo, useCallback, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Plus, X } from "lucide-react";

import { ConfirmDialog } from "@/components/admin/kit";
import { ERROR_CLASS } from "@/components/admin/kit/form";
import { MAX_PUBLICATION_FIGURES } from "@/lib/publications";
import { gridFromClipboard, pasteGrid, readCsvFile, type Grid } from "@/lib/publications/table-import";
import { TABLE_LIMITS, checkTable, numericColumns } from "@/lib/publications/tables";
import { isSafeImageSrc } from "@/lib/safe-image-src";
import { clampStorageSegment } from "@/lib/storage/folder-name";
import { PAIR } from "../../../journals/_components/FormParts";
import { MUTED, RECORD_TITLE, SECONDARY } from "../../../journals/_components/styles";
import { FileButton, MoveButtons, PHONE_TEXT, PartHead, Quiet, TextField, moved, useTableProblem } from "./parts";
import { uploadViaAdminApi } from "./shared";
import { newFigure, newTable, type Edit, type FigureRow, type TableRow, type useArticleMedia } from "./use-article-media";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
/** Far more than TABLE_LIMITS lets a table hold; stops a wrong file before it is read. */
const MAX_CSV_BYTES = 2 * 1024 * 1024;
const FIGURES_ID = "article-figures";
const TABLES_ID = "article-tables";
const REMOVE = "focus-field min-h-11 cursor-pointer rounded-sm text-sm font-medium text-danger underline-offset-2 hover:underline";

type Media = ReturnType<typeof useArticleMedia>;

export default function MediaTab({ media, slug }: { media: Media; slug: string }) {
  const t = useTranslations("adminArticles.form.media");
  const unread = (rows: unknown[] | null) =>
    rows ? null : media.status === "loading" ? (
      <p role="status" className={`mt-4 border-t border-divider pt-4 ${MUTED}`}>
        {t("loading")}
      </p>
    ) : (
      <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-4">
        <p className="min-w-0 flex-1 basis-64 text-sm leading-6 text-danger-text [&:lang(km)]:leading-[1.75]">{t("loadFailed")}</p>
        <button type="button" className={SECONDARY} onClick={media.retry}>
          {t("retry")}
        </button>
      </div>
    );
  return (
    <>
      <Figures rows={media.figures} onEdit={media.editFigures} slug={slug}>
        {unread(media.figures)}
      </Figures>
      <Tables rows={media.tables} onEdit={media.editTables}>
        {unread(media.tables)}
      </Tables>
      <p className={`px-5 py-4 ${MUTED}`}>{t("licence")}</p>
    </>
  );
}

/** Asks before an item with something in it is removed; an empty one just goes. */
function useRemoval(headingId: string, onRemove: (key: string) => void) {
  const [asked, setAsked] = useState<{ key: string; n: number } | null>(null);
  const remove = (key: string) => {
    onRemove(key);
    setAsked(null);
    requestAnimationFrame(() => document.getElementById(headingId)?.focus());
  };
  return { asked, cancel: () => setAsked(null), remove, ask: (key: string, n: number, empty: boolean) => (empty ? remove(key) : setAsked({ key, n })) };
}

function Figures({
  rows,
  onEdit,
  slug,
  children,
}: {
  rows: FigureRow[] | null;
  onEdit: (edit: Edit<FigureRow>) => void;
  slug: string;
  children: React.ReactNode;
}) {
  const t = useTranslations("adminArticles.form.media");
  const tj = useTranslations("adminJournals");
  const [error, setError] = useState<string | null>(null);
  const removal = useRemoval(FIGURES_ID, (key) => onEdit((all) => all.filter((f) => f.key !== key)));
  const count = rows?.length ?? 0;
  const full = count >= MAX_PUBLICATION_FIGURES;
  const patch = (key: string, change: Partial<FigureRow>) => onEdit((all) => all.map((f) => (f.key === key ? { ...f, ...change } : f)));

  function check(files: File[]): boolean {
    const wrong = files.find((f) => !IMAGE_TYPES.includes(f.type));
    const big = files.find((f) => f.size > MAX_IMAGE_BYTES);
    setError(wrong ? t("wrongType", { name: wrong.name }) : big ? t("tooBig", { name: big.name }) : null);
    return !wrong && !big;
  }

  async function upload(file: File, n: number): Promise<string | null> {
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    // The slug may be Khmer or very long; a storage segment may be neither.
    const folder = clampStorageSegment(slug, "publication");
    try {
      return await uploadViaAdminApi(file, `publications/${folder}/figures/figure-${String(n).padStart(2, "0")}-${Date.now()}.${ext}`);
    } catch (e) {
      setError(t("uploadFailed", { name: file.name, reason: e instanceof Error ? e.message : String(e) }));
      return null;
    }
  }

  async function add(files: File[]) {
    if (!check(files)) return;
    if (count + files.length > MAX_PUBLICATION_FIGURES) {
      setError(t("tooManyFigures", { max: MAX_PUBLICATION_FIGURES }));
      return;
    }
    // Listed at once, so what is being uploaded can be seen and described.
    const waiting = files.map(() => ({ ...newFigure(), uploading: true }));
    onEdit((all) => [...all, ...waiting]);
    for (const [i, file] of files.entries()) {
      const url = await upload(file, count + i + 1);
      if (url) patch(waiting[i].key, { image_url: url, uploading: false });
      else onEdit((all) => all.filter((f) => f.key !== waiting[i].key));
    }
  }

  async function replace(figure: FigureRow, n: number, file: File) {
    if (!check([file])) return;
    patch(figure.key, { uploading: true });
    const url = await upload(file, n);
    // The old image stays when the new one could not be stored.
    patch(figure.key, url ? { image_url: url, uploading: false } : { uploading: false });
  }

  return (
    <Quiet className="px-5 py-6">
      <PartHead id={FIGURES_ID} title={t("figures")} hint={t("figuresHint")}>
        <FileButton accept={IMAGE_TYPES.join(",")} multiple disabled={!rows || full} onFiles={(files) => void add(files)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("addFigure")}
        </FileButton>
      </PartHead>
      {error && (
        <p role="alert" className={`${ERROR_CLASS} break-words`}>
          {error}
        </p>
      )}
      {children}
      {rows?.length === 0 && <p className={`mt-4 border-t border-divider pt-4 ${MUTED}`}>{t("noFigures")}</p>}
      {rows && rows.length > 0 && (
        <ol className="mt-4 divide-y divide-divider border-t border-divider">
          {rows.map((f, i) => {
            const n = i + 1;
            return (
              <li key={f.key} className="@container py-5 last:pb-0">
                <div className="grid gap-x-5 gap-y-4 @xl:grid-cols-[220px_minmax(0,1fr)]">
                  <div>
                    <div className="flex min-h-28 max-w-[320px] items-center justify-center overflow-hidden rounded-lg border border-divider bg-paper p-2">
                      {f.image_url && isSafeImageSrc(f.image_url) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={f.image_url} alt="" className="max-h-60 w-full object-contain" />
                      ) : null}
                      {f.uploading && !f.image_url && <span className={MUTED}>{t("imageUploading")}</span>}
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-3">
                      <FileButton accept={IMAGE_TYPES.join(",")} disabled={f.uploading} onFiles={([file]) => void replace(f, n, file)}>
                        {t("replaceImage")}
                        <span className="sr-only">: {t("figure", { n })}</span>
                      </FileButton>
                      {f.uploading && f.image_url && (
                        <span role="status" className={MUTED}>
                          {t("imageUploading")}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="@container min-w-0 space-y-5">
                    <ItemHead
                      title={t("figure", { n })}
                      onRemove={() => removal.ask(f.key, n, !f.image_url && !f.caption && !f.caption_km && !f.alt_text && !f.credit)}
                    >
                      <MoveButtons
                        id={`figure-${f.key}`}
                        index={i}
                        count={rows.length}
                        labels={{ up: t("upFigure", { n }), down: t("downFigure", { n }) }}
                        onMove={(by) => onEdit((all) => moved(all, i, by) ?? all)}
                      />
                    </ItemHead>
                    <div className={PAIR}>
                      <TextField label={t("caption")} lang="en" rows={2} value={f.caption} onChange={(v) => patch(f.key, { caption: v })} />
                      <TextField label={t("caption")} lang="km" rows={2} value={f.caption_km} onChange={(v) => patch(f.key, { caption_km: v })} />
                    </div>
                    <TextField label={t("altText")} value={f.alt_text} onChange={(v) => patch(f.key, { alt_text: v })} />
                    <TextField label={t("credit")} value={f.credit} onChange={(v) => patch(f.key, { credit: v })} />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <ConfirmDialog
        open={removal.asked !== null}
        title={t("removeFigureTitle", { n: removal.asked?.n ?? 0 })}
        description={t("removeBody")}
        confirmLabel={t("remove")}
        cancelLabel={tj("cancel")}
        onCancel={removal.cancel}
        onConfirm={() => removal.asked && removal.remove(removal.asked.key)}
      />
    </Quiet>
  );
}

function ItemHead({ title, onRemove, children }: { title: string; onRemove: () => void; children: React.ReactNode }) {
  const t = useTranslations("adminArticles.form.media");
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <h3 className={`${RECORD_TITLE} mr-auto`}>{title}</h3>
      {children}
      <button type="button" className={`${REMOVE} ml-2`} onClick={onRemove}>
        {t("remove")}
        <span className="sr-only">: {title}</span>
      </button>
    </div>
  );
}

function Tables({ rows, onEdit, children }: { rows: TableRow[] | null; onEdit: (edit: Edit<TableRow>) => void; children: React.ReactNode }) {
  const t = useTranslations("adminArticles.form.media");
  const tj = useTranslations("adminJournals");
  const problemText = useTableProblem();
  const [error, setError] = useState<string | null>(null);
  const removal = useRemoval(TABLES_ID, (key) => onEdit((all) => all.filter((x) => x.key !== key)));
  const full = (rows?.length ?? 0) >= TABLE_LIMITS.tables;

  function add(cells: Grid) {
    const table = newTable(cells);
    setError(null);
    onEdit((all) => [...all, table]);
    requestAnimationFrame(() => document.getElementById(`table-${table.key}`)?.querySelector("textarea")?.focus());
  }

  async function upload(file: File) {
    if (file.size > MAX_CSV_BYTES) {
      setError(problemText("table_too_large"));
      return;
    }
    const grid = await file.arrayBuffer().then(readCsvFile, () => null);
    if (!grid) {
      setError(t("csvUnreadable"));
      return;
    }
    const [header, ...body] = grid;
    const check = checkTable({ header, rows: body });
    if (check.ok) add(grid);
    else setError(problemText(check.problem));
  }

  return (
    <Quiet className="px-5 py-6">
      <PartHead id={TABLES_ID} title={t("tables")} hint={t("tablesHint")}>
        <FileButton accept=".csv,text/csv" disabled={!rows || full} onFiles={([file]) => void upload(file)}>
          {t("uploadCsv")}
        </FileButton>
        <button type="button" className={SECONDARY} disabled={!rows || full} onClick={() => add(Array.from({ length: 3 }, () => ["", "", ""]))}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("addTable")}
        </button>
      </PartHead>
      {full && <p className={`mt-2 ${MUTED}`}>{problemText("too_many_tables")}</p>}
      {error && (
        <p role="alert" className={ERROR_CLASS}>
          {error}
        </p>
      )}
      {children}
      {rows?.length === 0 && <p className={`mt-4 border-t border-divider pt-4 ${MUTED}`}>{t("noTables")}</p>}
      {rows && rows.length > 0 && (
        <ol className="mt-4 divide-y divide-divider border-t border-divider">
          {rows.map((table, i) => {
            const n = i + 1;
            const patch = (change: Partial<TableRow>) => onEdit((all) => all.map((x) => (x.key === table.key ? { ...x, ...change } : x)));
            const empty = !table.caption && !table.caption_km && !table.notes && !table.credit && !table.cells.flat().some((c) => c.trim());
            return (
              <li key={table.key} id={`table-${table.key}`} className="@container space-y-5 py-5 last:pb-0">
                <ItemHead title={t("table", { n })} onRemove={() => removal.ask(table.key, n, empty)}>
                  <MoveButtons
                    id={`table-${table.key}`}
                    index={i}
                    count={rows.length}
                    labels={{ up: t("upTable", { n }), down: t("downTable", { n }) }}
                    onMove={(by) => onEdit((all) => moved(all, i, by) ?? all)}
                  />
                </ItemHead>
                <div className={PAIR}>
                  <TextField label={t("caption")} lang="en" value={table.caption} onChange={(v) => patch({ caption: v })} />
                  <TextField label={t("caption")} lang="km" value={table.caption_km} onChange={(v) => patch({ caption_km: v })} />
                </div>
                <Cells tableKey={table.key} name={t("table", { n })} cells={table.cells} onEdit={onEdit} />
                <TextField label={t("notes")} rows={2} value={table.notes} onChange={(v) => patch({ notes: v })} />
                <TextField label={t("credit")} value={table.credit} onChange={(v) => patch({ credit: v })} />
              </li>
            );
          })}
        </ol>
      )}
      <ConfirmDialog
        open={removal.asked !== null}
        title={t("removeTableTitle", { n: removal.asked?.n ?? 0 })}
        description={t("removeBody")}
        confirmLabel={t("remove")}
        cancelLabel={tj("cancel")}
        onCancel={removal.cancel}
        onConfirm={() => removal.asked && removal.remove(removal.asked.key)}
      />
    </Quiet>
  );
}

/** The cells of one table. Row 0 is the header. */
function Cells({ tableKey, name, cells, onEdit }: { tableKey: string; name: string; cells: Grid; onEdit: (edit: Edit<TableRow>) => void }) {
  const t = useTranslations("adminArticles.form.media");
  const problemText = useTableProblem();
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const columns = cells[0].length;
  // One string, so a row draws again only when its own cells or a column's side change.
  const right = numericColumns(cells[0], cells.slice(1)).map(Number).join("");

  const change = useCallback(
    (edit: (cells: Grid) => Grid) => {
      setError(null);
      onEdit((all) => all.map((x) => (x.key === tableKey ? { ...x, cells: edit(x.cells) } : x)));
    },
    [onEdit, tableKey],
  );
  const setCell = useCallback(
    (row: number, col: number, text: string) => change((g) => g.map((r, y) => (y === row ? r.map((c, x) => (x === col ? text : c)) : r))),
    [change],
  );
  const removeRow = useCallback((row: number) => change((g) => g.filter((_, y) => y !== row)), [change]);
  /** Without this the focus falls out of the page when the pressed button goes. */
  const focusCell = (row: number, col: number) =>
    requestAnimationFrame(() => boxRef.current?.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`)?.focus());

  function paste(e: React.ClipboardEvent) {
    const cell = e.target as HTMLElement;
    if (cell.dataset.row === undefined) return;
    const grid = gridFromClipboard(e.clipboardData);
    // Ordinary text goes into the cell as it always does.
    if (!grid) return;
    e.preventDefault();
    const [row, col] = [Number(cell.dataset.row), Number(cell.dataset.col)];
    const next = pasteGrid(cells, grid, row, col);
    if (next[0].length > TABLE_LIMITS.columns || next.length - 1 > TABLE_LIMITS.rows) {
      // Nothing is cut off to make it fit.
      setError(problemText(next[0].length > TABLE_LIMITS.columns ? "too_many_columns" : "too_many_rows"));
      return;
    }
    change(() => next);
    setAnnouncement(t("pasted", { rows: grid.length, cols: grid[0].length }));
  }

  return (
    <div ref={boxRef}>
      <p id={`cells-${tableKey}`} className="mb-1.5 text-sm font-medium text-text-body">
        {t("contents")}
      </p>
      <p id={`cells-${tableKey}-hint`} className={`mb-2 ${MUTED}`}>
        {t("contentsHint")}
      </p>
      <div role="group" aria-label={`${name}: ${t("contents")}`} aria-describedby={`cells-${tableKey}-hint`} onPaste={paste} className="overflow-x-auto">
        <table role="presentation" className="w-full border-collapse text-sm">
          <tbody>
            {cells.map((row, y) => (
              <CellRow key={y} row={row} y={y} right={right} canRemove={cells.length > 2} onCell={setCell} onRemove={removeRow} />
            ))}
            {columns > 1 && (
              <tr>
                {cells[0].map((_, x) => (
                  <td key={x} className="text-center">
                    <button
                      type="button"
                      className="focus-field inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-text-muted hover:text-danger"
                      aria-label={t("removeColumn", { n: x + 1 })}
                      title={t("removeColumn", { n: x + 1 })}
                      onClick={() => {
                        change((g) => g.map((r) => r.filter((_, i) => i !== x)));
                        focusCell(0, Math.max(0, x - 1));
                      }}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {error && (
        <p role="alert" className={ERROR_CLASS}>
          {error}
        </p>
      )}
      <div className="mt-2.5 flex flex-wrap gap-2.5">
        <button
          type="button"
          className={SECONDARY}
          disabled={cells.length > TABLE_LIMITS.rows}
          onClick={() => {
            change((g) => [...g, g[0].map(() => "")]);
            focusCell(cells.length, 0);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("addRow")}
        </button>
        <button
          type="button"
          className={SECONDARY}
          disabled={columns >= TABLE_LIMITS.columns}
          onClick={() => {
            change((g) => g.map((r) => [...r, ""]));
            focusCell(0, columns);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("addColumn")}
        </button>
      </div>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}

const CellRow = memo(function CellRow({
  row,
  y,
  right,
  canRemove,
  onCell,
  onRemove,
}: {
  row: string[];
  y: number;
  right: string;
  canRemove: boolean;
  onCell: (row: number, col: number, text: string) => void;
  onRemove: (row: number) => void;
}) {
  const t = useTranslations("adminArticles.form.media");
  return (
    <tr>
      {row.map((text, x) => (
        <td key={x} className={`border border-divider p-0 align-top ${y === 0 ? "bg-paper" : ""}`}>
          <textarea
            rows={1}
            value={text}
            data-row={y}
            data-col={x}
            aria-label={y === 0 ? t("headerCell", { col: x + 1 }) : t("cell", { row: y, col: x + 1 })}
            onChange={(e) => onCell(y, x, e.target.value)}
            className={`focus-field block min-h-11 w-full min-w-28 resize-none border border-transparent bg-transparent px-2.5 py-2.5 leading-[22px] [field-sizing:content] ${PHONE_TEXT} ${
              y === 0 ? "font-semibold text-text-heading" : "text-text-body"
            } ${right[x] === "1" ? "text-right tabular-nums" : ""}`}
          />
        </td>
      ))}
      <td className="w-11 p-0 align-top">
        {y > 0 && canRemove && (
          <button
            type="button"
            className="focus-field inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-text-muted hover:text-danger"
            aria-label={t("removeRow", { n: y })}
            title={t("removeRow", { n: y })}
            onClick={(e) => {
              const box = e.currentTarget.closest("table");
              onRemove(y);
              requestAnimationFrame(() => box?.querySelector<HTMLElement>(`[data-row="${Math.max(1, y - 1)}"][data-col="0"]`)?.focus());
            }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </td>
    </tr>
  );
});
