// components/ui/books/listing/HelpBand.tsx
//
// "Can't find the book you need?" — the full-bleed navy photo band at the
// foot of a listing (PhotoBand; listing-motion.css → .eb-help), and the two
// ways forward: asking a librarian (/contact, as the footer's "Ask a
// librarian") or requesting the book (the acquisition dialog the hero also
// opens).
//
// The E-Books listing shows its hero photo behind the wash. A page with its
// own photo passes it as `photo` (a next/image with `fill`) together with a
// `className` that sets its own wash — the Physical Library catalog shows its
// reading room (.cat-help).

import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Eyebrow } from "@/components/about/primitives";
import RequestBookButton from "@/components/ui/books/RequestBookButton";
import { GHOST_ON_NAVY } from "./EbooksHero";
import PhotoBand from "./PhotoBand";

export default function HelpBand({
  km,
  labels,
  photo,
  className = "",
  container = "page-container",
}: {
  km: boolean;
  labels: { eyebrow: string; title: string; text: string; ask: string };
  /** The band's own photo (next/image, `fill`); omit for the E-Books one. */
  photo?: ReactNode;
  /** Extra classes on the band — a page's own wash, or a breakpoint to hide it at. */
  className?: string;
  /** The content container (the catalog's is 1280px wide). */
  container?: string;
}) {
  return (
    <PhotoBand labelledBy="eb-help-title" className={`eb-help ${className}`} photo={photo}>
      <div className={`${container} flex flex-col gap-7 py-14 lg:flex-row lg:items-center lg:justify-between lg:py-16`}>
        <div className="min-w-0">
          <Eyebrow tone="onDark" className="mb-3 !text-gold-200">
            {labels.eyebrow}
          </Eyebrow>
          <h2
            id="eb-help-title"
            className={`font-record font-bold text-white ${km ? "text-[28px] leading-[1.5] lg:text-[36px]" : "text-[32px] leading-tight lg:text-[42px]"}`}
          >
            {labels.title}
          </h2>
          <p className={`mt-2 max-w-[620px] text-[16px] text-white/85 lg:text-[17px] ${km ? "font-kh leading-[1.85]" : "leading-relaxed"}`}>
            {labels.text}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-3">
          <Link
            href="/contact"
            className="focus-field group inline-flex min-h-12 items-center justify-center gap-2 rounded-[10px] bg-gold-200 px-5 text-[15px] font-semibold text-plate transition-colors hover:bg-gold-300 [--focus-color:var(--color-white)]"
          >
            {labels.ask}
            <ArrowRight aria-hidden className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" />
          </Link>
          <RequestBookButton className={GHOST_ON_NAVY} />
        </div>
      </div>
    </PhotoBand>
  );
}
