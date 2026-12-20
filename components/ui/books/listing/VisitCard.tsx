// components/ui/books/listing/VisitCard.tsx
//
// "Can I go there now?" — the Physical Library catalog's visit card: whether
// the library is open (the top bar's own sentence and logic,
// useLibraryOpenStatus via OpenStatusText), the opening hours, the address,
// and — on the landing view only — the way into a reader's library account.
//
// Two placements, one component:
//   hero   a frosted navy panel in the hero's right column, from lg;
//   phone  a navy card below the results, under lg, which also carries the
//          help band's two actions (the band itself is hidden there).
//
// Server-rendered; the status line is the only island. The address links to
// the map, as the strip this replaced did with its "Get directions".

import type { ReactNode } from "react";
import { Clock, MapPin } from "lucide-react";
import OpenStatusText from "@/components/ui/home/OpenStatusText";
import type { AboutLibraryStatus } from "@/lib/about/status";
import type { HoursClosure } from "@/lib/system-settings/types";

export type VisitInfo = {
  initialStatus: AboutLibraryStatus;
  spec: string[];
  closures: HoursClosure[];
  hours: string;
  address: string;
  mapHref: string;
};

export default function VisitCard({
  locale,
  visit,
  labels,
  account,
  placement,
  className = "",
  children,
}: {
  locale: "en" | "km";
  visit: VisitInfo;
  labels: { region: string; hours: string; address: string; opensNewTab: string };
  /** The account section (LibraryAccountStrip), or null off the landing view. */
  account: ReactNode;
  placement: "hero" | "phone";
  className?: string;
  /** Anything below the account section (the phone card's two actions). */
  children?: ReactNode;
}) {
  const km = locale === "km";
  const kh = km ? "font-kh leading-[1.75]" : "leading-relaxed";
  const shell =
    placement === "hero"
      ? "w-[360px] rounded-2xl border border-white/20 bg-plate/60 p-5 shadow-[0_24px_48px_-24px_rgb(6_11_26/0.7)] backdrop-blur-md"
      : "rounded-2xl bg-plate p-5 text-white shadow-[0_18px_40px_-24px_rgb(6_11_26/0.6)]";

  return (
    <section aria-label={labels.region} className={`${shell} ${className}`}>
      <OpenStatusText
        initialStatus={visit.initialStatus}
        spec={visit.spec}
        closures={visit.closures}
        locale={locale}
        className={`text-[16px] font-semibold text-white ${km ? "font-kh leading-[1.75]" : ""}`}
      />
      <ul className="mt-3.5 flex flex-col gap-2.5">
        <li className={`flex items-start gap-2.5 text-[14px] text-white/85 ${kh}`}>
          <Clock aria-hidden className="mt-[3px] size-4 shrink-0 text-gold-200" />
          <span>
            <span className="sr-only">{labels.hours}: </span>
            {visit.hours}
          </span>
        </li>
        <li className={`flex items-start gap-2.5 text-[14px] text-white/85 ${kh}`}>
          <MapPin aria-hidden className="mt-[3px] size-4 shrink-0 text-gold-200" />
          <a
            href={visit.mapHref}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-sm underline-offset-4 hover:text-white hover:underline [--focus-color:var(--color-white)]"
          >
            <span className="sr-only">{labels.address}: </span>
            {visit.address}
            <span className="sr-only"> ({labels.opensNewTab})</span>
          </a>
        </li>
      </ul>
      {account && <div className="mt-4">{account}</div>}
      {children}
    </section>
  );
}
