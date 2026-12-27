"use client";
// "Its neighbours on the shelf": this book's spine among the ones that stand
// beside it, in call number order. Selecting a spine names it below, with a
// link to its record.
//
// The spines are drawn (we hold no photo of a spine): colour, width and height
// come from a hash of the record, so a book always looks the same. The row
// scrolls sideways when it is wider than the page and starts with this book in
// the middle.

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { hashSeed } from "@/lib/cover-theme";
import { khmerLang } from "@/lib/catalogs/card-data";

export type Spine = {
  slug: string;
  title: string;
  number: string;
  letters: string;
  /** "Author · 2 copies" — already in the page's language. */
  meta: string;
  current: boolean;
};

// Printed cloth, so the same in both themes.
const CLOTH = [
  ["#BFD8C7", "#14532D"],
  ["#7C2D12", "#FFFFFF"],
  ["#F6E7B4", "#3F3005"],
  ["#14532D", "#FFFFFF"],
  ["#DCE3EE", "#1F2A44"],
  ["#3B2A6B", "#FFFFFF"],
  ["#E9DCCB", "#4A2A12"],
  ["#0F5C6E", "#FFFFFF"],
  ["#C9BFE0", "#1F2A44"],
  ["#8A2433", "#FFFFFF"],
] as const;
const THIS_BOOK = ["#1E3A8A", "#F4DE8A"] as const;

export default function ShelfRow({ spines, labels }: { spines: Spine[]; labels: { thisBook: string; view: string; row: string } }) {
  const home = spines.findIndex((s) => s.current);
  const [picked, setPicked] = useState(home);
  const row = useRef<HTMLDivElement>(null);
  const chosen = spines[picked] ?? spines[home];

  useEffect(() => {
    const el = row.current;
    const mine = el?.querySelector<HTMLElement>("[data-current]");
    if (el && mine) el.scrollLeft = mine.offsetLeft - (el.clientWidth - mine.offsetWidth) / 2;
  }, []);

  return (
    <div className="mt-4 overflow-hidden rounded-2xl border border-divider">
      <div ref={row} className="cr-shelf relative overflow-x-auto bg-paper">
        <div className="w-max min-w-full">
          <div role="group" aria-label={labels.row} className="flex items-end justify-center gap-[5px] px-5 pt-8">
            {spines.map((s, i) => {
              const h = hashSeed(s.slug);
              const [cloth, ink] = s.current ? THIS_BOOK : CLOTH[h % CLOTH.length];
              const km = khmerLang(s.title);
              const height = s.current ? 256 : 220 + (h % 5) * 9;
              return (
                <button
                  key={s.slug}
                  type="button"
                  data-current={s.current || undefined}
                  aria-pressed={i === picked}
                  aria-label={`${s.number} ${s.letters}, ${s.title}`}
                  onClick={() => setPicked(i)}
                  className="cr-spine"
                  style={
                    {
                      "--cr-i": Math.abs(i - home),
                      width: s.current ? 84 : 60 + (Math.floor(h / 7) % 4) * 5,
                      height,
                      backgroundColor: cloth,
                      color: ink,
                    } as CSSProperties
                  }
                >
                  <span
                    lang={km}
                    className={`cr-spine-title ${km ? "font-kh" : "font-record"} ${s.current ? "text-[16px] font-bold" : "text-[14px] font-semibold"}`}
                    style={{ maxHeight: height - 84 }}
                  >
                    {s.title}
                  </span>
                  <span className="cr-spine-label">
                    <span className={s.number.length > 6 ? "text-[11px]" : "text-[13px]"}>{s.number}</span>
                    <span lang={khmerLang(s.letters)} className="max-w-full truncate font-kh text-[12px] leading-[1.5]">
                      {s.letters}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <div aria-hidden className="cr-board" />
        </div>
      </div>
      <div className="flex min-h-[92px] flex-wrap items-center justify-between gap-x-4 gap-y-3 bg-bg-surface px-4 py-4 sm:px-6">
        <div aria-live="polite" className="min-w-0 flex-[1_1_220px]">
          <p lang={khmerLang(chosen.title)} className={`text-[16.5px] font-semibold text-text-heading ${khmerLang(chosen.title) ? "font-kh leading-[1.75]" : "leading-snug"}`}>
            {chosen.title}
          </p>
          <p className="mt-0.5 text-[14px] leading-relaxed text-text-muted">
            {chosen.current && <span className="font-semibold text-gold-700 dark:text-gold-300">{labels.thisBook} · </span>}
            {chosen.number} {chosen.letters} · {chosen.meta}
          </p>
        </div>
        {!chosen.current && (
          <Link
            href={`/catalogs/${chosen.slug}`}
            className="focus-field inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border-strong px-4 text-[14.5px] font-semibold text-brand transition-colors hover:border-brand"
          >
            {labels.view}
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        )}
      </div>
    </div>
  );
}
