"use client";

// The Year filter: how many results each year holds, and a two-ended slider
// over it. Two native range inputs share one track, so the keyboard, a screen
// reader and a finger all work with no code of ours; the histogram behind them
// is decorative. The filter goes out as ONE value, `year=2015-2023`
// (lib/search/facets.ts), when a thumb is let go — not at every step.

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { parseYearRange, type FacetCount } from "@/lib/search/facets";

/** More bars than this and each is thinner than a pixel can show in a 222px panel. */
const MAX_BARS = 32;

/** The years a selection covers: a range, or the ends of a list of single years. */
export function selectedSpan(selected: string[]): [number, number] | null {
  const ends = selected.flatMap((value) => parseYearRange(value) ?? (Number(value) ? [Number(value)] : []));
  return ends.length ? [Math.min(...ends), Math.max(...ends)] : null;
}

export default function YearRange({
  counts,
  selected,
  withoutYear,
  onChange,
}: {
  counts: FacetCount[];
  /** The `year` values in the address: a range, or single years from an older link. */
  selected: string[];
  withoutYear: number;
  /** A range, or `null` for every year. */
  onChange: (value: string | null) => void;
}) {
  const t = useTranslations("search");
  const years = counts.map((c) => Number(c.value)).filter(Boolean);
  const span = selectedSpan(selected);
  const low = Math.min(...years, ...(span ?? []));
  const high = Math.max(...years, ...(span ?? []));
  const committed: [number, number] = span ?? [low, high];

  // The thumbs while they are being dragged; the address owns them otherwise.
  const [draft, setDraft] = useState<[number, number] | null>(null);
  const [from, to] = draft ?? committed;
  const committedKey = committed.join("-");
  const [draftFor, setDraftFor] = useState(committedKey);
  if (draftFor !== committedKey) {
    setDraftFor(committedKey);
    setDraft(null);
  }

  // React's onChange is the `input` event; letting go is the native `change`.
  const groupRef = useRef<HTMLDivElement>(null);
  const commit = useRef<() => void>(() => {});
  useEffect(() => {
    commit.current = () => {
      if (!draft || draft.join("-") === committedKey) return;
      onChange(draft[0] <= low && draft[1] >= high ? null : draft.join("-"));
    };
  });
  useEffect(() => {
    const group = groupRef.current;
    const onNativeChange = () => commit.current();
    group?.addEventListener("change", onNativeChange);
    return () => group?.removeEventListener("change", onNativeChange);
  }, []);

  const step = Math.max(1, Math.ceil((high - low + 1) / MAX_BARS));
  const bars = Array.from({ length: Math.ceil((high - low + 1) / step) }, (_, i) => {
    const start = low + i * step;
    const count = counts.reduce((sum, c) => sum + (Number(c.value) >= start && Number(c.value) < start + step ? c.count : 0), 0);
    return { start, end: Math.min(high, start + step - 1), count };
  });
  const tallest = Math.max(1, ...bars.map((bar) => bar.count));

  return (
    <div ref={groupRef}>
      <div className="sr-bars" aria-hidden="true">
        {bars.map((bar, i) => (
          <i
            key={bar.start}
            data-in={(bar.count > 0 && bar.end >= from && bar.start <= to) || undefined}
            style={{ "--sr-h": bar.count ? Math.max(0.08, bar.count / tallest) : 0.03, "--sr-i": Math.min(i, 24) } as React.CSSProperties}
          />
        ))}
      </div>
      <div className="sr-range">
        <input
          type="range"
          min={low}
          max={high}
          value={from}
          aria-label={t("yearFrom")}
          onChange={(e) => setDraft([Math.min(Number(e.target.value), to), to])}
        />
        <input
          type="range"
          min={low}
          max={high}
          value={to}
          aria-label={t("yearTo")}
          onChange={(e) => setDraft([from, Math.max(Number(e.target.value), from)])}
        />
      </div>
      <p className="sr-ends" aria-hidden="true">
        <span>{from}</span>
        <span>{to}</span>
      </p>
      {withoutYear > 0 && <p className="sr-note">{t("withoutYear", { count: withoutYear })}</p>}
    </div>
  );
}
