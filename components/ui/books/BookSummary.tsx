"use client";

// components/ui/books/BookSummary.tsx
//
// The book's summary, clamped on a phone with a "Read more" toggle. The whole
// text is always in the HTML — the clamp is CSS only — so crawlers and screen
// readers get all of it. The toggle appears only when the text actually
// overflows the clamp, and never from `lg` up, where nothing is clamped.

import { useEffect, useId, useRef, useState } from "react";

export default function BookSummary({
  text,
  moreLabel,
  lessLabel,
  className = "",
}: {
  text: string;
  moreLabel: string;
  lessLabel: string;
  className?: string;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    check();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <p id={id} ref={ref} className={`${className} ${expanded ? "" : "max-lg:line-clamp-6"}`}>
        {text}
      </p>
      {(overflows || expanded) && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded((value) => !value)}
          className="focus-field mt-1 inline-flex min-h-11 items-center text-[14px] font-semibold text-brand hover:underline lg:hidden"
        >
          {expanded ? lessLabel : moreLabel}
        </button>
      )}
    </>
  );
}
