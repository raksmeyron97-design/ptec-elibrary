"use client";

// components/ui/books/listing/AvailabilitySwitch.tsx
//
// "Available to borrow now" on /catalogs: the `availability=available`
// filter, drawn as a switch. It is a LINK with role="switch" — the URL is the
// state, so it works with no JavaScript (a plain navigation to the toggled
// URL), and with JavaScript the knob moves in the same frame and the
// navigation follows through the page's ClientNavWrapper. Space toggles it,
// as a switch should; Enter follows it, as a link does.
//
// Keyed by the listing URL at the call site, so a navigation from anywhere
// (Clear all, Back) redraws it from the URL.

import { useState, type KeyboardEvent, type MouseEvent } from "react";
import { useClientNav } from "@/components/ui/books/ClientNavWrapper";
import { listingNumber } from "@/lib/books/listing";

export default function AvailabilitySwitch({
  href,
  checked,
  label,
  count,
  locale,
  compact = false,
}: {
  /** The listing URL with the filter toggled. */
  href: string;
  checked: boolean;
  label: string;
  /** Records with a copy on the shelf; null hides the number. */
  count?: number | null;
  locale: string;
  /** The phone toolbar's short form: the label and the switch, no count. */
  compact?: boolean;
}) {
  const { navigate } = useClientNav();
  const [on, setOn] = useState(checked);
  const km = locale === "km";

  const toggle = (event: MouseEvent | KeyboardEvent) => {
    if ("button" in event && (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return;
    event.preventDefault();
    setOn((v) => !v);
    navigate(href);
  };

  return (
    <a
      href={href}
      role="switch"
      aria-checked={on}
      onClick={toggle}
      onKeyDown={(e) => {
        if (e.key === " ") toggle(e);
      }}
      className={`focus-field flex min-h-11 items-center rounded-[10px] ${
        compact
          ? // A bare label + track, as in the phone mockup: a bordered box here
            // left the sort select too narrow to show "Newest" at 375–390px.
            "shrink-0 gap-2 px-1 text-[15px] font-semibold text-text-heading"
          : "w-full gap-3 px-2.5 text-[15px] text-text-heading hover:bg-surface-brand-soft lg:min-h-[42px]"
      }`}
    >
      <span className={`min-w-0 ${compact ? "" : "flex-1"} ${km ? "font-kh leading-[1.75]" : "leading-snug"}`}>{label}</span>
      {!compact && count != null && (
        <span className="shrink-0 rounded-full bg-paper px-2 py-0.5 text-[12px] font-medium tabular-nums text-text-muted">
          {listingNumber(count, locale)}
        </span>
      )}
      <span aria-hidden className="cat-switch-track" />
    </a>
  );
}
