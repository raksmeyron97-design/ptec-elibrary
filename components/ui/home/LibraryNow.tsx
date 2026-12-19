// components/ui/home/LibraryNow.tsx
//
// Section 7 of the homepage: the second navy band, "Read online, or visit us
// on campus" — the bridge between the always-open e-library and the library
// on campus.
//
// Everything on it is published data: the weekly hours (System Settings →
// Hours, grouped by lib/home/visit.ts the way /about/timings groups them),
// the address, the map link and the size of the printed collection
// (getCollectionStats). The live "Open now · closes …" line is the one part a
// cached page could get wrong, so it is a client island that says nothing
// until the browser has taken over (VisitStatus).
//
// Not wrapped in the page's `cv-auto`: content-visibility applies
// containment, and containment would pin the band's locked (`position:
// fixed`) photo to the wrapper instead of the viewport.

import { ArrowRight, ArrowUpRight, MapPin } from "lucide-react";
import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getCollectionStats } from "@/lib/collection-stats";
import type { AboutLibraryStatus } from "@/lib/about/status";
import type { HoursClosure } from "@/lib/system-settings/types";
import { LIBRARY_NOW_ANCHOR, VISIT_BAND } from "@/lib/home/layout";
import { weeklyRows } from "@/lib/home/visit";
import VisitStatus from "./VisitStatus";
import { SectionHead, keyWordOnDark } from "./kit";

const BUTTON =
  "hm-btn about-wrap inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 text-[15px] font-semibold transition-colors [--focus-color:#fff] lg:min-h-11";

const goldNumber = (chunks: ReactNode) => <span className="text-gold-200 tabular-nums">{chunks}</span>;

export default async function LibraryNow({
  locale,
  spec,
  closures,
  initialStatus,
  address,
  mapPlaceUrl,
}: {
  locale: "en" | "km";
  spec: string[];
  closures: HoursClosure[];
  initialStatus: AboutLibraryStatus;
  address: string;
  mapPlaceUrl: string;
}) {
  const [t, tPage, stats] = await Promise.all([
    getTranslations("home"),
    getTranslations("homePage"),
    getCollectionStats(),
  ]);
  const schedule = weeklyRows(spec, locale);
  const books = stats?.physicalCatalogs ?? 0;

  return (
    <section
      id={LIBRARY_NOW_ANCHOR}
      aria-labelledby="library-now-title"
      className="hm-band hm-visit scroll-mt-24 text-white"
    >
      <div className="hm-band-media" aria-hidden>
        <picture>
          <source type="image/avif" srcSet={VISIT_BAND.avif} sizes={VISIT_BAND.sizes} />
          <source type="image/webp" srcSet={VISIT_BAND.webp} sizes={VISIT_BAND.sizes} />
          {/* A hand-built <picture>, like the hero's: the band ships its own
              AVIF/WebP widths. Decorative — it sits behind a navy veil. */}
          <img
            src={VISIT_BAND.fallback}
            alt=""
            width={VISIT_BAND.width}
            height={VISIT_BAND.height}
            loading="lazy"
            decoding="async"
          />
        </picture>
      </div>
      <div className="hm-band-veil" aria-hidden />

      {/* On a phone the heading starts where the veil over the photo strip
          has turned dark enough for white text. */}
      <div className="page-container pb-16 pt-40 lg:py-24">
        <SectionHead
          headingId="library-now-title"
          eyebrow={t("libraryNowEyebrow")}
          title={tPage.rich("libraryNowTitleRich", { k: keyWordOnDark })}
          onDark
        />

        <div className="grid gap-12 lg:grid-cols-2 lg:gap-0">
          {/* ── The e-library ── */}
          <div className="reveal min-w-0 lg:pr-16">
            <p className="about-wrap text-[14px] font-semibold text-gold-200">{tPage("libraryNowDigitalKicker")}</p>
            <h3 className="about-title about-wrap mt-3 font-record text-[24px] font-semibold leading-[1.2] lg:text-[30px]">
              {tPage("libraryNowDigitalHeading")}
            </h3>
            <p className="about-copy about-wrap mt-3 max-w-[52ch] text-[16px] leading-[1.75] text-white/85">
              {tPage("libraryNowDigitalCopy")}
            </p>
            <Link
              href="/books"
              className="hm-arrow about-wrap mt-6 inline-flex min-h-11 items-center gap-2 text-[15px] font-semibold text-white underline-offset-4 [--focus-color:#fff] hover:underline"
            >
              {t("libraryNowDigitalCta")}
              <ArrowRight className="hm-go size-4" aria-hidden />
            </Link>
          </div>

          {/* ── The library on campus ── */}
          <div className="reveal min-w-0 border-t border-white/20 pt-12 lg:border-l lg:border-t-0 lg:pl-16 lg:pt-0">
            <p className="about-wrap flex flex-wrap items-center gap-x-2 text-[14px] font-semibold text-gold-200">
              <span>{tPage("libraryNowPhysicalKicker")}</span>
              <VisitStatus initialStatus={initialStatus} spec={spec} closures={closures} locale={locale} />
            </p>
            <h3 className="about-title about-wrap mt-3 font-record text-[24px] font-semibold leading-[1.2] lg:text-[30px]">
              {books > 0
                ? tPage.rich("libraryNowBooksToBorrow", { count: books, n: goldNumber })
                : tPage("libraryNowPhysicalHeading")}
            </h3>
            {address && (
              <p className="about-copy about-wrap mt-3 flex items-start gap-2 text-[16px] leading-[1.7] text-white/85">
                <MapPin className="mt-1 size-4 shrink-0 text-gold-200" aria-hidden />
                <span lang={locale === "km" ? "km" : undefined}>{address}</span>
              </p>
            )}

            {(schedule.open.length > 0 || schedule.closedDays.length > 0) && (
              <table className="mt-6 w-full max-w-md border-collapse text-[15px]">
                <caption className="about-wrap mb-2 text-left text-[13px] font-semibold text-white/70">
                  {tPage("libraryNowHoursCaption")}
                </caption>
                <tbody>
                  {schedule.open.map((row) => (
                    <tr key={row.days} className="border-t border-white/20">
                      <th scope="row" className="about-wrap py-2.5 pr-4 text-left font-medium text-white/85">
                        {row.days}
                      </th>
                      <td className="py-2.5 text-right font-semibold tabular-nums text-gold-200">{row.hours}</td>
                    </tr>
                  ))}
                  {schedule.closedDays.length > 0 && (
                    <tr className="border-y border-white/20">
                      <th scope="row" className="about-wrap py-2.5 pr-4 text-left font-medium text-white/85">
                        {tPage("libraryNowClosedDays", { days: schedule.closedDays.join(", ") })}
                      </th>
                      <td className="py-2.5 text-right font-semibold text-white/85">{t("libraryNowClosed")}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              {/* The band's one filled button. */}
              {mapPlaceUrl && (
                <a
                  href={mapPlaceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${BUTTON} bg-white text-plate hover:bg-white/90`}
                >
                  {t("libraryNowDirections")}
                  <ArrowUpRight className="size-4" aria-hidden />
                  <span className="sr-only">({tPage("exploreExternal")})</span>
                </a>
              )}
              <Link href="/catalogs" className={`${BUTTON} border border-white/35 text-white hover:bg-white/10`}>
                {tPage("libraryNowSearchShelves")}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
