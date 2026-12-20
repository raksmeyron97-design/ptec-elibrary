// components/ui/books/listing/PhotoBand.tsx
//
// The listing pages' full-bleed navy photo band: the photo, the veil that
// carries the text's contrast, the faint 64px grid, the college seal and the
// 2px gold rule along the bottom edge (listing-motion.css → .eb-band).
//
// Shared by the E-Books hero and help band and by the Physical Library
// catalog's hero and help band. The photo is decorative in every use.
//
// Two ways to supply it:
//   - nothing: the E-Books photo, as a CSS background chosen by media queries
//     (it drifts with background-position);
//   - `photo`: a next/image (`fill`) — the catalog's, so the browser gets a
//     webp at the width it needs and never the 4K source. It drifts with a
//     transform instead (listing-motion.css → .eb-band-photo--media).
//
// `className` carries the variant's veil (.eb-hero / .eb-help, or a page's own,
// e.g. .cat-hero), which sets the custom properties the veil reads.

import Image from "next/image";
import type { ReactNode } from "react";

export default function PhotoBand({
  labelledBy,
  className,
  photo,
  seal = false,
  glow = false,
  children,
}: {
  labelledBy: string;
  /** The variant's class, e.g. "eb-hero" or "eb-help", plus any extras. */
  className: string;
  /** A next/image with `fill`; omit for the E-Books CSS background. */
  photo?: ReactNode;
  /** The college seal, barely there, off the top-right corner (from lg). */
  seal?: boolean;
  /** The soft gold glow to the right of the text (from lg). */
  glow?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={labelledBy} className={`eb-band ${className} text-white`}>
      <div className={photo ? "eb-band-photo eb-band-photo--media" : "eb-band-photo"} aria-hidden>
        {photo}
      </div>
      <div className="eb-band-veil" aria-hidden />
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-[1] overflow-clip">
        <div className="eb-grid absolute inset-0" />
        {glow && <div className="eb-glow absolute -right-32 top-1/4 hidden size-[620px] rounded-full lg:block" />}
        {seal && (
          <Image
            src="/home/ptec-seal-white.webp"
            alt=""
            width={512}
            height={512}
            sizes="640px"
            className="absolute -right-36 -top-24 hidden w-[640px] max-w-none opacity-5 lg:block"
          />
        )}
        <div className="eb-rule absolute inset-x-0 bottom-0 h-0.5" />
      </div>
      {children}
    </section>
  );
}
