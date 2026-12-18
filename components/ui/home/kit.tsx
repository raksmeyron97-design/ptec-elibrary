// components/ui/home/kit.tsx
//
// The homepage's shared shapes — a section, its heading row, the gold key
// word — built from the About primitives (#367) so the homepage, the About
// pages and the record pages (#366, #368) draw one eyebrow, one gold and one
// button, not three look-alikes.
//
// Server components only. Motion lives in
// app/[locale]/(public)/(home)/home-motion.css; the classes here (`hm-*`,
// `reveal`) are its hooks.

import type { ReactNode } from "react";
import { Eyebrow, GOLD } from "@/components/about/primitives";

/** The Library now band's id — the hero's "Visit the library" link and the
 *  footer's "Visit" both point at it. */
export const LIBRARY_NOW_ANCHOR = "visit";

/**
 * The gold key word of a title: `t.rich("…TitleRich", { k: keyWord })`.
 * WHICH word is gold is decided by each language's message, never by slicing
 * a string — the Khmer key word is rarely a translation of the English one.
 */
export const keyWord = (chunks: ReactNode) => <span className={`${GOLD} hm-kw`}>{chunks}</span>;

/** The same on a navy band: the light gold that reads on the plate. */
export const keyWordOnDark = (chunks: ReactNode) => <span className="hm-kw text-gold-200">{chunks}</span>;

/**
 * One homepage region: a real <section> named by its heading, on the page
 * background, divided from the next by a hairline. `id` is optional — only
 * sections something links to (#visit, #contribute) need one.
 */
export function HomeSection({
  id,
  headingId,
  children,
  className = "",
  innerClassName = "",
}: {
  id?: string;
  headingId: string;
  children: ReactNode;
  className?: string;
  innerClassName?: string;
}) {
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={`scroll-mt-24 border-b border-divider ${className}`}
    >
      <div className={`page-container py-16 lg:py-24 ${innerClassName}`}>{children}</div>
    </section>
  );
}

/** Section H2: 30px on a phone, 40px from lg, Khmer given its 1.5 leading by
 *  `about-title`. No colour: the caller picks brand or white, never both. */
export const H2_CLASS =
  "about-title about-wrap font-record text-[30px] font-semibold leading-[1.15] lg:text-[40px]";

/**
 * Eyebrow, H2 and intro on the left; one link on the right (below on a
 * phone). The eyebrow's rule draws and the key word's underline grows as the
 * row scrolls in (`hm-head`).
 */
export function SectionHead({
  headingId,
  eyebrow,
  title,
  intro,
  action,
  onDark = false,
  className = "",
}: {
  headingId: string;
  eyebrow: ReactNode;
  title: ReactNode;
  intro?: ReactNode;
  action?: ReactNode;
  onDark?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`hm-head reveal mb-8 flex flex-col gap-4 lg:mb-10 lg:flex-row lg:items-end lg:justify-between lg:gap-8 ${className}`}
    >
      <div className="min-w-0 max-w-[46rem]">
        <Eyebrow className="hm-eyebrow mb-3" tone={onDark ? "onDark" : "brand"}>
          {eyebrow}
        </Eyebrow>
        <h2 id={headingId} className={`${H2_CLASS} ${onDark ? "text-white" : "text-brand"}`}>
          {title}
        </h2>
        {intro && (
          <p
            className={`about-copy about-wrap mt-3 max-w-[60ch] text-[15px] lg:text-[16px] ${
              onDark ? "text-white/85" : "text-text-body"
            }`}
          >
            {intro}
          </p>
        )}
      </div>
      {action && <div className="hm-arrow shrink-0">{action}</div>}
    </div>
  );
}

/** A small category label or number in gold — the brief's third use of gold. */
export const GOLD_LABEL = `${GOLD} font-record font-bold tabular-nums`;
