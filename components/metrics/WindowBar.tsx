"use client";

import { useRef, type PointerEvent } from "react";
import { addDays, bucketUnit, daysIn, fitWindow, moveWindow, windowShare, type DayRange } from "@/lib/metrics/series";

/**
 * Where the zoomed part sits in the period. A mouse drags it along, or drags
 * one of its ends. Everything it does is also on the keys and the buttons, and
 * a finger uses those, so it is hidden from assistive technology.
 */
export default function WindowBar({ range, bounds, onMove }: { range: DayRange; bounds: DayRange; onMove: (range: DayRange) => void }) {
  const grab = useRef<{ end: string | undefined; x: number; range: DayRange } | null>(null);
  const place = windowShare(range, bounds);

  const down = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    grab.current = { end: (event.target as HTMLElement).dataset.end, x: event.clientX, range };
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const held = grab.current;
    const bar = event.currentTarget.parentElement;
    if (!held || !bar) return;
    const days = Math.round(((event.clientX - held.x) / bar.clientWidth) * daysIn(bounds));
    const from = addDays(held.range.from, days);
    const to = addDays(held.range.to, days);
    if (!held.end) {
      const unit = { day: 1, week: 7, month: 30.44 }[bucketUnit(held.range)];
      onMove(moveWindow(held.range, Math.round(days / unit), bounds));
    } else if (held.end === "from") {
      const latest = addDays(held.range.to, -6);
      onMove(fitWindow({ from: from < latest ? from : latest, to: held.range.to }, bounds));
    } else {
      const earliest = addDays(held.range.from, 6);
      onMove(fitWindow({ from: held.range.from, to: to > earliest ? to : earliest }, bounds));
    }
  };
  const drop = () => { grab.current = null; };

  return (
    <div className="cmc-bar" aria-hidden="true">
      <div
        className="cmc-thumb"
        style={{ left: `${place.start * 100}%`, width: `${(place.end - place.start) * 100}%` }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={drop}
        onPointerCancel={drop}
      >
        <i data-end="from" />
        <i data-end="to" />
      </div>
    </div>
  );
}
