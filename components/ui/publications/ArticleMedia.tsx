"use client";

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { ArrowLeft, ArrowRight, Download, X } from "lucide-react";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/components/ui/record/styles";
import { langFor } from "@/lib/i18n/script";
import type { PublicationFigure } from "@/lib/publications";
import { tableToCsv, type PublicationTable } from "@/lib/publications/tables";
import ArticleTable from "./ArticleTable";

/**
 * The article's figures and tables, and the ONE full-size view they share, so
 * a reader can step from the last figure to the first table.
 *
 *  * It is a <dialog> opened with showModal(): the browser supplies the focus
 *    trap, the inert backdrop, Escape-to-close and focus back to the opener.
 *  * Left/Right step between items, except while the reader is inside a table
 *    that scrolls sideways, where those keys belong to the scrolling.
 *  * The caption names the dialog and is a live region, so a screen reader
 *    hears which item it moved to.
 */

/** Narrower on a phone, so Previous and Next share one row. */
const STEP = `${BUTTON_SECONDARY} max-sm:px-2.5 max-sm:text-[14px]`;

type Labels = {
  /** "Figure {n}" */
  figure: string;
  /** "Table {n}" */
  table: string;
  fullSize: string;
  downloadCsv: string;
  close: string;
  /** "Previous: {item}" */
  previous: string;
  /** "Next: {item}" */
  next: string;
  credit: string;
};

type Item = { id: string; name: string; caption: string | null; credit: string | null } & (
  | { kind: "figure"; figure: PublicationFigure }
  | { kind: "table"; table: PublicationTable; number: number }
);
export type FigureItem = Extract<Item, { kind: "figure" }>;
export type TableItem = Extract<Item, { kind: "table" }>;

type Media = {
  figures: FigureItem[];
  tables: TableItem[];
  locale: string;
  labels: Labels;
  open: (id: string) => void;
  downloadCsv: (item: TableItem) => void;
};

const MediaContext = createContext<Media | null>(null);

export function useArticleMedia(): Media {
  const media = useContext(MediaContext);
  if (!media) throw new Error("useArticleMedia must be used inside ArticleMediaProvider");
  return media;
}

/** "Figure 1. Caption" */
export function MediaCaption({ item, locale }: { item: Item; locale: string }) {
  return (
    <>
      <span className="font-semibold text-brand">
        {item.name}
        {locale === "km" ? "។" : "."}
      </span>
      {item.caption && <span lang={langFor(item.caption, locale) ?? undefined}> {item.caption}</span>}
    </>
  );
}

export function MediaCredit({ item, label, locale }: { item: Item; label: string; locale: string }) {
  return item.credit ? `${label}${locale === "km" ? "៖ " : ": "}${item.credit}` : null;
}

export default function ArticleMediaProvider({
  slug,
  figures,
  tables,
  locale,
  labels,
  children,
}: {
  slug: string;
  figures: PublicationFigure[];
  tables: PublicationTable[];
  locale: string;
  labels: Labels;
  children: React.ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [openId, setOpenId] = useState<string | null>(null);

  const items = useMemo<Item[]>(() => {
    const caption = (x: { caption: string | null; caption_km: string | null }) =>
      ((locale === "km" && x.caption_km?.trim()) || x.caption?.trim()) || null;
    return [
      ...figures.map((figure, i) => ({
        kind: "figure" as const,
        id: figure.id,
        name: labels.figure.replace("{n}", String(i + 1)),
        caption: caption(figure),
        credit: figure.credit,
        figure,
      })),
      ...tables.map((table, i) => ({
        kind: "table" as const,
        id: table.id,
        name: labels.table.replace("{n}", String(i + 1)),
        caption: caption(table),
        credit: table.credit,
        table,
        number: i + 1,
      })),
    ];
  }, [figures, tables, locale, labels.figure, labels.table]);

  // Made in the browser from cells the page already shows, so there is no
  // second public address for the data that would need its own access check.
  const downloadCsv = useCallback(
    (item: TableItem) => {
      const url = URL.createObjectURL(new Blob([tableToCsv(item.table)], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slug}-table-${item.number}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
    [slug],
  );

  const media = useMemo<Media>(
    () => ({
      figures: items.filter((i): i is FigureItem => i.kind === "figure"),
      tables: items.filter((i): i is TableItem => i.kind === "table"),
      locale,
      labels,
      open: setOpenId,
      downloadCsv,
    }),
    [items, locale, labels, downloadCsv],
  );

  const index = items.findIndex((i) => i.id === openId);
  const active = index < 0 ? null : items[index];
  const previous = index > 0 ? items[index - 1] : null;
  const next = active ? (items[index + 1] ?? null) : null;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (openId && !dialog.open) dialog.showModal();
    if (!openId && dialog.open) dialog.close();
    // Stepping to either end removes the button that was pressed.
    if (openId && !dialog.contains(document.activeElement)) closeRef.current?.focus();
  }, [openId]);

  function onKeyDown(event: React.KeyboardEvent) {
    if ((event.target as HTMLElement).closest("[data-scrolls-sideways]")) return;
    const to = event.key === "ArrowRight" ? next : event.key === "ArrowLeft" ? previous : null;
    if (!to) return;
    event.preventDefault();
    setOpenId(to.id);
  }

  return (
    <MediaContext.Provider value={media}>
      {children}
      {items.length > 0 && (
        <dialog
          ref={dialogRef}
          data-article-media=""
          aria-labelledby={titleId}
          onClose={() => setOpenId(null)}
          onKeyDown={onKeyDown}
          // The backdrop is the dialog element itself; the panel is inside it.
          onClick={(event) => {
            if (event.target === dialogRef.current) setOpenId(null);
          }}
          className="m-auto max-h-[92dvh] w-[min(1100px,94vw)] max-w-none rounded-xl border border-divider bg-bg-surface p-0 text-text-body backdrop:bg-black/70"
        >
          {active && (
            <div className="flex max-h-[calc(92dvh-2px)] flex-col">
              <div className="flex items-start justify-between gap-4 border-b border-divider py-2 pl-5 pr-2">
                <p
                  id={titleId}
                  aria-live="polite"
                  className="max-h-[22vh] min-w-0 overflow-y-auto py-2 text-[15px] leading-[1.6] text-text-heading [&:lang(km)]:leading-[1.75]"
                >
                  <MediaCaption item={active} locale={locale} />
                </p>
                <button
                  ref={closeRef}
                  type="button"
                  onClick={() => setOpenId(null)}
                  aria-label={labels.close}
                  className="focus-field inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-lg text-text-muted transition-colors hover:text-text-heading lg:size-11"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {active.kind === "figure" ? (
                <div className="flex min-h-0 flex-1 items-center justify-center bg-white p-3">
                  <Image
                    src={active.figure.image_url}
                    alt={active.figure.alt_text?.trim() || ""}
                    width={1600}
                    height={1200}
                    sizes="94vw"
                    className="max-h-[70vh] w-auto object-contain"
                  />
                </div>
              ) : (
                <ArticleTable key={active.id} table={active.table} labelledBy={titleId} fullSize />
              )}

              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-divider px-4 py-3 sm:px-5">
                <p className="min-w-0 text-[13.5px] leading-[1.6] text-text-muted">
                  <MediaCredit item={active} label={labels.credit} locale={locale} />
                </p>
                <div className="flex flex-wrap gap-2 sm:gap-2.5">
                  {previous && (
                    <button type="button" onClick={() => setOpenId(previous.id)} className={STEP}>
                      <ArrowLeft aria-hidden="true" />
                      {labels.previous.replace("{item}", previous.name)}
                    </button>
                  )}
                  {next && (
                    <button type="button" onClick={() => setOpenId(next.id)} className={STEP}>
                      {labels.next.replace("{item}", next.name)}
                      <ArrowRight aria-hidden="true" />
                    </button>
                  )}
                  {active.kind === "table" && (
                    <button type="button" onClick={() => downloadCsv(active)} className={BUTTON_PRIMARY}>
                      <Download aria-hidden="true" />
                      {labels.downloadCsv}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </dialog>
      )}
    </MediaContext.Provider>
  );
}
