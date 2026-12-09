"use client";

// components/about/LibraryOpenStatus.tsx
//
// The "Open now / Closed now" status line on /about/timings.
//
// ── Why this is a client component, and how it avoids a hydration mismatch ──
//
// The page is prerendered and served from the CDN, so the HTML's idea of "now"
// is whenever the page was last revalidated — not when the reader opened it.
// A visitor arriving at 8pm from a cache generated at 10am would be told the
// library is open.
//
// The fix is NOT to make the page dynamic (that costs every visitor a
// server round trip for one badge). Instead:
//
//   1. The server computes the status and passes it in as `initialStatus`.
//      First paint renders exactly that — identical markup on both sides, so
//      React never reports a mismatch.
//   2. On mount, and every 60s after, the client recomputes from the SAME
//      pure function over the same inputs and swaps in the live answer.
//
// Recomputing client-side is safe because resolveLibraryStatus() is pure and
// evaluates everything in Asia/Phnom_Penh — the reader's device timezone is
// never consulted, so a reader in Paris sees Phnom Penh's opening hours, which
// is the only correct answer about a physical building.
//
// The status change is announced politely (not assertively): it is useful
// information, not an emergency, and an assertive live region would interrupt
// a screen-reader user mid-sentence.

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { formatTimeLabel } from "@/lib/library-hours";
import { dayName } from "@/lib/system-settings/hours";
import type { HoursClosure } from "@/lib/system-settings/types";
import {
  resolveLibraryStatus,
  statusKey,
  statusTone,
  type AboutLibraryStatus,
} from "@/lib/about/status";
import type { AboutLocale } from "@/lib/about/format";
import { localized } from "@/lib/about/format";

// Status token families, no `dark:` variants — the tokens resolve per theme.
//
// Colour assignment is deliberate and narrow:
//   open    green, the ONLY green on the page (an available state)
//   closed  NEUTRAL, never red. A library that is shut at 8pm on a Tuesday is
//           operating normally; painting that red makes a correct schedule
//           look like an error and desensitises the reader to real warnings.
//   notice  amber, for a holiday or unscheduled closure — an exception worth
//           noticing, still not a fault.
//   unknown neutral, for "we could not load the schedule".
// Colour is never the only signal: the word says Open / Closed, the 8px dot
// only repeats it. Green and red are spent on the live state of the building
// and nothing else on the page.
const TONE_STYLES: Record<ReturnType<typeof statusTone>, { dot: string; text: string }> = {
  open: { dot: "bg-success", text: "text-success" },
  closed: { dot: "bg-danger", text: "text-danger" },
  notice: { dot: "bg-warning", text: "text-warning-text" },
  unknown: { dot: "bg-text-muted", text: "text-text-heading" },
};

export default function LibraryOpenStatus({
  initialStatus,
  spec,
  closures,
  locale,
  showTimezone = true,
}: {
  initialStatus: AboutLibraryStatus;
  spec: string[];
  closures: HoursClosure[];
  locale: AboutLocale;
  /** The "Phnom Penh time (UTC+7)" note at the line's end. The phone layout
   *  hides it here (`lg` only) and shows it under the hours table instead. */
  showTimezone?: boolean;
}) {
  const t = useTranslations("about.timings.status");
  const [status, setStatus] = useState<AboutLibraryStatus>(initialStatus);
  const lastKey = useRef(statusKey(initialStatus));

  useEffect(() => {
    const tick = () => {
      const next = resolveLibraryStatus(new Date(), spec, closures);
      const key = statusKey(next);
      if (key === lastKey.current) return;
      lastKey.current = key;
      setStatus(next);
    };
    tick();
    const id = window.setInterval(tick, 60_000);
    return () => window.clearInterval(id);
  }, [spec, closures]);

  const tone = statusTone(status);
  const style = TONE_STYLES[tone];

  let headline: string;
  let detail: string | null = null;
  let closureReason: { text: string; lang: AboutLocale } | null = null;

  switch (status.kind) {
    case "open": {
      headline = t("open");
      detail = t("closesToday", { time: formatTimeLabel(status.closesAtMin, locale) });
      break;
    }
    case "closed": {
      headline = t("closed");
      detail = status.nextOpen ? nextOpenLabel(status.nextOpen, locale, t) : null;
      break;
    }
    case "closed-exception": {
      headline = t("closedException");
      closureReason = localized(status.closure.reason, locale);
      detail = status.nextOpen ? nextOpenLabel(status.nextOpen, locale, t) : null;
      break;
    }
    case "unavailable": {
      headline = t("unavailable");
      detail = t("unavailableBody");
      break;
    }
  }

  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[15px]">
      {/* The live region wraps only the sentence that changes, so a screen
          reader does not re-announce the timezone note every minute. */}
      <p role="status" aria-live="polite" aria-label={t("liveLabel")} className="about-wrap min-w-0">
        <span aria-hidden="true" className={`mr-2.5 inline-block h-2 w-2 rounded-full align-middle ${style.dot}`} />
        <strong className={`font-semibold ${style.text}`}>{headline}</strong>
        {closureReason && (
          <span lang={closureReason.lang} className="text-text-heading">
            {" · "}
            {closureReason.text}
          </span>
        )}
        {detail && <span className="text-text-muted"> · {detail}</span>}
      </p>
      {showTimezone && (
        <p className="hidden text-[13px] text-text-muted lg:ml-auto lg:block">{t("timezoneNote")}</p>
      )}
    </div>
  );
}

/** "Opens today at 7:00 AM" / "Opens Monday at 7:00 AM". */
function nextOpenLabel(
  nextOpen: { dayOffset: number; weekday: number; openMin: number },
  locale: AboutLocale,
  t: (key: string, values?: Record<string, string | number>) => string,
): string {
  const time = formatTimeLabel(nextOpen.openMin, locale);
  if (nextOpen.dayOffset === 0) return t("opensToday", { time });
  return t("opensOn", { day: dayName(locale, nextOpen.weekday), time });
}
