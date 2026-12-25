"use client";

import { useId, useLayoutEffect, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** A title on at most two lines. When that cuts it, a button shows the rest. */
export default function BookTitle({ title, as: Tag = "div" }: { title: string; as?: "div" | "h3" }) {
  const t = useTranslations("adminCatalog.ui");
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  const [open, setOpen] = useState(false);

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const measure = () => setCut(el.scrollHeight > el.clientHeight + 2);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [title, open]);

  return (
    <>
      <Tag className="adm-title">
        <span ref={ref} id={id} className={open ? undefined : "cat-clamp"}>
          {title}
        </span>
      </Tag>
      {cut && (
        <button type="button" className="adm-link cat-more" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {open ? t("hideTitle") : t("showTitle")}
        </button>
      )}
    </>
  );
}
