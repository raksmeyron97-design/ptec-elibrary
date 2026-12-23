"use client";

// A reference number in the abstract opens a small box with the full
// reference, its DOI and a Google Scholar search, instead of throwing the
// reader to the end of the page.
//
// The numbers stay what AcademicText renders: real links to the reference
// list (`<a href="#reference-…" data-reference="…">`). This wrapper only
// intercepts a plain click or Enter on one, so without JavaScript, with a
// modifier key, or on paper, the link does what it always did.
//
// The box is not modal: the page behind stays readable. It opens in two ways:
//
//  * by click, Enter or tap: focus moves into it, and it stays until Close,
//    Escape, a press elsewhere or tabbing out. Escape and Close give focus
//    back to the number;
//  * by resting the mouse on a number: focus stays where it was, and the box
//    goes when the mouse has left both the number and the box. It never
//    replaces a box that was opened by click.

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { motionAllowed } from "@/lib/motion/motion";
import type { PublicationReference } from "@/lib/publications";
import { getReferenceTargetId } from "@/lib/publications/citations";
import { scholarSearchUrl } from "@/lib/publications/reference-links";

const BOX_WIDTH = 440;
/** Between the number and the box. */
const GAP = 8;

/** Milliseconds. The mouse has to rest, not pass, and may cross the gap to the box. */
const HOVER = { open: 120, move: 60, leave: 250 };
/** The length of `jr-box-out` in journal-motion.css. */
const CLOSING = 100;

type OpenBox = {
  index: number;
  top: number;
  left: number;
  width: number;
  /** Where the number is, from the box's left edge: the box grows out of it. */
  origin: string;
  /** Opened by click, Enter or tap, or taken over by the keyboard. */
  pinned: boolean;
  /** Fading out: already gone for the keyboard and for screen readers. */
  leaving?: boolean;
};

export default function CitationPopover({
  references,
  children,
}: {
  references: readonly PublicationReference[];
  children: ReactNode;
}) {
  const t = useTranslations("publicationDetail");
  const titleId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  /** The number whose box is open, and how it was opened; null when none is. */
  const openRef = useRef<{ link: HTMLAnchorElement; pinned: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [box, setBox] = useState<OpenBox | null>(null);
  const isOpen = box !== null && !box.leaving;

  const close = useCallback((returnFocus: boolean) => {
    clearTimeout(timer.current);
    const link = openRef.current?.link;
    openRef.current = null;
    setBox((b) => (b && motionAllowed() ? { ...b, leaving: true } : null));
    if (returnFocus) link?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const numberAt = (target: EventTarget | null) => {
      const link = (target as Element | null)?.closest?.<HTMLAnchorElement>("a[data-reference]") ?? null;
      const index = link ? references.findIndex((r) => r.id === link.dataset.reference) : -1;
      return link && index !== -1 ? { link, index } : null;
    };

    const show = ({ link, index }: { link: HTMLAnchorElement; index: number }, pinned: boolean) => {
      clearTimeout(timer.current);
      openRef.current = { link, pinned };
      const outer = wrap.getBoundingClientRect();
      const at = link.getBoundingClientRect();
      const width = Math.min(BOX_WIDTH, outer.width);
      const left = Math.max(0, Math.min(at.left - outer.left - 24, outer.width - width));
      setBox({
        index,
        width,
        left,
        top: at.bottom - outer.top + GAP,
        origin: `${at.left - outer.left - left + at.width / 2}px 0`,
        pinned,
      });
    };

    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const number = numberAt(event.target);
      if (!number) return;
      event.preventDefault();
      show(number, true);
    };

    // One timer: whatever the mouse did last is what happens.
    const later = (run: () => void, ms: number) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(run, ms);
    };
    const onOver = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || openRef.current?.pinned) return;
      if (boxRef.current?.contains(event.target as Node)) return clearTimeout(timer.current);
      const number = numberAt(event.target);
      if (!number) return;
      if (openRef.current?.link === number.link) return clearTimeout(timer.current);
      later(() => show(number, false), openRef.current ? HOVER.move : HOVER.open);
    };
    const onOut = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || openRef.current?.pinned) return;
      if (!numberAt(event.target) && !boxRef.current?.contains(event.target as Node)) return;
      if (openRef.current) later(() => close(false), HOVER.leave);
      else clearTimeout(timer.current);
    };

    wrap.addEventListener("click", onClick);
    wrap.addEventListener("pointerover", onOver);
    wrap.addEventListener("pointerout", onOut);
    return () => {
      clearTimeout(timer.current);
      wrap.removeEventListener("click", onClick);
      wrap.removeEventListener("pointerover", onOver);
      wrap.removeEventListener("pointerout", onOut);
    };
  }, [references, close]);

  // A box opened by the mouse does not scroll the page, so where there is no
  // room under the number it opens above it.
  const index = box?.index;
  const pinned = box?.pinned;
  useLayoutEffect(() => {
    const link = openRef.current?.link;
    const wrap = wrapRef.current;
    if (index === undefined || pinned || !link || !wrap || !boxRef.current) return;
    const height = boxRef.current.offsetHeight;
    const at = link.getBoundingClientRect();
    if (at.bottom + GAP + height <= window.innerHeight || at.top - GAP - height < 0) return;
    const top = at.top - wrap.getBoundingClientRect().top - GAP - height;
    setBox((b) => b && { ...b, top, origin: b.origin.replace(/ 0$/, " 100%") });
  }, [index, pinned]);

  // Keyed on the index too: a second number moves the open box, and focus
  // follows it there.
  useEffect(() => {
    if (index === undefined || !pinned || boxRef.current?.contains(document.activeElement)) return;
    boxRef.current?.focus({ preventScroll: true });
    boxRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [index, pinned]);

  const leaving = box?.leaving;
  useEffect(() => {
    if (!leaving) return;
    const gone = setTimeout(() => setBox((b) => (b?.leaving ? null : b)), CLOSING);
    return () => clearTimeout(gone);
  }, [leaving]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!boxRef.current?.contains(target) && !openRef.current?.link.contains(target)) close(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(openRef.current?.pinned ?? false);
    };
    // The box is placed from measurements that a new width makes wrong.
    const onResize = () => close(false);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    };
  }, [isOpen, close]);

  const reference = box ? references[box.index] : null;
  const showInList = (id: string) => {
    close(false);
    // The address already names this entry, so the browser will not say it changed.
    if (window.location.hash === `#${getReferenceTargetId(id)}`) window.dispatchEvent(new HashChangeEvent("hashchange"));
  };
  const link = "focus-field inline-flex min-h-8 items-center rounded-sm font-medium text-brand hover:underline";

  return (
    <div ref={wrapRef} className="relative">
      {children}
      {box && reference && (
        <div
          // A new number is a new box, so it opens there.
          key={box.index}
          ref={boxRef}
          role="dialog"
          inert={box.leaving}
          aria-labelledby={titleId}
          tabIndex={-1}
          // The keyboard has come in: the mouse no longer decides when it closes.
          onFocus={() => {
            if (!openRef.current || openRef.current.pinned) return;
            openRef.current.pinned = true;
            setBox((b) => b && { ...b, pinned: true });
          }}
          onBlur={(event) => {
            const next = event.relatedTarget as Node | null;
            if (next && !event.currentTarget.contains(next)) close(false);
          }}
          style={{ top: box.top, left: box.left, width: box.width, transformOrigin: box.origin }}
          className="jr-box absolute z-10 scroll-mb-28 scroll-mt-[calc(var(--ptec-sticky-top)+4rem)] rounded-lg border border-border-strong bg-bg-surface px-4 pb-2.5 pt-1.5 text-[14.5px] leading-[1.6] text-text-heading shadow-lg outline-none print:hidden"
        >
          <div className="flex items-center justify-between gap-3">
            <p id={titleId} className="font-semibold text-brand">
              {t("citationReference", { number: box.index + 1 })}
            </p>
            <button
              type="button"
              onClick={() => close(true)}
              aria-label={t("close")}
              className="focus-field -mr-2.5 inline-flex size-11 cursor-pointer items-center justify-center rounded-lg text-text-muted hover:text-text-heading"
            >
              <X className="size-[18px]" aria-hidden="true" />
            </button>
          </div>
          <p className="[overflow-wrap:anywhere]">{reference.text}</p>
          <div className="mt-1.5 flex flex-wrap gap-x-5 text-[14px]">
            {reference.doi && (
              <a href={`https://doi.org/${reference.doi}`} target="_blank" rel="noopener noreferrer" className={link}>
                {t("referenceOpenDoi")}
                <span className="sr-only"> ({t("opensNewTab")})</span>
              </a>
            )}
            <a href={scholarSearchUrl(reference)} target="_blank" rel="noopener noreferrer" className={link}>
              {t("referenceScholar")}
              <span className="sr-only"> ({t("opensNewTab")})</span>
            </a>
            <a href={`#${getReferenceTargetId(reference.id)}`} onClick={() => showInList(reference.id)} className={link}>
              {t("referenceShowInList")}
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
