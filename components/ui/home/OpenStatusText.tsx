"use client";

// components/ui/home/OpenStatusText.tsx
//
// "Open now · closes 5:00 PM" with a dot, for the hero's "Visit the library"
// link and the Library now band. The footer's contract and the footer's
// sentence (useLibraryOpenStatus): the server's status paints first, so
// hydration never mismatches, and the client recomputes it every minute in
// Asia/Phnom_Penh, so a cached page never claims the library is open at 8 pm.
//
// Not a live region here: inside a link it would re-announce the link's name
// every time the minute ticks over.

import type { HoursClosure } from "@/lib/system-settings/types";
import type { AboutLibraryStatus } from "@/lib/about/status";
import {
  useLibraryOpenStatus,
  type LibraryOpenStatus,
} from "@/components/layout/useLibraryOpenStatus";

// Green only while open — a dot plus the words, never a filled badge. Closed
// on schedule is neutral (a library shut at night is not an error); a
// published closure is amber.
const DOT: Record<LibraryOpenStatus["tone"], string> = {
  open: "bg-success",
  closed: "bg-current opacity-50",
  notice: "bg-warning",
  unknown: "bg-current opacity-50",
};

export default function OpenStatusText({
  initialStatus,
  spec,
  closures,
  locale,
  className = "",
}: {
  initialStatus: AboutLibraryStatus;
  spec: string[];
  closures: HoursClosure[];
  locale: "en" | "km";
  className?: string;
}) {
  const { tone, text } = useLibraryOpenStatus({ initialStatus, spec, closures, locale });
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span aria-hidden className={`size-2 shrink-0 rounded-full ${DOT[tone]}`} />
      <span>{text}</span>
    </span>
  );
}
