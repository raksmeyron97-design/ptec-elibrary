// components/about/JourneyTimeline.tsx
//
// The institutional timeline on /about/our-journey.
//
// Layout decisions worth keeping:
//
//   • ONE COLUMN AT EVERY BREAKPOINT: rows between hairlines, the year in a
//     fixed gutter on wider screens and above the entry on a phone. An
//     alternating left/right timeline makes the DOM order zig-zag, so a screen
//     reader or keyboard user gets events out of sequence.
//   • It is an <ol>. A timeline IS an ordered list, and saying so gives
//     assistive tech the count and the position for free.
//
// The component renders whatever it is given and appends an explicit,
// visibly muted "more to come" row outside the dated sequence. It never pads
// a short list — the source form's timeline table was submitted empty, and
// inventing entries to make the design look finished is what the brief
// forbids.

import Image from "next/image";
import type { AboutLocale } from "@/lib/about/format";
import { localized } from "@/lib/about/format";
import type { JourneyMilestone } from "@/lib/about/types";
import { GOLD, SubHeading } from "./primitives";

const ROW = "grid gap-x-8 gap-y-1 border-b border-divider/60 py-5 sm:grid-cols-[5rem_minmax(0,1fr)]";

export default function JourneyTimeline({
  milestones,
  locale,
  yearLabel,
  moreComingTitle,
  moreComingBody,
}: {
  milestones: JourneyMilestone[];
  locale: AboutLocale;
  yearLabel: string;
  moreComingTitle: string;
  moreComingBody: string;
}) {
  const published = milestones
    .filter((m) => m.isPublished)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  return (
    <ol className="border-t border-divider">
      {published.map((milestone) => {
        const title = localized(milestone.title, locale);
        const description = localized(milestone.description, locale);
        const alt = localized(milestone.imageAlt, locale);
        return (
          <li key={milestone.id} className={ROW}>
            <p className={`font-record text-[20px] font-semibold leading-[1.4] tabular-nums ${GOLD}`}>
              <span className="sr-only">{yearLabel}: </span>
              {milestone.year}
            </p>
            <div className="min-w-0">
              {title && <SubHeading lang={title.lang}>{title.text}</SubHeading>}
              {description && (
                <p lang={description.lang} className="about-copy about-measure mt-1 text-[15px] text-text-body">
                  {description.text}
                </p>
              )}
              {milestone.imageUrl && (
                <div className="relative mt-4 aspect-[16/9] max-w-md overflow-hidden rounded-[10px] bg-paper">
                  <Image
                    src={milestone.imageUrl}
                    alt={alt?.text ?? ""}
                    fill
                    loading="lazy"
                    sizes="(min-width: 640px) 28rem, calc(100vw - 40px)"
                    className="object-cover"
                  />
                </div>
              )}
            </div>
          </li>
        );
      })}

      {/* Not a fake entry: an open-ended marker outside the dated sequence,
          muted, saying the history is still being compiled. */}
      <li className={`${ROW} text-text-muted`}>
        <p aria-hidden="true" className="font-record text-[20px] leading-[1.4]">
          …
        </p>
        <div className="min-w-0">
          <p className="about-wrap text-[15px] font-medium">{moreComingTitle}</p>
          <p className="about-copy about-measure mt-1 text-[14px]">{moreComingBody}</p>
        </div>
      </li>
    </ol>
  );
}
