"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { usePresence } from "@/components/admin/shell/usePresence";

const WIDTH = 520;
const EDGE = 12;

/**
 * A record's title in a list: two lines at most. When there is more, "Show
 * full title" stands under it, and pointing at the title or pressing that
 * button opens the whole of it in a small card. The card is drawn at the end
 * of the page so that no table cuts it off.
 *
 * `children` is the title's own link or button, holding the title as text.
 */
export default function LongTitle({ title, children }: { title: string; children: React.ReactNode }) {
  const t = useTranslations("adminShell.longTitle");
  const id = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const [long, setLong] = useState(false);
  /** Pressed open stays until it is closed; pointed at, it goes with the pointer. */
  const [open, setOpen] = useState<"pointer" | "press" | null>(null);
  const [place, setPlace] = useState<React.CSSProperties>({});
  const { mounted, state } = usePresence(open !== null);

  useEffect(() => {
    const text = boxRef.current?.querySelector(".adm-clamp");
    if (!text || typeof ResizeObserver === "undefined") return;
    // One pixel of rounding is not a hidden line.
    const watch = new ResizeObserver(() => setLong(text.scrollHeight > text.clientHeight + 1));
    watch.observe(text);
    return () => watch.disconnect();
  }, [title]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function show(how: "pointer" | "press") {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return;
    const view = document.documentElement;
    const width = Math.min(WIDTH, view.clientWidth - 2 * EDGE);
    const up = view.clientHeight - rect.bottom < 220 && rect.top > view.clientHeight - rect.bottom;
    setPlace({
      width,
      left: Math.max(EDGE, Math.min(rect.left, view.clientWidth - width - EDGE)),
      ...(up ? { bottom: view.clientHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
      transformOrigin: up ? "0 100%" : "0 0",
    });
    setOpen(how);
  }
  // A short wait each way: passing over a list opens nothing, and the pointer
  // can cross the gap to the card to copy from it.
  function point(inside: boolean) {
    window.clearTimeout(timer.current);
    if (open === "press") return;
    timer.current = window.setTimeout(() => (inside ? show("pointer") : setOpen(null)), inside ? 220 : 160);
  }

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(null);
    const onPointerDown = (e: PointerEvent) => {
      if (!cardRef.current?.contains(e.target as Node) && !boxRef.current?.contains(e.target as Node)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const hover = {
    onPointerEnter: (e: React.PointerEvent) => long && e.pointerType === "mouse" && point(true),
    onPointerLeave: (e: React.PointerEvent) => long && e.pointerType === "mouse" && point(false),
  };

  return (
    <div ref={boxRef} className="adm-long" {...hover}>
      {children}
      {long && (
        <button
          type="button"
          className="adm-long-more"
          aria-expanded={open !== null}
          aria-controls={open ? id : undefined}
          onClick={() => {
            window.clearTimeout(timer.current);
            if (open === "press") setOpen(null);
            else show("press");
          }}
        >
          {t("show")}
        </button>
      )}
      {mounted &&
        createPortal(
          <div ref={cardRef} id={id} role="note" className="adm-long-card" data-state={state} style={place} {...hover}>
            <p>{t("heading")}</p>
            <p dir="auto">{title}</p>
          </div>,
          document.body,
        )}
    </div>
  );
}
