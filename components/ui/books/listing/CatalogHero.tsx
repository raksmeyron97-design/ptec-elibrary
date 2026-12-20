// components/ui/books/listing/CatalogHero.tsx
//
// The Physical Library catalog's hero (/catalogs, docs/catalogs-redesign-
// assets): the E-Books band, title block and pills (PhotoBand, HeroHeading,
// HeroPills) around the catalog's own pieces — the field-picker search
// (CatalogSearchForm, passed in by the page, which owns its kept filters) and,
// from lg, the visit card in the right column.
//
// The photo is the library's own shelves, decorative (alt=""), and served by
// next/image at the width the screen needs — never the 4K source. Its veil is
// the page's own (.cat-hero in ../../../../app/[locale]/(public)/catalogs/
// catalogs.css): left-to-right on a wide screen, top-to-bottom on a phone.

import type { ReactNode } from "react";
import Image from "next/image";
import HeroHeading, { HeroBreadcrumb, type HeroHeadingLabels } from "./HeroHeading";
import HeroPills, { type HeroPill } from "./HeroPills";
import PhotoBand from "./PhotoBand";

/** The catalog's content width: every section of the page sits in 1280px. */
export const CATALOG_CONTAINER = "page-container max-w-[calc(1280px+2*var(--page-gutter))]";

export default function CatalogHero({
  locale,
  otherLocale,
  search,
  labels,
  visitCard,
  subjects,
}: {
  locale: string;
  otherLocale: string;
  /** The search form (CatalogSearchForm). */
  search: ReactNode;
  labels: HeroHeadingLabels & { home: string; section: string; title: string; browseBySubject: string };
  /** The visit card (VisitCard, placement "hero"); shown from lg. */
  visitCard: ReactNode;
  /** "Browse by subject": All first, then the classes by count; null when there are no counts. */
  subjects: { all: { label: string; count: number | null; href: string; active: boolean }; pills: HeroPill[] } | null;
}) {
  return (
    <PhotoBand
      labelledBy="catalogs-title"
      className="cat-hero"
      seal
      glow
      photo={
        <Image
          src="/images/catalogs/catalog-hero-4k.jpg"
          alt=""
          fill
          preload
          // The LCP element on every width — the same hint the homepage hero carries.
          fetchPriority="high"
          sizes="100vw"
          // Always under a navy veil (≥ 45%), so 70 is indistinguishable from 75.
          quality={70}
          className="object-cover object-[50%_35%]"
        />
      }
    >
      <div className={`${CATALOG_CONTAINER} pb-8 pt-6 sm:pt-8 lg:pb-12 lg:pt-9`}>
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
          <div className="min-w-0 max-w-[780px] flex-1">
            <HeroBreadcrumb home={labels.home} section={labels.section} title={labels.title} />
            <div className="mt-8 lg:mt-12">
              <HeroHeading id="catalogs-title" locale={locale} otherLocale={otherLocale} labels={labels} />
            </div>
            <div className="eb-in mt-6 [--eb-d:200ms] lg:mt-8">
              {search}
            </div>
          </div>
          <div className="eb-in hidden shrink-0 [--eb-d:240ms] lg:block">{visitCard}</div>
        </div>

        {subjects && subjects.pills.length > 0 && (
          <HeroPills id="cat-subject-label" locale={locale} label={labels.browseBySubject} all={subjects.all} pills={subjects.pills} />
        )}
      </div>
    </PhotoBand>
  );
}
