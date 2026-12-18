"use client";

// components/ui/home/VisitStatus.tsx
//
// " · Open now · closes 5:00 PM" after the Library now band's "Physical
// library" kicker.
//
// It claims nothing until the browser has taken over. The homepage HTML is
// cached (ISR), so a status rendered on the server can be hours old by the
// time a reader sees it; the band's weekly hours table beside it is a
// complete and correct statement on its own, so the live line simply waits
// for hydration and then recomputes every minute in Asia/Phnom_Penh
// (useLibraryOpenStatus — the footer's sentence and dot colours).

import { useSyncExternalStore } from "react";
import type { HoursClosure } from "@/lib/system-settings/types";
import type { AboutLibraryStatus } from "@/lib/about/status";
import { useLibraryOpenStatus, type LibraryOpenStatus } from "@/components/layout/useLibraryOpenStatus";

const DOT: Record<LibraryOpenStatus["tone"], string> = {
  open: "bg-success",
  closed: "bg-current opacity-50",
  notice: "bg-warning",
  unknown: "bg-current opacity-50",
};

const subscribe = () => () => {};

export default function VisitStatus({
  initialStatus,
  spec,
  closures,
  locale,
}: {
  initialStatus: AboutLibraryStatus;
  spec: string[];
  closures: HoursClosure[];
  locale: "en" | "km";
}) {
  // false on the server and during hydration, true once the client renders.
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const { tone, text } = useLibraryOpenStatus({ initialStatus, spec, closures, locale });
  if (!hydrated) return null;
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden>·</span>
      <span aria-hidden className={`size-2 shrink-0 rounded-full ${DOT[tone]}`} />
      <span>{text}</span>
    </span>
  );
}
