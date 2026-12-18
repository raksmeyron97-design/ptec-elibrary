// components/ui/home/LifeGallery.tsx
//
// Section 4 of the homepage: "A place where teachers are made".
//
// Five photographs as an accordion (the first open; hovering or focusing
// another opens it instead), then two ribbons of photographs drifting in
// opposite directions. All of it is CSS (home-motion.css: .hm-acc,
// .hm-panel, .hm-ribbon) — no state, nothing to hydrate, and with motion
// reduced the panels sit still and the ribbons become rows the reader can
// scroll. The Pause control (WCAG 2.2.2: anything that moves for more than
// five seconds can be stopped) is a checkbox, so it works without the app
// bundle too, and it is only drawn when something is moving.
//
// Photos come from the admin gallery when it holds enough active photos for
// a slot, and from the static set in public/home/ when it does not
// (lib/home/photos.ts decides; components/ui/home/home-photos.ts resolves).

import Image from "next/image";
import { getLocale, getTranslations } from "next-intl/server";
import { ordinal } from "@/lib/home/layout";
import { AboutArrowLink } from "@/components/about/actions";
import type { HomePhoto } from "./home-photos";
import { HomeSection, SectionHead, keyWord } from "./kit";

/** Ribbon heights (phone / from lg), one per row. Mirrors the classes below. */
const RIBBON_HEIGHTS = [
  { phone: 110, desktop: 180, className: "h-[110px] lg:h-[180px]" },
  { phone: 90, desktop: 150, className: "h-[90px] lg:h-[150px]" },
] as const;

export default async function LifeGallery({
  panels,
  ribbons,
}: {
  panels: HomePhoto[];
  ribbons: [HomePhoto[], HomePhoto[]];
}) {
  if (panels.length === 0) return null;
  const [t, tPage, locale] = await Promise.all([getTranslations("home"), getTranslations("homePage"), getLocale()]);

  return (
    <HomeSection headingId="life-title" className="hm-life">
      <SectionHead
        headingId="life-title"
        eyebrow={t("photosEyebrow")}
        title={tPage.rich("lifeTitleRich", { k: keyWord })}
        intro={tPage("lifeBody")}
        action={<AboutArrowLink href="/about">{tPage("lifeSeeAll")}</AboutArrowLink>}
      />

      {/* The accordion. Each panel is focusable so a keyboard reader can open
          it the way a pointer does; its caption is its name. */}
      <div
        role="group"
        aria-label={tPage("lifeGalleryLabel")}
        className="hm-acc -mx-[var(--page-gutter)] snap-x snap-mandatory overflow-x-auto px-[var(--page-gutter)] scroll-px-[var(--page-gutter)] pb-1 [scrollbar-width:none] lg:mx-0 lg:overflow-visible lg:px-0 lg:pb-0"
      >
        {panels.map((photo, i) => (
          <figure key={photo.key} className="hm-panel bg-plate" tabIndex={0}>
            <Image
              src={photo.src}
              alt={photo.alt}
              fill
              // 300px on phones; at lg the open panel is ~half the
              // container and a closed one ~an eighth.
              sizes="(max-width: 1023px) 300px, 720px"
              placeholder={photo.blurDataURL ? "blur" : "empty"}
              blurDataURL={photo.blurDataURL ?? undefined}
            />
            <figcaption>
              <span aria-hidden className="block font-record text-[22px] font-bold leading-none text-gold-200 tabular-nums">
                {ordinal(i + 1, locale)}
              </span>
              {photo.title && (
                <p className="about-title about-wrap mt-2 text-balance text-[17px] font-semibold leading-[1.35] text-white">
                  {photo.title}
                </p>
              )}
              {photo.body && (
                <p className="hm-panel-more about-copy about-wrap mt-2 text-[15px] leading-[1.7] text-white/85">
                  {photo.body}
                </p>
              )}
              <span aria-hidden className="hm-panel-prog mt-4 h-0.5 max-w-[420px] overflow-clip rounded-full bg-white/25">
                <i className="block h-full origin-left bg-accent" />
              </span>
            </figcaption>
          </figure>
        ))}
      </div>

      {/* The ribbons. Two identical copies per row so the marquee loops with
          no seam; the second is aria-hidden and is not rendered at rest. */}
      {ribbons.some((row) => row.length > 0) && (
        <div role="group" aria-label={tPage("lifeRibbonLabel")} className="-mx-[var(--page-gutter)] mt-10 space-y-3 lg:mt-14">
          {ribbons.map((row, r) =>
            row.length === 0 ? null : (
              // Focusable because it scrolls: under reduced motion and once
              // paused, a ribbon is overflow-x:auto, and a scrolling region a
              // keyboard cannot reach fails WCAG 2.1.1 (axe
              // scrollable-region-focusable). Focus also pauses the marquee.
              <div
                key={r}
                role="group"
                aria-label={tPage("lifeRibbonRow", { n: r + 1 })}
                tabIndex={0}
                className="hm-ribbon focus-field"
                data-direction={r === 1 ? "reverse" : undefined}
              >
                <div className="hm-ribbon-track">
                  {[false, true].map((duplicate) => (
                    <div key={String(duplicate)} className="hm-ribbon-copy" aria-hidden={duplicate || undefined}>
                      {row.map((photo) => (
                        <RibbonPhoto key={photo.key} photo={photo} height={RIBBON_HEIGHTS[r]} duplicate={duplicate} />
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ),
          )}
        </div>
      )}

      <label className="hm-pause mt-6 min-h-11 cursor-pointer items-center gap-2.5 text-[14px] font-medium text-text-muted">
        <input type="checkbox" className="hm-pause-input h-4 w-4 accent-brand" />
        {tPage("lifePause")}
      </label>
    </HomeSection>
  );
}

function RibbonPhoto({
  photo,
  height,
  duplicate,
}: {
  photo: HomePhoto;
  height: (typeof RIBBON_HEIGHTS)[number];
  duplicate: boolean;
}) {
  const ratio = photo.width / photo.height;
  // A caption that only repeats the alt text is shown, not read twice.
  const captionRepeatsAlt = photo.title === photo.alt;
  return (
    <div className={`hm-rib-item ${height.className}`}>
      <figure>
        <Image
          src={photo.src}
          alt={duplicate ? "" : photo.alt}
          width={photo.width}
          height={photo.height}
          sizes={`(max-width: 1023px) ${Math.ceil(height.phone * ratio)}px, ${Math.ceil(height.desktop * ratio)}px`}
        />
        {photo.title && (
          <figcaption
            aria-hidden={captionRepeatsAlt || undefined}
            className="about-wrap truncate text-[12.5px] font-medium text-white"
          >
            {photo.title}
          </figcaption>
        )}
      </figure>
    </div>
  );
}
