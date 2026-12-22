"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Maximize2, X } from "lucide-react";
import { BUTTON_SECONDARY } from "@/components/ui/record/styles";
import { langFor } from "@/lib/i18n/script";
import type { PublicationFigure } from "@/lib/publications";

/**
 * The article's figures, and the lightbox that enlarges them.
 *
 * ACCESSIBILITY IS THE HARD PART HERE, so it is worth stating what is
 * deliberate:
 *
 *  * Each figure's enlarge control is a real <button>, not a click handler on
 *    the image. An image with an onClick is invisible to the keyboard and
 *    announces nothing; the brief's "no inaccessible image-only interactions".
 *  * The lightbox is a <dialog> opened with showModal(), so the browser itself
 *    supplies the focus trap, the inert backdrop and Escape-to-close. Hand-
 *    rolled modals in this codebase would each have to re-implement all three,
 *    and would each get one of them wrong.
 *  * Focus returns to the button that opened it — <dialog> does this for us
 *    only if the opener is still in the DOM, which it is.
 *  * Left/Right arrows step between figures while the dialog is open, and the
 *    caption is the dialog's accessible name, so a screen reader announces
 *    which figure it moved to rather than just "dialog".
 *
 * ALT TEXT: `alt_text` when the cataloguer supplied one. When they did not,
 * the image is marked decorative (alt="") and the caption below it carries the
 * meaning — that is better than reading the caption twice, which is what
 * alt={caption} would produce for every screen-reader user.
 */
export default function PublicationFigures({
  figures,
  locale,
  labels,
}: {
  figures: PublicationFigure[];
  locale: string;
  labels: {
    /** "Figure {n}" */
    figureLabel: string;
    /** "View full size" */
    fullSize: string;
    close: string;
    previous: string;
    next: string;
    /** "Figure {n} of {total}" */
    position: string;
    credit: string;
  };
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const titleId = useId();

  const fill = useCallback(
    (template: string, values: Record<string, string | number>) =>
      Object.entries(values).reduce(
        (out, [key, value]) => out.replaceAll(`{${key}}`, String(value)),
        template,
      ),
    [],
  );

  const step = useCallback(
    (delta: number) => {
      setOpenIndex((current) => {
        if (current === null) return current;
        // Wraps, so a keyboard user at the last figure is not stuck.
        return (current + delta + figures.length) % figures.length;
      });
    },
    [figures.length],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (openIndex !== null && !dialog.open) dialog.showModal();
    if (openIndex === null && dialog.open) dialog.close();
  }, [openIndex]);

  useEffect(() => {
    if (openIndex === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") {
        event.preventDefault();
        step(1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        step(-1);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openIndex, step]);

  if (figures.length === 0) return null;

  const captionFor = (figure: PublicationFigure) =>
    (locale === "km" && figure.caption_km?.trim() ? figure.caption_km : figure.caption)?.trim() ||
    null;

  const stop = locale === "km" ? "។" : ".";
  const colon = locale === "km" ? "៖ " : ": ";

  const active = openIndex === null ? null : figures[openIndex];
  const activeCaption = active ? captionFor(active) : null;

  return (
    <>
      <ol className="mt-5 space-y-10">
        {figures.map((figure, index) => {
          const number = index + 1;
          const caption = captionFor(figure);
          return (
            <li key={figure.id}>
              <figure>
                <figcaption className="text-[15px] leading-[1.6] text-text-heading [&:lang(km)]:leading-[1.75]">
                  <span className="font-semibold text-brand">{fill(labels.figureLabel, { n: number })}{stop}</span>{" "}
                  {caption && <span lang={langFor(caption, locale) ?? undefined}>{caption}</span>}
                </figcaption>
                {/* A fixed-ratio frame with the image contained inside it. An
                    uploaded figure's size is not recorded, so this reserves the
                    space up front, and a tall or wide figure is letterboxed
                    rather than cropped. White in both themes: a chart's axes
                    are drawn for paper. */}
                <div className="relative mt-3 aspect-[16/10] w-full overflow-hidden rounded-lg border border-divider bg-white">
                  <Image
                    src={figure.image_url}
                    alt={figure.alt_text?.trim() || ""}
                    fill
                    sizes="(max-width: 1023px) 100vw, 1060px"
                    className="object-contain p-2"
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <p className="min-w-0 text-[13.5px] leading-[1.6] text-text-muted">
                    {figure.credit && `${labels.credit}${colon}${figure.credit}`}
                  </p>
                  {/* A real button, always visible; its name says which figure. */}
                  <button type="button" onClick={() => setOpenIndex(index)} className={BUTTON_SECONDARY}>
                    <Maximize2 aria-hidden="true" />
                    {labels.fullSize}
                    <span className="sr-only">: {fill(labels.figureLabel, { n: number })}</span>
                  </button>
                </div>
              </figure>
            </li>
          );
        })}
      </ol>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={() => setOpenIndex(null)}
        // Clicking the backdrop closes. The check is on the target being the
        // dialog element itself — the panel inside it stops the event from
        // ever reaching here, so a click on the image never closes the view.
        onClick={(event) => {
          if (event.target === dialogRef.current) setOpenIndex(null);
        }}
        className="max-h-[92vh] w-[min(1100px,94vw)] m-auto rounded-xl border border-divider bg-bg-surface p-0 text-text-body backdrop:bg-black/70 backdrop:backdrop-blur-sm"
      >
        {active && (
          <div className="flex max-h-[92vh] flex-col">
            <div className="flex items-start justify-between gap-4 border-b border-divider py-2 pl-5 pr-2">
              <p id={titleId} className="max-h-[22vh] min-w-0 overflow-y-auto py-2 text-[15px] leading-[1.6] text-text-heading [&:lang(km)]:leading-[1.75]">
                <span className="font-semibold text-brand">{fill(labels.figureLabel, { n: (openIndex ?? 0) + 1 })}{stop}</span>
                {activeCaption && ` ${activeCaption}`}
              </p>
              <button
                type="button"
                onClick={() => setOpenIndex(null)}
                aria-label={labels.close}
                className="focus-field inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-text-muted transition-colors hover:text-text-heading"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 items-center justify-center bg-white p-3">
              <Image
                src={active.image_url}
                alt={active.alt_text?.trim() || ""}
                width={1600}
                height={1200}
                sizes="94vw"
                className="max-h-[70vh] w-auto object-contain"
              />
            </div>

            {active.credit && (
              <p className="border-t border-divider px-5 py-2.5 text-[13.5px] leading-[1.6] text-text-muted">
                {labels.credit}{colon}{active.credit}
              </p>
            )}

            {figures.length > 1 && (
              <div className="flex items-center justify-between gap-3 border-t border-divider px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => step(-1)}
                  aria-label={labels.previous}
                  className="focus-field inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[14px] font-semibold text-text-muted transition-colors hover:text-brand"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  {labels.previous}
                </button>
                <p aria-live="polite" className="text-[13.5px] text-text-muted tabular-nums">
                  {fill(labels.position, { n: (openIndex ?? 0) + 1, total: figures.length })}
                </p>
                <button
                  type="button"
                  onClick={() => step(1)}
                  aria-label={labels.next}
                  className="focus-field inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[14px] font-semibold text-text-muted transition-colors hover:text-brand"
                >
                  {labels.next}
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
