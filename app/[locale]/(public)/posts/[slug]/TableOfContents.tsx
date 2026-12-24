"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { play, prefersReducedMotion } from "@/lib/motion/play";

interface TocItem {
  id: string;
  text: string;
  lang?: string;
}

/** A section is the current one once its heading is this far from the top. */
const LINE = 180;

/** "On this page": the post's sections, with a marker beside the current one. */
export default function TableOfContents({ toc }: { toc: TocItem[] }) {
  const t = useTranslations("posts");
  const [active, setActive] = useState(toc[0]?.id ?? "");
  const hold = useRef(0);

  useEffect(() => {
    const headings = toc.map((item) => document.getElementById(item.id)).filter((el) => el !== null);
    if (headings.length === 0 || typeof IntersectionObserver === "undefined") return;
    // The observed area is everything above LINE, however far up, so a heading
    // is noticed as it crosses LINE even when a jump skips past it. Which
    // section is current is then read from where the headings are.
    const observer = new IntersectionObserver(
      () => {
        if (performance.now() < hold.current) return;
        const past = headings.filter((el) => el.getBoundingClientRect().top < LINE);
        setActive((past.at(-1) ?? headings[0]).id);
      },
      { rootMargin: `1000000px 0px ${LINE - window.innerHeight}px 0px` },
    );
    headings.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [toc]);

  const marker = useRef<HTMLSpanElement>(null);
  const was = useRef<{ top: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const row = marker.current?.closest("li");
    if (!row) return;
    const now = { top: row.offsetTop, height: row.offsetHeight };
    const from = was.current;
    was.current = now;
    if (!from || !now.height || from.top === now.top) return;
    play(
      marker.current,
      [
        { transformOrigin: "0 0", transform: `translateY(${from.top - now.top}px) scaleY(${from.height / now.height})` },
        { transformOrigin: "0 0", transform: "none" },
      ],
      220,
    );
  }, [active]);

  function go(e: React.MouseEvent<HTMLAnchorElement>, id: string) {
    const el = document.getElementById(id);
    if (!el) return;
    e.preventDefault();
    // The sections passed on the way are not where the reader is going.
    hold.current = e.timeStamp + 900;
    setActive(id);
    window.history.replaceState(null, "", `#${id}`);
    el.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "instant" : "smooth" });
  }

  if (toc.length === 0) return null;

  return (
    <nav aria-label={t("tocAria")} className="max-lg:hidden">
      <p className="mb-1 text-[13.5px] font-semibold text-text-muted">{t("onThisPage")}</p>
      <ul className="relative list-none">
        {toc.map((item) => {
          const on = item.id === active;
          return (
            <li key={item.id} className="relative border-l border-divider">
              <a
                href={`#${item.id}`}
                lang={item.lang}
                onClick={(e) => go(e, item.id)}
                aria-current={on ? "location" : undefined}
                className={`focus-field focus-inset block rounded-sm py-2 pl-3.5 text-[14.5px] leading-[1.45] no-underline transition-colors duration-150 [&:lang(km)]:leading-[1.7] ${
                  on ? "font-semibold text-brand" : "text-text-body hover:text-brand"
                }`}
              >
                {item.text}
              </a>
              {on && <span ref={marker} aria-hidden="true" className="absolute inset-y-0 -left-px w-0.5 bg-brand" />}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
