"use client";

// The article's figures and tables while they are edited. They live in tables
// of their own with replace-all saves, so each is written only when it was
// changed here, and never when its stored rows could not be read first.

import { useCallback, useEffect, useRef, useState } from "react";

import { loadPublicationMedia, savePublicationFigures, savePublicationTables } from "@/app/actions/publications";
import type { PublicationFigure } from "@/lib/publications";
import type { Grid } from "@/lib/publications/table-import";
import { checkTables, type PublicationTable, type PublicationTableInput, type TableProblem } from "@/lib/publications/tables";

export type FigureRow = {
  key: string;
  image_url: string;
  caption: string;
  caption_km: string;
  alt_text: string;
  credit: string;
  /** Its image is on the way to storage. */
  uploading?: boolean;
};

export type TableRow = {
  key: string;
  caption: string;
  caption_km: string;
  notes: string;
  credit: string;
  /** The first row holds the column names. */
  cells: Grid;
};

/** `null` rows: not read, or not readable. Nothing may be edited or saved over them. */
type Part<T> = { rows: T[] | null; changed: boolean };
type Media = { figures: Part<FigureRow>; tables: Part<TableRow> };
export type Edit<T> = (rows: T[]) => T[];

let keys = 0;
const newKey = () => `row-${++keys}`;

export const newFigure = (figure?: Partial<PublicationFigure>): FigureRow => ({
  key: newKey(),
  image_url: figure?.image_url ?? "",
  caption: figure?.caption ?? "",
  caption_km: figure?.caption_km ?? "",
  alt_text: figure?.alt_text ?? "",
  credit: figure?.credit ?? "",
});

export const newTable = (cells: Grid, table?: Partial<PublicationTable>): TableRow => ({
  key: newKey(),
  caption: table?.caption ?? "",
  caption_km: table?.caption_km ?? "",
  notes: table?.notes ?? "",
  credit: table?.credit ?? "",
  cells,
});

/** As the server takes it, without the columns nobody filled in. */
function toInput({ caption, caption_km, notes, credit, cells }: TableRow): PublicationTableInput {
  const used = (cells[0] ?? []).map((_, c) => cells.some((row) => row[c].trim()));
  const [header = [], ...rows] = cells.map((row) => row.filter((_, c) => used[c]));
  return { caption, caption_km, notes, credit, header, rows };
}

const isGrid = (v: unknown): v is Grid =>
  Array.isArray(v) && v.length > 0 && v.every((r) => Array.isArray(r) && r.length === v[0].length && r.every((c) => typeof c === "string"));

export type MediaProblem = { kind: "uploading" } | { kind: "table"; n: number; problem: TableProblem };

export function useArticleMedia(publicationId: string | null, onEdited: () => void) {
  const [media, setMedia] = useState<Media>(() => {
    // A new article has none; a stored one has not been read yet.
    const rows = publicationId ? null : [];
    return { figures: { rows, changed: false }, tables: { rows, changed: false } };
  });
  const [status, setStatus] = useState<"loading" | "ready">(publicationId ? "loading" : "ready");
  const mounted = useRef(true);

  const load = useCallback(async (id: string) => {
    setStatus("loading");
    const got = await loadPublicationMedia(id).catch(() => ({ figures: null, tables: null }));
    if (!mounted.current) return;
    // What was changed here, or restored from a kept copy, wins over the stored rows.
    setMedia((m) => ({
      figures: m.figures.changed ? m.figures : { rows: got.figures?.map((f) => newFigure(f)) ?? null, changed: false },
      tables: m.tables.changed ? m.tables : { rows: got.tables?.map((x) => newTable([x.header, ...x.rows], x)) ?? null, changed: false },
    }));
    setStatus("ready");
  }, []);

  // The article a new record becomes on its first save already has its rows here.
  const firstId = useRef(publicationId);
  useEffect(() => {
    mounted.current = true;
    if (firstId.current) void load(firstId.current);
    return () => {
      mounted.current = false;
    };
  }, [load]);

  const editFigures = useCallback(
    (edit: Edit<FigureRow>) => {
      setMedia((m) => (m.figures.rows ? { ...m, figures: { rows: edit(m.figures.rows), changed: true } } : m));
      onEdited();
    },
    [onEdited],
  );
  const editTables = useCallback(
    (edit: Edit<TableRow>) => {
      setMedia((m) => (m.tables.rows ? { ...m, tables: { rows: edit(m.tables.rows), changed: true } } : m));
      onEdited();
    },
    [onEdited],
  );

  /** What a kept copy of the form holds: only what was changed, and no figure still without its image. */
  const forDraft = () => ({
    ...(media.figures.changed && media.figures.rows ? { figures: media.figures.rows.filter((f) => f.image_url) } : {}),
    ...(media.tables.changed && media.tables.rows ? { tables: media.tables.rows } : {}),
  });

  const restore = useCallback((draft: Record<string, unknown>) => {
    const figures = Array.isArray(draft.figures) ? (draft.figures as FigureRow[]).filter((f) => f?.image_url).map((f) => newFigure(f)) : null;
    const tables = Array.isArray(draft.tables)
      ? (draft.tables as TableRow[]).filter((x) => isGrid(x?.cells)).map((x) => newTable(x.cells, x))
      : null;
    setMedia((m) => ({
      figures: figures ? { rows: figures, changed: true } : m.figures,
      tables: tables ? { rows: tables, changed: true } : m.tables,
    }));
  }, []);

  /** Asked before anything is saved, so a bad table cannot leave half a save behind. */
  function problem(): MediaProblem | null {
    if (media.figures.rows?.some((f) => f.uploading)) return { kind: "uploading" };
    if (!media.tables.changed || !media.tables.rows) return null;
    const check = checkTables(media.tables.rows.map(toInput));
    return check.ok ? null : { kind: "table", n: check.index + 1, problem: check.problem };
  }

  /** Write what was changed. Returns why it failed, or null. */
  async function save(id: string): Promise<string | null> {
    const { figures, tables } = media;
    // A part edited again while its save was on the way stays changed.
    if (figures.changed && figures.rows) {
      const res = await savePublicationFigures(
        id,
        figures.rows.map(({ image_url, caption, caption_km, alt_text, credit }) => ({ image_url, caption, caption_km, alt_text, credit })),
      );
      if (!res.success) return res.error ?? "";
      setMedia((m) => (m.figures === figures ? { ...m, figures: { ...figures, changed: false } } : m));
    }
    if (tables.changed && tables.rows) {
      const res = await savePublicationTables(id, tables.rows.map(toInput));
      if (!res.success) return "error" in res ? res.error : res.problem;
      setMedia((m) => (m.tables === tables ? { ...m, tables: { ...tables, changed: false } } : m));
    }
    return null;
  }

  return {
    status,
    figures: media.figures.rows,
    tables: media.tables.rows,
    editFigures,
    editTables,
    forDraft,
    restore,
    problem,
    save,
    retry: () => publicationId && void load(publicationId),
  };
}
