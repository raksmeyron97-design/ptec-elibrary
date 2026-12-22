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
// The box is not modal: the page behind stays readable. Focus moves into it,
// Escape and Close give focus back to the number, and tabbing out or pressing
// elsewhere closes it.

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import type { PublicationReference } from "@/lib/publications";
import { getReferenceTargetId } from "@/lib/publications/citations";
import { scholarSearchUrl } from "@/lib/publications/reference-links";

const BOX_WIDTH = 440;

type OpenBox = { index: number; top: number; left: number; width: number };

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
  const anchorRef = useRef<HTMLAnchorElement | null>(null);
  const [box, setBox] = useState<OpenBox | null>(null);
  const isOpen = box !== null;

  const close = useCallback((returnFocus: boolean) => {
    setBox(null);
    if (returnFocus) anchorRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest<HTMLAnchorElement>("a[data-reference]");
      const index = link ? references.findIndex((r) => r.id === link.dataset.reference) : -1;
      if (!link || index === -1) return;
      event.preventDefault();
      anchorRef.current = link;
      const outer = wrap.getBoundingClientRect();
      const at = link.getBoundingClientRect();
      const width = Math.min(BOX_WIDTH, outer.width);
      setBox({
        index,
        width,
        top: at.bottom - outer.top + 8,
        left: Math.max(0, Math.min(at.left - outer.left - 24, outer.width - width)),
      });
    };
    wrap.addEventListener("click", onClick);
    return () => wrap.removeEventListener("click", onClick);
  }, [references]);

  // Keyed on the index too: a second number moves the open box, and focus
  // follows it there.
  const index = box?.index;
  useEffect(() => {
    if (index === undefined) return;
    boxRef.current?.focus({ preventScroll: true });
    boxRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [index]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!boxRef.current?.contains(target) && !anchorRef.current?.contains(target)) close(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(true);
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
  const link = "focus-field inline-flex min-h-8 items-center rounded-sm font-medium text-brand hover:underline";

  return (
    <div ref={wrapRef} className="relative">
      {children}
      {box && reference && (
        <div
          ref={boxRef}
          role="dialog"
          aria-labelledby={titleId}
          tabIndex={-1}
          onBlur={(event) => {
            const next = event.relatedTarget as Node | null;
            if (next && !event.currentTarget.contains(next)) close(false);
          }}
          style={{ top: box.top, left: box.left, width: box.width }}
          className="absolute z-10 scroll-mb-28 scroll-mt-[calc(var(--ptec-sticky-top)+4rem)] rounded-lg border border-border-strong bg-bg-surface px-4 pb-2.5 pt-1.5 text-[14.5px] leading-[1.6] text-text-heading shadow-lg outline-none print:hidden"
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
            <a href={`#${getReferenceTargetId(reference.id)}`} onClick={() => close(false)} className={link}>
              {t("referenceShowInList")}
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
